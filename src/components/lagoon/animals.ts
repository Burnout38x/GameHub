import * as THREE from 'three';
import type { Ball } from '@/lib/lagoon/engine';

type Point = [number, number, number];
const sides = [-1, 1];
const cream = 0xfff4cf;
const ink = 0x16182e;
const featherFinish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78 });
const eyeFinish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .19 });

// Batch the different colours of a moving part into a single indexed mesh.
// A whole bird needs four draws, irrespective of the number of feathers.
class Sculpt {
  private vertices: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  add(shape: THREE.BufferGeometry, color: number) {
    const offset = this.vertices.length / 3;
    const rgb = new THREE.Color(color);
    const { position, normal } = shape.attributes;
    for (let i = 0; i < position.count; i++) {
      this.vertices.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.colors.push(rgb.r, rgb.g, rgb.b);
    }
    for (const index of shape.index!.array) this.indices.push(offset + index);
    shape.dispose();
  }

  oval(color: number, at: Point, size: Point, angles: Point = [0, 0, 0]) {
    const n = Math.max(...size) > .48 ? 18 : Math.max(...size) > .13 ? 12 : 8;
    const shape = new THREE.SphereGeometry(1, n, Math.ceil(n * .63));
    shape.scale(...size).rotateX(angles[0]).rotateY(angles[1]).rotateZ(angles[2]).translate(...at);
    this.add(shape, color);
  }

  // Swept teardrop with a rounded root and a fine tip. Its long axis follows
  // the shaft, while the arch bends the vane away from the underlying body.
  plume(color: number, root: Point, tip: Point, width: number, depth: number, arch = 0) {
    const shape = new THREE.SphereGeometry(1, 10, 8);
    const a = new THREE.Vector3(...root), b = new THREE.Vector3(...tip);
    const p = shape.attributes.position;
    const length = a.distanceTo(b);
    for (let i = 0; i < p.count; i++) {
      const t = p.getZ(i);
      p.setXYZ(i, p.getX(i) * width * (1 - t * .64),
        p.getY(i) * depth * (1 - t * .5) + arch * (1 - t * t), t * length / 2);
    }
    shape.computeVertexNormals();
    const orientation = new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0));
    shape.applyMatrix4(orientation).translate(...a.lerp(b, .5).toArray());
    this.add(shape, color);
  }

  line(color: number, radius: number, ...points: Point[]) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    this.add(new THREE.TubeGeometry(curve, points.length * 2, radius, 6), color);
  }

  mesh(name: string, material = featherFinish) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    return mesh;
  }
}

// Both eyes share a pivot at pupil height. The glints and lids squash together.
function eyes(spacing: number, z: number, angle: number, size: number, iris: number, look: number) {
  const eye = new Sculpt();
  for (const side of sides) {
    const yaw = side * angle;
    const point = (x: number, y: number, d: number): Point => [
      side * spacing + size * (x * Math.cos(yaw) + d * Math.sin(yaw)),
      size * y, z + size * (d * Math.cos(yaw) - x * Math.sin(yaw)),
    ];
    const oval = (col: number, pos: Point, w: number, h: number, depth: number) =>
      eye.oval(col, pos, [size * w, size * h, size * depth], [0, yaw, 0]);
    oval(ink, point(0, 0, 0), .99, 1.07, .44);
    oval(0xfffdf4, point(0, -.01, .1), .89, .967, .45);
    oval(iris, point(look, .02, .44), .68, .79, .245);
    oval(0x121329, point(look + .018, .09, .55), .55, .65, .225);
    oval(0xffffff, point(look - .19, .41, .732), .195, .214, .09);
    oval(0xd3fdff, point(look + .31, -.18, .73), .08, .087, .046);
  }
  return eye.mesh('eyes', eyeFinish);
}

