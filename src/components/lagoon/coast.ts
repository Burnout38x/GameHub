import * as THREE from 'three';
import type { Course } from '@/lib/lagoon/engine';

const tide = 2.3;
const tau = Math.PI * 2;
const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Point = THREE.Vector3;

// From bright morning on the jetty to the blue hour on the spire. Colours
// are authored in sRGB and converted to linear once when the course changes.
const light = {
  jetty: {
    zenith: 0x1361bf, sky: 0x43c0f1, haze: 0x8fdcea, horizon: 0xffecc4, halo: 0xffda77,
    deep: 0x067ab7, water: 0x04bec4, sandbar: 0x57f5cb, glint: 0xffeda3,
    cloud: 0xfffaf2, city: 0xffffff, windows: 0xcfe1ca,
  },
  arches: {
    zenith: 0x60459d, sky: 0xf48591, haze: 0xffad80, horizon: 0xffdf83, halo: 0xff952d,
    deep: 0x594ba5, water: 0x1472a2, sandbar: 0x58cac5, glint: 0xffb34b,
    cloud: 0xffcd97, city: 0xf6b2cc, windows: 0xffd776,
  },
  spire: {
    zenith: 0x101146, sky: 0x4047a3, haze: 0x7669bb, horizon: 0xf58caf, halo: 0x9abaff,
    deep: 0x263885, water: 0x086598, sandbar: 0x24c6c1, glint: 0x87eaff,
    cloud: 0x8d8ac1, city: 0x9182c4, windows: 0xffe7a4,
  },
};

// Each batch can have its own atmospheric tint or motion. No textures,
// depth passes or mirror cameras.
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
    const start = this.colors.length;
    this.shape(puff, p, point(w, h, .72 * w), 0xffffff);
    const white = new THREE.Color(0xffffff);
    for (let i = start; i < this.colors.length; i += 3) {
      const y = (this.vertices[i+1] - p.y) / h;
      this.ink.setHex(0x9bbce8).lerp(white, THREE.MathUtils.smoothstep(y, -.96, .46));
      this.ink.toArray(this.colors, i);
    }
  }

  beam(a: Point, b: Point, width: number, color: number) {
    const delta = b.clone().sub(a);
    const scale = point(width, delta.length(), width);
    this.shape(cube, a.clone().lerp(b, .5), scale, color, new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()));
  }

  add(scene: THREE.Scene, unlit = false) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    const options = { vertexColors: true, side: THREE.DoubleSide };
    if (!unlit) geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, unlit ? new THREE.MeshBasicMaterial(options) : new THREE.MeshLambertMaterial(options));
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
        const width = .217 * length * Math.sin(Math.PI * f);
        return vein(f).addScaledVector(v, side * width).addScaledVector(up, -width * .63).addScaledVector(u, width * .26);
      };
      s.quad(a, b, rim(end), rim(t + (i > 1 ? .024 : 0)), side > 0 ? color : i < 3 ? 0x08745a : 0x16ae6c);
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
      [0x83da31, 0x35d559, 0x37bf4e, 0xc4e84b][j % 4]);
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
  palm(s, local(side > 0 ? 6.1 : 4.15, 1.65, 1), side > 0 ? 12.4 : 12.9, side * .23);
  palm(s, local(side > 0 ? 6.8 : 5.6, 1.2, -2), 7.9, side * .245);
  palm(s, local(2.1, 1.65, -3), 9.2, -side * .28);
  for (let j = 0; j < 6; j++) {
    const p = local(1.25 + j * 1.63, 1.68 - j * .14, 3.4 - Math.cos(j));
    s.rock(p, 1.7, 1.35, 1.4, j % 2 ? 0x198857 : 0x68b941);
    for (let k = 0; k < 6; k++) frond(s, p, k * tau / 6, 2.05 + .48 * Math.cos(j), 2.7, 1.7, k % 2 ? 0x99ce3b : 0x31b866);
    // Little hibiscus clusters in the understorey.
    const bud = p.clone().add(point(0, 1.64 + .34 * Math.cos(j), 1.6));
    for (let k = 0; k < 5; k++) {
      const a = k * tau / 5;
      s.rock(bud.clone().add(point(.33 * Math.cos(a),.32 * Math.sin(a),0)), .31,.36,.21,j % 2 ? 0xff384b : 0xff8614);
    }
    s.rock(bud.clone().add(point(0, 0, .24)), .19, .19, .21, 0xffdb44);
  }
  for (let i = 0; i < 5; i++) {
    const scale = 1 + .45 * Math.cos(i * 2);
    s.rock(local(7 + 1.5 * i, .1, 6 - i * .75), 1.45 * scale, scale, scale, i % 2 ? 0xc17e5a : 0xae7162);
  }
}

