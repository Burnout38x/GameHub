import * as THREE from 'three';

const tide = 2.3;
const tau = Math.PI * 2;
const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Point = THREE.Vector3;

// Bake the scenery into a single vertex-coloured mesh. Only the boats, clouds
// and sea move independently. No textures, depth passes or mirror cameras.
const cube = new THREE.BoxGeometry().toNonIndexed();
const pebble = new THREE.IcosahedronGeometry(1);
const puff = new THREE.IcosahedronGeometry(1, 1);
const up = point(0, 1, 0);
class Scenery {
  private vertices: number[] = [];
  private colors: number[] = [];
  private ink = new THREE.Color();

  triangle(a: Point, b: Point, c: Point, color: number) {
    this.vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const { r, g, b: blue } = this.ink.setHex(color);
    for (let i = 0; i < 3; i++) this.colors.push(r, g, blue);
  }

  quad(a: Point, b: Point, c: Point, d: Point, color: number) {
    this.triangle(a, b, c, color);
    this.triangle(a, c, d, color);
  }

  private shape(template: THREE.BufferGeometry, center: Point, scale: Point, color: number, q = new THREE.Quaternion()) {
    const positions = template.getAttribute('position');
    const v = new THREE.Vector3();
    const { r, g, b } = this.ink.setHex(color);
    for (let i = 0; i < positions.count; i++) {
      v.fromBufferAttribute(positions, i).multiply(scale).applyQuaternion(q).add(center);
      this.vertices.push(v.x, v.y, v.z);
      this.colors.push(r, g, b);
    }
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    this.shape(cube, point(x, y, z), point(w, h, d), color);
  }

  rock(p: Point, x: number, y: number, z: number, color: number) {
    this.shape(pebble, p, point(x, y, z), color);
  }

  cloud(p: Point, w: number, h: number) {
    this.shape(puff, p, point(w, h, .72 * w), 0xfff2e0);
  }

  beam(a: Point, b: Point, width: number, color: number) {
    const delta = b.clone().sub(a);
    const scale = point(width, delta.length(), width);
    this.shape(cube, a.clone().lerp(b, .5), scale, color, new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()));
  }

  add(scene: THREE.Scene) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    scene.add(mesh);
    return mesh;
  }
}

// Curved, folded leaves with a central rib and cuts along the edge.
function frond(s: Scenery, origin: Point, angle: number, length: number, lift: number, drop: number, color: number) {
  const u = point(Math.cos(angle), 0, Math.sin(angle));
  const v = point(-u.z, 0, u.x);
  const vein = (t: number) => origin.clone().addScaledVector(u, length * t)
    .addScaledVector(up, length * (lift * t - drop * t * t));
  for (let i = 0; i < 7; i++) {
    const t = i / 7, end = (i + 1) / 7;
    const a = vein(t), b = vein(end);
    for (const side of [-1, 1]) {
      const rim = (f: number) => {
        const width = .212 * length * Math.sin(Math.PI * f);
        return vein(f).addScaledVector(v, side * width).addScaledVector(up, -width * .52).addScaledVector(u, width * .26);
      };
      s.quad(a, b, rim(end), rim(t + (i > 1 ? .024 : 0)), side > 0 ? color : 0x20945c);
    }
  }
}

function palm(s: Scenery, base: Point, height: number, lean: number) {
  const path = (t: number) => base.clone().add(point(lean * height * t * t, height * t, -.12 * height * t));
  // Tapering segments and raised collars along the curved trunk.
  for (let i = 0; i < 11; i++) {
    const t = i / 11;
    const width = height * (.087 - .041 * t);
    s.beam(path(t - .015), path(t + .1), width, i % 2 ? 0x985335 : 0xb46337);
    s.beam(path(t + .065), path(t + .086), width * 1.1, 0xd58a49);
  }
  const crown = path(1);
  for (let j = 0; j < 11; j++) {
    const high = j >= 7;
    frond(s, crown, j * tau / 7 + (high ? .4 : 0), height * (high ? .38 : .5),
      high ? 1.62 : .93, high ? 1.03 : 1.37 + .18 * Math.sin(j * 5),
      [0x85c43d, 0x45bc55, 0x38ad55, 0xb4d843][j % 4]);
  }
  const r = height * .049;
  for (let i = 0; i < 3; i++) {
    s.rock(crown.clone().add(point((i - 1) * r * 1.35, -r * (i === 1 ? 2.4 : 1), r)), r, r * 1.2, r, 0x914832);
  }
}