const colors = {
  stone: { crown: 0x138e95, shade: 0x06487c, throat: 0xff8625, wing: 0x0083af, shine: 0x56ffec, scarf: 0xed3454, iris: 0x117097 },
  iron:  { crown: 0x514991, shade: 0x292050, throat: 0xffebc0, wing: 0x50309d, shine: 0xe398ff, scarf: 0x00cfb2, iris: 0x6d329f },
  bomb:  { crown: 0xd79b22, shade: 0xa62736, throat: 0xff6921, wing: 0xf05c14, shine: 0xfff784, scarf: 0x00839d, iris: 0x973146 },
};

// Profiles run from the face to the bill tip. Each ring has an elliptical
// crown and a shallower jaw, separated by a narrow dark mouth seam.
function bill(body: Sculpt, ammo: Ball) {
  const horn = ammo === 'iron', sun = ammo === 'bomb';
  const rings = horn
    ? [[.68,.22,.3,.24], [.93,.19,.335,.29], [1.23,.17,.288,.285], [1.49,.14,.205,.205], [1.68,.09,.13,.153], [1.81,.003,.069,.103], [1.84,-.09,.008,.008]]
    : sun
    ? [[.67,.25,.192,.13], [.98,.25,.157,.118], [1.23,.226,.112,.092], [1.52,.153,.08,.069], [1.71,.047,.051,.048], [1.85,-.108,.006,.005]]
    : [[.67,.18,.262,.172], [.98,.18,.248,.157], [1.29,.175,.156,.11], [1.62,.16,.074,.058], [1.87,.145,.006,.004]];
  const sections = 12;
  for (const jaw of [1, -1]) {
    const v: number[] = [], indices: number[] = [];
    for (const [z, y, width, height] of rings) {
      const base = v.length / 3;
      for (let i = 0; i <= sections; i++) {
        const t = i * Math.PI / sections;
        v.push(Math.cos(t) * width, y + jaw * (.008 + height * Math.sin(t) * (jaw > 0 ? 1 : .66)), z);
        if (!base || !i) continue;
        const n = base + i, prev = n - sections - 1;
        const face = [prev - 1, prev, n, prev - 1, n, n - 1];
        indices.push(...(jaw === 1 ? face : face.reverse()));
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    body.add(geo, jaw > 0 ? (horn ? cream : sun ? 0x472145 : 0xff8122) : (horn ? 0xffaf52 : sun ? 0xce5523 : 0xcd321b));
  }
  for (const side of sides) {
    body.line(ink, .013, ...rings.map(([z,y,w]): Point => [side * w * .984, y, z]));
    if (!sun) body.oval(0x843a23, [side * (horn ? .304 : .221), .271, .984], [.017, .029, .065], [0, side * -.24, 0]);
  }
  if (horn) {
    body.plume(0xffa025, [0,.426,.75], [0,.399,1.49], .225,.149,.102);
    body.plume(0xffdc60, [0,.532,.832], [0,.485,1.44], .179,.096,.102);
  }
}

function wing(ammo: Ball, side: number) {
  const c = colors[ammo];
  const part = new Sculpt();
  for (let i = 0; i < 4; i++) {
    const tip: Point = [side * (.32 + .028 * i), -.61 + i * .161, -1.01 - i * .113];
    const root: Point = [side * .13, -.126 + i * .06, -.12];
    part.plume(i % 2 ? c.shade : c.wing, root, tip, .125, .145, -.05);
  }
  part.oval(c.wing, [side * .238, -.137, -.365], [.19,.361,.59], [-.29, 0, 0]);
  for (let i = 0; i < 3; i++) {
    part.plume(i === 2 ? c.shine : c.crown, [side * .37, .035 - .105 * i, -.15],
      [side * .405, -.018 - .148 * i, -.84 + .086 * i], .077, .108);
  }
  for(let i=0;i<7;i++){
    const a=i/7;
    part.plume(i%3 ? c.shade:c.wing,[side*.29,.09-a*.35,-.41],
      [side*(.5+a*.26),.13-a*.7,-1.68+.58*a],.06,.078,.02);
  }
  const mesh = part.mesh(side === 1 ? 'right' : 'left');
  mesh.position.set(side * .46, -.068, .102);
  return mesh;
}

function makeBird(ammo: Ball) {
  const c = colors[ammo];
  const body = new Sculpt(), flock = new THREE.Group();
  const sun = ammo === 'bomb', horn = ammo === 'iron';
  for (const side of [-1, 0, 1]) {
    body.plume(side ? c.shade : c.crown, [side * .076,-.25,-.61],
      [side * .43, side ? -.287 : -.026, (sun ? -1.93 : -1.66) + Math.abs(side) * .13], .17,.111,.02);
  }
  body.oval(c.shade, [0,-.17,-.15], [.736,.686,1.014], [-.139,0,0]);
  body.oval(c.throat, [0,-.235,.217], [.694,.592,.708], [-.16,0,0]);
  body.oval(horn ? 0xffffff : 0xffd888, [0,-.468,.455], [.489,.341,.463]);
  body.oval(c.crown, [0,.316,.226], [.711,.684,.685]);
  for (const side of sides) {
    body.oval(c.shade, [side * .469,.437,.557], [.297,.253,.172], [0, side * .94,.06]);
    body.oval(cream, [side * .432,.164,.622], [.236,.168,.14], [0, side * .7,0]);
    body.plume(cream, [side * .528,.17,.559], [side * .656,.196,.017], .111,.101,.019);
    body.plume(c.shine, [side * .458,.744,.534], [side * .593,.588,-.135], .083,.069,.051);
    // Two small feet with individually curved toes.
    body.oval(0xe46117, [side * .302,-.804,.145], [.164,.138,.196]);
    for (const j of [-1, 1]) {
      body.oval(0xffa130, [side * .303 + j * .076,-.889,.268], [.088,.09,.195], [.05,j * .16,0]);
    }
  }

  // Each crown has its own swept silhouette and contrasting centre plume.
  for (const side of [-1, 1]) {
    body.plume(c.wing, [side * .211,.698,.208], [side * .358,.893,-.696], .171,.115,.078);
    body.plume(c.crown, [side * .119,.801,.246], [side * .205,1.096,-.661], .158,.125,.071);
  }
  body.plume(c.shine, [0,.855,.326], [0,horn ? 1.37 : 1.21,sun ? -.79 : -.49], .158,.118,.077);
  bill(body, ammo);

  // A tapered gorget and overlapping coverts follow the neck and back.
  for(const side of sides)for(let i=0;i<6;i++){
    const a=i/6;
    body.plume(i%2?c.shade:c.crown,[side*(.5+a*.14),.47-a*.4,.04],
      [side*(.58+a*.1),.29-a*.5,-.59],.08,.043,.012);
  }

  const face = eyes(.405,.735,.74,.175,c.iris,.126);
  face.position.y = .489;
  flock.add(body.mesh('body'), face, wing(ammo, -1), wing(ammo, 1));
  flock.name = 'bird';
  flock.rotation.y = .69;
  return flock;
}

export type Crew = 'sailor' | 'lookout' | 'captain';

function makePig(rank: Crew) {
  const pink = 0xd88a83, rose = 0xd4436d, navy = 0x193e75, gold = 0xffbc32;
  const captain = rank === 'captain', lookout = rank === 'lookout';
  const jacket = captain ? 0x22244f : lookout ? 0xb91946 : navy;
  const body = new Sculpt(), piglet = new THREE.Group();
  const head = new Sculpt(), cap = new Sculpt(), face = new THREE.Group();
  body.oval(0xf67990, [0,-.33,-.072], [.871,.602,.77]);
  body.oval(0xffbbc4, [0,-.49,.236], [.661,.423,.57]);
  body.oval(jacket, [0,-.435,.106], [.918,.196,.801], [-.125,0,0]);
  body.oval(captain ? gold : cream, [0,-.508,.106], [.887,.149,.796], [-.125,0,0]);
  body.oval(jacket, [0,-.533,.104], [.854,.15,.78], [-.125,0,0]);
  body.oval(gold, [0,-.604,.87], [.103,.098,.077]);
  const curl: Point[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = -2.12 + i * .46, r = .319 - .017 * i;
    curl.push([.983 + r * Math.cos(a), -.135 + r * Math.sin(a), -.216 + .018 * i]);
  }
  body.line(pink,.052,...curl);
  head.oval(pink,[0,.104,.145],[.92,.766,.786]);
  head.oval(0xe5a799,[0,-.087,.378],[.827,.522,.603]);
  for (const side of sides) {
    body.oval(pink, [side * .478,-.737,.319], [.274,.25,.275]);
    body.oval(0x843b54, [side * .478,-.848,.425], [.227,.145,.207]);
    body.oval(0x6b2647, [side * .478,-.834,.61], [.022,.094,.022]);
    body.oval(pink, [side * .808,-.391,.173], [.171,.3,.208], [.12,0,side * .43]);
    if (captain) {
      body.oval(gold, [side * .847,-.315,.24], [.222,.095,.246], [0,0,side * -.12]);
      body.oval(jacket, [side * .863,-.446,.239], [.201,.122,.229]);
    }
    head.plume(0xff869c, [side * .544,.443,.081], [side * 1.007,.971,.051], .222,.256,.076);
    head.plume(rose, [side * .621,.564,.224], [side * .968,.887,.169], .137,.151,.026);
    head.oval(0xc4786c,[side * .594,-.046,.803],[.164,.099,.055],[0,side * .655,0]);
    for (const i of [-1, 1]) {
      head.oval(0xffd8c6,[side * (.587 + .049 * i),-.024 - .026 * i,.86 - .025 * i],[.023,.022,.025]);
    }
    head.oval(0x81344b,[side * .4,.555,.693],[.119,.032,.039],[0,side * .45,side * -.141]);
  }
  head.line(0x872442,.025,[-.171,-.254,.923],[0,-.329,.928],[.171,-.254,.923]);
  head.oval(0xffc1b3,[0,-.015,.927],[.417,.265,.208]);
  head.oval(0xff748e,[0,-.006,1.01],[.384,.241,.177]);
  for (const side of sides) {
    head.oval(rose,[side * .143,-.015,1.166],[.087,.118,.036],[0,side * .18,side * -.055]);
    head.oval(0x802044,[side * .143,-.013,1.184],[.066,.098,.031],[0,side * .18,side * -.055]);
  }
  head.oval(0xffbbc0,[0,.144,1.135],[.091,.024,.021]);

  if (captain) {
    // A scalloped, brass-edged tricorn with the crew's little anchor badge.
    cap.oval(0xb62039,[0,.028,.111],[.77,.127,.633]);
    cap.oval(jacket,[0,.207,.054],[.684,.397,.577]);
    for (const side of sides) {
      cap.plume(jacket,[side*.19,.114,.23],[side*1.058,.39,.233],.26,.21);
      cap.line(gold,.046,[0,.604,.254],[side*.252,.528,.433],[side*.61,.29,.509],[side*1.05,.398,.246]);
      cap.line(gold,.026,[0,.088,.682],[side*.51,.087,.561],[side*.96,.263,.255]);
    }
    cap.oval(0x171c3b,[0,.285,.569],[.254,.25,.124]);
    cap.add(new THREE.TorusGeometry(.058,.023,5,12).translate(0,.446,.68),cream);
    cap.line(cream,.028, [0,.39,.686], [0,.275,.713], [0,.132,.691]);
    cap.line(cream,.031, [-.153,.255,.664],[0,.132,.691],[.153,.255,.664]);
    cap.plume(0x00d6bb,[.611,.33,.22],[.993,.874,.103],.116,.113,.043);
    cap.plume(0xa5fff3,[.633,.355,.227],[.988,.867,.146],.027,.035,.039);
  } else if (lookout) {
    // Reef-red kerchief tied at the right ear, trimmed with a spotted sash.
    cap.oval(0xc41336, [0,.063,.065],[.776,.279,.674]);
    cap.oval(0xff3844, [0,.027,.071],[.832,.158,.707]);
    for (let i = -2; i<=2; i++) cap.oval(cream,[Math.sin(i*.399)*.815,.034,.077+.691*Math.cos(i*.399)],[.055,.06,.052]);
    cap.plume(0xd8193f,[.709,.055,.379],[1.239,.46,.345],.145,.126);
    cap.plume(0xff414a,[.735,.052,.352],[1.318,-.108,.386],.172,.148);
    cap.oval(0xffb42c,[.758,.031,.435],[.108,.124,.121]);
    head.add(new THREE.TorusGeometry(.15,.043,6,15).translate(.922,.457,.195),gold);
  } else {
    cap.oval(navy,[0,.028,.132],[.59,.074,.587]);
    cap.add(new THREE.CylinderGeometry(.607,.531,.192,24).translate(0,.106,0),navy);
    cap.oval(0xfffff3,[0,.255,0],[.688,.172,.592]);
    cap.oval(gold,[0,.124,.555],[.111,.11,.086]);
    cap.oval(navy,[0,.433,0],[.115,.055,.097]);
  }
  const hat = cap.mesh('cap');
  hat.position.set(lookout ? 0 : .063,.758,.113);
  hat.rotation.set(.045,-.021,captain ? -.07 : lookout ? .052 : -.17);

  const gaze = eyes(.367,.864,.367,.17,0x633759,-.084);
  gaze.position.y = .305;
  face.add(head.mesh('cheeks'),hat,gaze);
  face.name = 'face';
  piglet.add(body.mesh('body'),face);
  piglet.name = 'pig';
  piglet.rotation.y = -.259;
  return piglet;
}

// Only transforms vary between instances. Mesh data stays shared across the piers.
const templates = new Map<Ball | Crew, THREE.Group>();
function animal(kind: Ball | Crew) {
  let template = templates.get(kind);
  if (!template) {
    template = kind === 'stone' || kind === 'iron' || kind === 'bomb' ? makeBird(kind) : makePig(kind);
    templates.set(kind, template);
  }
  const group = new THREE.Group();
  group.add(template.clone());
  return group;
}

export function bird(ammo: Ball): THREE.Group { return animal(ammo); }
export function pig(rank: Crew = 'sailor'): THREE.Group { return animal(rank); }

/** The caller owns the outer group's trajectory, angle and world scale. */
export function animateAnimal(group: THREE.Group, time: number, flying: boolean, power?: Ball, age = 0): void {
  const model = group.children[0];
  // The arena passes zero in reduced-motion mode. Keep a calm, open-eyed pose.
  const t = time === 0 ? 0 : time + (flying ? 0 : group.id * .43);
  const blink = (t % 3.23) - .107;
  const gaze = model.getObjectByName('eyes')!;
  gaze.scale.y = Math.min(1, Math.max(.06, Math.abs(blink) * 11));
  if (model.name === 'pig') {
    const face = model.getObjectByName('face')!;
    face.rotation.y = .173 * Math.sin(t * 1.4);
    face.rotation.z = .047 * Math.cos(t * 1.3);
    face.position.y = Math.sin(t * 3) * .018;
  } else {
    const dive=power==='stone', lift=power==='iron';
    const pulse=Math.sin(Math.PI*Math.min(1,Math.max(0,age/.74)));
    const beat = lift ? Math.cos(age*10) : Math.sin(t * 14);
    const spread=dive?1-.91*pulse:lift?1+.7*pulse:1;
    model.scale.set(1, dive?1-.2*pulse:1, dive?1+.22*pulse:1);
    model.rotation.z = lift ? Math.sin(age*8)*pulse*.33 : 0;
    // The eye nearest the camera stays visible when the view swings behind
    // the launcher. Unfold into a forward-facing glide once airborne.
    model.rotation.y = flying ? .96 + .04 * beat : .69 + .065 * Math.sin(t * 1.83);
    model.rotation.x = flying ? -.096 : .044 * Math.sin(t * 2.65);
    for (const side of sides) {
      const vane = model.getObjectByName(side > 0 ? 'right' : 'left')!;
      vane.rotation.set(flying ? spread * .56 * beat : .044 * Math.sin(t * 3.1), flying ? -side * .75 * spread : 0,
        side * (flying ? spread * (.71 + .68 * beat) : .073 * Math.cos(t * 3.1)));
    }
  }
}