function waterfront(s: Scenery, lights: Scenery) {
  // Keep the tallest clusters off the shot line. The low central bay lets
  // the sun meet the water between the two halves of the skyline.
  const colors = [0x4487aa, 0x817da5, 0x3a96ba, 0x4770a1, 0x528ab8, 0x47acbc];
  const z = -123;
  s.box(56, tide + .4, z, 480, 1.2, 6, 0x368da0);
  for (let i = -22; i < 44; i++) {
    const x = i * 5.1;
    const cluster = Math.min(1, Math.abs(x-85)/17) * (.5 + .5 * Math.cos((x-55) * .115));
    const h = 2 + (.24 + .76 * cluster) * (8 + 5 * Math.cos(2.47*i));
    const w = 4.4 + Math.cos(i * 1.3);
    const y = tide + h, front = z + Math.sin(i) * 1.6;
    const color = colors[Math.abs(i) % colors.length];
    s.box(x + 3, tide + h * .64, z - 11, 7.8, h * 1.28, 4, 0x5697bf);
    s.box(x, tide + h / 2, front - 2, w, h, 4, color);
    s.box(x - w * .39, tide + h / 2, front + .05, w * .22, h, .14, 0x36598d);
    if (h > 7) {
      s.box(x, y + .5, front - 2, w * .78, 1, 3, 0x4c83a1);
      if (i % 2) s.box(x, y + 1.65, front - 2, .18, 2.4, .18, 0x355579);
      else s.box(x, y + 1.2, front - 2, w * .5, 1.2, 2, 0x417391);
    }
    // Facade panels face the bay and only need a single quad each.
    for (let j = 3; j < h - .5; j += 1.55) {
      const t = tide + j, left = x - w * .24, right = x + w * .4;
      const pane = (u: number, y: number) => point(u, y, front + .1);
      const lit = Math.cos(i * 39.2 + j * 1.42) > .42;
      (lit ? lights : s).quad(pane(left,t),pane(right,t),pane(right,t+.36),pane(left,t+.36),lit ? 0xfff3e1 : 0x68b2c0);
    }
    s.rock(point(x, tide + .8, z + 4), 5.4, 1.4 + Math.cos(i) * .6, 2.1, 0x138278);
  }

  // The fan of ivory cables and a single split pylon evoke Lekki–Ikoyi.
  const span = -87, road = 7.85, mast = 5;
  s.box(55, road, span, 234, .6, 2.2, 0x3d6393);
  s.box(55, road + .41, span, 234, .25, 2.25, 0xffc170);
  for (let i = -48; i < 170; i += 13) {
    if (Math.abs(i-mast) > 31) {
      s.box(i, road / 2, span, .72, road, 1.3, 0x4c7899);
      s.box(i, road - .58, span, 1.9, .54, 1.6, 0x587496);
    }
    for (let j = 0; j < 3; j++) lights.box(i+j*4.33,road+.58,span+1.1,.36,.2,.15,0xfff5cc);
  }
  for (const sign of [-1, 1]) {
    s.beam(point(mast + sign*2.22, 2, span),point(mast, 17.7, span),.91,0xffefd7);
    s.beam(point(mast + sign*2.27, 2, span+.44),point(mast, 17.7, span+.44),.21,0xffc378);
    for (let k = 0; k < 7; k++) {
      s.beam(point(mast + sign*k*.085, 17.2 - k*.68, span),
        point(mast + sign*(32 - k*4.1), road+.5, span),.12,0xffedcf);
    }
  }
  lights.box(mast,17.8,span,.54,.24,.56,0xff9065);
}