function island(s: Scenery, x: number, z: number, side: number) {
  const rings = [[1, -.16], [.92, .62], [.69, 1.65], [.41, 2.13], [0, 2.3]];
  const edge = (i: number, j: number) => {
    const a = i * tau / 20, [radius, height] = rings[j];
    return point(x + 13 * radius * Math.cos(a), tide + height + .19 * radius * Math.cos(a * 4), z + 8 * radius * Math.sin(a));
  };
  for (let i = 0; i < 20; i++) {
    for (let j = 0; j < rings.length - 1; j++) {
      s.quad(edge(i, j), edge(i + 1, j), edge(i + 1, j + 1), edge(i, j + 1), [0xf5a954, 0xffd485, 0xffde97, 0x9bc446][j]);
    }
  }
  const local = (dx: number, h: number, dz: number) => point(x + side * dx, tide + h, z + dz);
  palm(s, local(side > 0 ? 6.5 : 3.1, 1.75, 1), side > 0 ? 13.6 : 15.5, side * .21);
  palm(s, local(side > 0 ? 7.3 : 5.5, 1.2, -2), 8.3, side * .18);
  palm(s, local(1.1, 1.65, -3), 10, -side * .25);
  for (let j = 0; j < 6; j++) {
    const p = local(1.25 + j * 1.63, 1.68 - j * .14, 3.4 - Math.cos(j));
    s.rock(p, 1.7, 1.35, 1.4, j % 2 ? 0x198857 : 0x68b941);
    for (let k = 0; k < 6; k++) frond(s, p, k * tau / 6, 2.05 + .48 * Math.cos(j), 2.7, 1.7, k % 2 ? 0x99ce3b : 0x31b866);
    if (j % 2) s.rock(p.clone().add(point(0, 1.64, 1)), .43, .52, .46, 0xff5734);
  }
  for (let i = 0; i < 5; i++) {
    const scale = 1 + .45 * Math.cos(i * 2);
    s.rock(local(7 + 1.5 * i, .1, 6 - i * .75), 1.45 * scale, scale, scale, i % 2 ? 0xc17e5a : 0xae7162);
  }
}

function waterfront(s: Scenery) {
  // A stepped coastal skyline with painted balconies and glazed towers.
  const colors = [0x4279aa, 0xef8466, 0x3389ad, 0xffad58, 0x5275a1, 0x57b7be, 0xd77672];
  s.box(56, tide + .6, -129, 240, 1.6, 16, 0x547e85);
  for (let i = 0; i < 40; i++) {
    const x = -55 + i * 5.8, z = -128 + 3 * Math.cos(i * 1.3);
    const low = Math.abs(x - 85) < 15 || Math.abs(x - 23) < 21;
    const h = 4.2 + (1 + Math.sin(22.9 * i) * .76 + Math.cos(7.45 * i) * .24) * (low ? 2 : 9.1);
    const w = 5 + Math.sin(i);
    s.box(x, tide + h / 2, z, w, h, 5, colors[i % colors.length]);
    if (h > 12) {
      s.box(x, tide + h, z, w * .78, 1.5, 4, 0x5b7395);
      if (i % 2) s.box(x, tide + h + 1.7, z, .27, 3.4, .27, 0x4f587a);
      else s.box(x, tide + h + 1.3, z, w * .52, 1.2, 3, 0x467696);
    }
    for (let j = 3; j < h - 1; j += 2.1) {
      s.box(x, tide + j, z + 2.54, w * (i % 3 ? .76 : 1.08), .69, .16, (j < 6 && i % 2) ? 0xffdc85 : 0x316284);
    }
    s.rock(point(x, tide + 1.5, -120), 5.5, 2 + Math.sin(i), 2.1, 0x168b77);
  }

  // Single-pylon cable-stayed span, inspired by the Lekki–Ikoyi bridge.
  const z = -87, road = 9.5;
  s.box(55, road, z, 230, .92, 2.2, 0x566285);
  s.box(55, road + .57, z, 230, .25, 2.25, 0xffc170);
  for (let i = -48; i < 170; i += 13) {
    if (i > -4 && i < 63) continue;
    s.box(i, road / 2, z, 1, road, 1.5, 0x657a94);
  }
  for (const sign of [-1, 1]) {
    s.beam(point(30 + sign * 2.25, 2, z), point(30, 24, z), 1.25, 0xffe2b7);
    for (let k = 0; k < 7; k++) {
      s.beam(point(30 + sign * k * .085, 23 - k * .83, z), point(30 + sign * (36 - k * 4.6), road + .5, z), .21, 0xffedc6);
    }
  }
}

function sailboat(scene: THREE.Scene, scale: number, paint: number) {
  const s = new Scenery();
  // A tapered hull, cream gunwale and two wind-filled, striped sails.
  for (const d of [-1, 1]) {
    s.quad(point(-3, .9, 0), point(-1.8, -.25, .5 * d), point(1.75, -.25, .5 * d), point(3.4, .9, 0), 0x563653);
    s.beam(point(-3, .88, .26 * d), point(3.4, .88, .26 * d), .21, 0xffdf92);
  }
  s.beam(point(.3, .65, 0), point(.3, 7.3, 0), .095, 0x654757);
  s.triangle(point(.3, 7.3, 0), point(.3, 6.52, 0), point(-1.3, 7.15, 0), paint);
  for (const d of [-1, 1]) {
    const a = point(.3 + d * .18, 1.32, 0);
    const b = point(3 * d, 1.21, 0);
    const top = point(a.x, d > 0 ? 5.82 : 6.93, 0);
    for (let j = 0; j < 4; j++) {
      const sail = (p: Point, f: number) => p.clone().lerp(top, f).add(point(-.23 * Math.sin(f * Math.PI), 0, .36 * Math.sin(f * Math.PI)));
      s.quad(sail(a, j / 4), sail(b, j / 4), sail(b, (j + 1) / 4), sail(a, (j + 1) / 4),
        d === -1 ? j === 1 ? 0xffedd1 : paint : j === 0 ? paint : 0xfff6d9);
    }
  }
  const boat = s.add(scene);
  boat.scale.setScalar(scale);
  return boat;
}