function sailboat(scene: THREE.Scene, scale: number, paint: number) {
  const s = new Scenery();
  // A tapered hull, cream gunwale and two wind-filled, striped sails.
  for (const d of [-1, 1]) {
    s.quad(point(-3, .9, 0), point(-1.8, -.25, .5 * d), point(1.75, -.25, .5 * d), point(3.4, .9, 0), 0x563653);
    s.beam(point(-3, .88, .26 * d), point(3.4, .88, .26 * d), .21, 0xffdf92);
  }
  s.beam(point(.3, .65, 0), point(.3, 7.3, 0), .095, 0x654757);
  s.triangle(point(.3, 7.3, 0), point(.3, 6.52, 0), point(-1.3, 7.15, 0), 0x00a363);
  s.quad(point(-.18,7.255,.02),point(-.18,6.709,.02),point(-.72,6.92,.02),point(-.72,7.204,.02),0xffffff);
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

function palette() {
  return {
    zenith: { value: new THREE.Color() }, sky: { value: new THREE.Color() },
    haze: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    halo: { value: new THREE.Color() }, glint: { value: new THREE.Color() },
    waterColor: { value: new THREE.Color() }, deep: { value: new THREE.Color() },
    sandbar: { value: new THREE.Color() }, night: { value: false },
    sun: { value: point(177, 13, -174) },
  };
}

// A screen-filling triangle pair, drawn only where opaque geometry leaves
// the sky visible. The sun stays in the same bay when the camera swings.
function skyDome(scene: THREE.Scene, uniforms: ReturnType<typeof palette>) {
  const material = new THREE.ShaderMaterial({
    uniforms, depthWrite: false,
    vertexShader: `
      varying vec3 look;
      void main() {
        vec3 ray = vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
        look = (vec4(ray, 0.) * viewMatrix).xyz;
        gl_Position = vec4(position.xy, 1., 1.);
      }
    `,
    fragmentShader: `
      varying vec3 look;
      uniform vec3 zenith, sky, haze, horizon, halo, sun;
      uniform bool night;
      void main() {
        vec3 ray = normalize(look);
        // Both sides of the horizon meet in the same band of haze, even
        // above a high shot or while orbiting the towers.
        float altitude = cameraPosition.y - 2.3;
        float height = ray.y + altitude * inversesqrt(altitude * altitude + 205. * 205.);
        vec3 color = mix(horizon, sky, smoothstep(-.02, .083, height));
        color = mix(color, zenith, smoothstep(.043, .206, height));
        vec3 delta = ray - normalize(sun - cameraPosition);
        float d = length(delta);
        float glow = 1. - smoothstep(.012, .18, d);
        color = mix(color, halo, glow * glow * .67);
        color += halo * .46 * (1. - smoothstep(.016,.059,d));
        float disk = 1. - smoothstep(.022, .0235, d);
        if (night) {
          disk *= smoothstep(.0175,.019,length(delta.xy - vec2(.008,.007)));
          vec2 cell = ray.xy * 33.;
          float seed = fract(dot(floor(cell), vec2(.3231,.719)) * 61.371);
          vec2 local = abs(fract(cell) - .5);
          float star = 1. - smoothstep(.014,.093, min(local.x,local.y) * 2. + max(local.x,local.y) * .54);
          color += star * smoothstep(.91,1.,seed) * smoothstep(.022,.11,height);
        }
        color = mix(color, night ? vec3(.94,1.,1.) : vec3(1.,.99,.78), disk);
        gl_FragColor = vec4(mix(haze,color,smoothstep(0.,.026,height)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2,2), material);
  sky.frustumCulled = false;
  sky.renderOrder = 2;
  scene.add(sky);
}

// Shallow aquamarine shelves, a path of golden sunlight and broken reflections.
// All ripples are in world units, so they stay put during a camera move.
function sea(scene: THREE.Scene, colors: ReturnType<typeof palette>) {
  const uniforms = {
    ...colors,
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
      uniform vec3 deep, waterColor, sandbar, haze, glint, sun;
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
        float depth = smoothstep(0., 113., -p.y);
        float range = distance(cameraPosition.xz, p);
        if (range > 205.) discard;
        float shoreDist = min(shore(p - vec2(20.,-15.)), shore(p - vec2(114.,-11.)));
        float shallows = 1. - smoothstep(.98, 1.82, shoreDist);
        vec3 color = mix(waterColor,deep,smoothstep(-8., 72., max(-p.y,(range-80.) * .78)));
        color *= .61 + .39 * smoothstep(0.,18.,abs(p.y - 2.));
        color = mix(color,sandbar,shallows);
        vec2 tile = floor(p * vec2(.19,.48));
        float facet = noise21(tile + step(fract(p.x*.19), fract(p.y*.48)) * .48);
        color *= .93 + facet * .14 + (water.y - 2.3) * .98;

        float swell = p.y * 1.4 + sin(p.x * .32 + p.y * .61 + clock) * .61 - clock * .74;
        float ribbon = sin(swell * 1.69);
        float ripple = .57 * ribbon + .43 * sin(swell * 4. + p.x * .94 + clock);
        float glitter = noise21(floor(vec2(p.x * .51 + clock * .14, swell * 1.26)));
        float spark = smoothstep(.72, .97, ripple) * smoothstep(.51, .92, glitter);
        float grazing = smoothstep(.48,.96,abs(p.x - cameraPosition.x)/range);
        color = mix(color, sandbar + .36, spark * (.72 - .65 * grazing));
        // Reflected silhouette of the distant waterfront and its low causeway.
        float skyline = -120. + 24. * noise21(vec2(floor((p.x + ripple) * .2), .3));
        color = mix(color, deep * .54, .78 * (1. - smoothstep(skyline, skyline + 11., p.y)));
        float bridge = abs(p.y + 87. + ripple * 1.3);
        color *= .63 + .37 * smoothstep(.2,3.5,bridge);
        color = reflection(color, firstBoat, vec3(1.,.32,.13), 1., ripple);
        color = reflection(color, secondBoat, vec3(1.,.72,.3), .72, ripple);

        float sunlight = distance(normalize(p-cameraPosition.xz), normalize(sun.xz-cameraPosition.xz));
        float glow = 1. - smoothstep(.0, .097 + depth * .05, abs(sunlight + ripple * .018));
        color = mix(color,glint, glow * (.042 + .43 * depth));
        float reflection = smoothstep(.8, 1.06, ripple * .45 + glitter * .38 + glow * .52);
        color = mix(color, glint + .28, reflection * glow * (1. - smoothstep(75.,125.,-p.y)));

        float foam = shoreDist + .017 * ripple;
        float edge = 1. - smoothstep(.97, 1.015, foam);
        float wave = 1. - smoothstep(.005,.029,abs(foam - 1.08 - .03 * sin(clock * 1.23)));
        color = mix(color, vec3(.81,1.,.95), max(edge, wave * smoothstep(-.47,.07,ribbon)));
        // Contact shade connects the timber piles to the water. Broken
        // reflections extend past the deck on the side facing the viewer.
        float pier = 1. - smoothstep(36.6,37.4,abs(p.x-56.));
        float post = abs(mod(p.x + ripple * .32 + 2., 4.) - 2.);
        float postShadow = (1. - smoothstep(.19,.48,post)) * (1. - smoothstep(2.36,8.,p.y));
        float shadow = 1. - smoothstep(2.56,4.6,abs(p.y - .32 + ripple * .15));
        color *= 1. - pier * max(shadow * .66,postShadow * smoothstep(1.7,2.36,p.y) * .68);
        color = mix(color, haze, .41 * smoothstep(54.,140.,-p.y));
        color = mix(color, haze, smoothstep(168.,205.,range));
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const area = new THREE.PlaneGeometry(360, 176, 90, 72).rotateX(-Math.PI / 2);
  // Only the outermost rows extend to the horizon. Keep the more densely
  // tessellated patch of animated water where the player can see the swells.
  const positions = area.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    if (Math.abs(positions.getX(i)) > 179) positions.setX(i, positions.getX(i) * 2);
    if (Math.abs(positions.getZ(i)) > 87) positions.setZ(i, positions.getZ(i) * 4);
  }
  const surface = new THREE.Mesh(area, material);
  surface.position.set(55, tide, -38);
  scene.add(surface);
  return uniforms;
}

/** Build the lagoon once. Advance its gentle motion with elapsed seconds. */
export function coast(scene: THREE.Scene): (time: number, course?: Course) => void {
  const colors = palette();
  const fog = new THREE.Fog(0xffffff, 101, 278);
  scene.fog = fog;
  skyDome(scene, colors);
  const land = new Scenery();
  island(land, 20, -15, 1);
  island(land, 114, -11, -1);
  land.add(scene);

  const buildings = new Scenery(), lamps = new Scenery();
  waterfront(buildings,lamps);
  const city = buildings.add(scene,true);
  const windows = lamps.add(scene,true);
  city.position.x = windows.position.x = 54;
  windows.material.fog = false;
  const sky = new Scenery();
  for (const [x, y, z, size] of [[-4, 18, -107, 1.26], [43, 18.5, -110, .81], [117, 16, -111, 1.21],
    [21, 34, -92, 1.11], [123, 34, -106, 1.6], [73, 24, -93, .54]]) {
    for (let i = -3; i <= 3; i++) {
      const h = (1.23 + (3 - Math.abs(i)) * (1.17 + .69 * Math.sin(i + x))) * size;
      sky.cloud(point(x + i * size * 3.5, y + h * .72, z + Math.cos(i * 4)), (3.3 + h * .23) * size, h);
    }
  }
  const clouds = sky.add(scene, true);
  clouds.material.fog = false;
  const ocean = sea(scene,colors);
  const near = sailboat(scene, 1, 0xff553b);
  const far = sailboat(scene, .72, 0xffae2a);
  far.rotation.y = Math.PI;
  let previous: Course | undefined;
  const animate = (time: number, course: Course = 'jetty') => {
    if (previous !== course) {
      previous = course;
      const look = light[course];
      fog.color.setHex(look.haze);
      clouds.material.color.setHex(look.cloud);
      city.material.color.setHex(look.city);
      windows.material.color.setHex(look.windows);
      colors.night.value = course === 'spire';
      colors.sun.value.y = course === 'arches' ? 10.8 : 13;
      colors.waterColor.value.setHex(look.water);
      for (const key of ['sky','zenith','haze','halo','horizon','deep','glint','sandbar'] as const) {
        colors[key].value.setHex(look[key]);
      }
    }
    clouds.position.x = Math.sin(time * .032) * 5;
    near.position.set(57 + 1.8 * Math.sin(time * .09), tide + .09 * Math.sin(time * 1.4), -24);
    near.rotation.z = .047 * Math.cos(time * 1.2);
    far.position.set(79 + 2.2 * Math.cos(time * .075), tide + .07 * Math.cos(time * 1.17), -47);
    far.rotation.z = .064 * Math.sin(time * 1.3);
    ocean.clock.value = time;
    ocean.firstBoat.value.set(near.position.x, near.position.z);
    ocean.secondBoat.value.set(far.position.x, far.position.z);
  };
  animate(0);
  return animate;
}