// Shallow aquamarine shelves, a path of golden sunlight and broken reflections.
// All ripples are in world units, so they stay put during a camera move.
function sea(scene: THREE.Scene) {
  const uniforms = {
    clock: { value: 0 },
    firstBoat: { value: new THREE.Vector2() },
    secondBoat: { value: new THREE.Vector2() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float clock;
      varying vec3 water;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        world.y += .068 * sin(world.z * .83 + world.x * .26 + 1.6 * clock)
                 + .047 * sin(world.x * .84 - world.z * .58 - 1.23 * clock);
        water = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float clock;
      uniform vec2 firstBoat, secondBoat;
      varying vec3 water;
      float noise21(vec2 p) {
        vec3 a = fract(p.xyx * vec3(.1051,.1327,.0973));
        a += dot(a, a.yzx + 31.32);
        return fract((a.x + a.y) * a.z);
      }
      float shore(vec2 p) {
        return length(p / vec2(13.,8.));
      }
      vec3 reflection(vec3 base, vec2 boat, vec3 tint, float scale, float ripple) {
        vec2 p = (water.xz - boat) / scale;
        p.x += ripple * 1.5;
        float mask = smoothstep(-.4, .45, p.y) * (1. - smoothstep(0., 16., p.y));
        mask *= 1. - smoothstep(2., 3.4, abs(p.x) + .13 * p.y);
        return mix(base, p.y < 2. ? vec3(.02,.17,.23) : tint, mask * (.41 + .4 * ripple));
      }
      void main() {
        vec2 p = water.xz;
        float depth = smoothstep(12., 140., -p.y);
        float shoreDist = min(shore(p - vec2(13.2,-15.)), shore(p - vec2(101.,-15.)));
        float shallows = 1. - smoothstep(.98, 1.82, shoreDist);
        vec3 color = mix(vec3(.007,.54,.63), vec3(.037,.34,.6), smoothstep(0., 75., -p.y));
        color = mix(color, vec3(.18,.87,.64), shallows);
        vec2 tile = floor(p * vec2(.19,.48));
        float facet = noise21(tile + step(fract(p.x*.19), fract(p.y*.48)) * .48);
        color *= .96 + facet * .08 + (water.y - 2.3) * .59;

        float swell = p.y * 1.4 + sin(p.x * .32 + p.y * .61 + clock) * .61 - clock * .74;
        float ribbon = sin(swell * 1.69);
        float ripple = .57 * ribbon + .43 * sin(swell * 4. + p.x * .94 + clock);
        float glitter = noise21(floor(vec2(p.x * .51 + clock * .14, swell * 1.26)));
        float spark = smoothstep(.81, .96, ripple) * smoothstep(.55, .88, glitter);
        color = mix(color, vec3(.65,1.,.95), spark * .75);
        // Reflected silhouette of the distant waterfront and its low causeway.
        float skyline = -120. + 24. * noise21(vec2(floor((p.x + ripple) * .2), .3));
        color = mix(color, vec3(.18,.32,.47), .51 * (1. - smoothstep(skyline, skyline + 11., p.y)));
        color = reflection(color, firstBoat, vec3(1.,.32,.13), 1., ripple);
        color = reflection(color, secondBoat, vec3(1.,.72,.3), .72, ripple);

        float sunlight = abs((p.x - 52.) / (82. - p.y) - .19 + ripple * .023);
        float glow = 1. - smoothstep(.0, .12 + depth * .07, sunlight);
        color = mix(color, vec3(1.,.65,.24), glow * (.085 + .47 * depth));
        float glint = smoothstep(.78, .97, ripple * .47 + glitter * .32 + glow * .59);
        color = mix(color, vec3(1.,.95,.68), glint * glow * (1. - smoothstep(56., 119., -p.y)));

        float foam = shoreDist + .017 * ripple;
        float edge = 1. - smoothstep(.97, 1.015, foam);
        float wave = 1. - smoothstep(.005,.029,abs(foam - 1.08 - .03 * sin(clock * 1.23)));
        color = mix(color, vec3(.81,1.,.95), max(edge, wave * smoothstep(-.47,.07,ribbon)));
        color = mix(color, vec3(1.,.72,.48), .6 * smoothstep(25., 151., -p.y));
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(360, 176, 90, 72).rotateX(-Math.PI / 2), material);
  surface.position.set(55, tide, -38);
  scene.add(surface);
  return uniforms;
}

/** Build the lagoon once. Advance its gentle motion with elapsed seconds. */
export function coast(scene: THREE.Scene): (time: number) => void {
  const land = new Scenery();
  island(land, 13.2, -15, 1);
  island(land, 101, -15, -1);
  waterfront(land);
  land.add(scene);

  const sky = new Scenery();
  for (const [x, y, z, size] of [[-4, 29, -87, 1.3], [41, 30, -106, .8], [117, 27, -94, 1.32]]) {
    for (let i = -3; i <= 3; i++) {
      const h = (1.3 + (3 - Math.abs(i)) ** 2 * .35) * size;
      sky.cloud(point(x + i * size * 3, y + h * .36, z + Math.cos(i * 4)), 4.3 * size, h);
    }
  }
  const clouds = sky.add(scene);
  const ocean = sea(scene);
  const near = sailboat(scene, 1, 0xff553b);
  const far = sailboat(scene, .72, 0xffae2a);
  far.rotation.y = Math.PI;
  const animate = (time: number) => {
    clouds.position.x = Math.sin(time * .032) * 5;
    near.position.set(46 + 3 * Math.sin(time * .09), tide + .09 * Math.sin(time * 1.4), -24);
    near.rotation.z = .047 * Math.cos(time * 1.2);
    far.position.set(64 + 4 * Math.cos(time * .075), tide + .07 * Math.cos(time * 1.17), -47);
    far.rotation.z = .064 * Math.sin(time * 1.3);
    ocean.clock.value = time;
    ocean.firstBoat.value.set(near.position.x, near.position.z);
    ocean.secondBoat.value.set(far.position.x, far.position.z);
  };
  animate(0);
  return animate;
}
