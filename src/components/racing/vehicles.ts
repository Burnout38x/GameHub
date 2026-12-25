import * as THREE from 'three';

type Point = [number, number, number];
const sides = [-1, 1];
const carbon = 0x121423, edge = 0x37374b, black = 0x080916, alloy = 0xb6c4d3, ink = 0x141123;
const liveries = [0x00dabe, 0xff5714, 0xff174f, 0xffca0a, 0x3175ff, 0xb0f631, 0xe74bff];
const axles = [-1.32, 1.34];
const radius = .355;

// The shell and trim are built once. Each panel has its own vertices along a
// hard edge, but shares normals across the grid inside the panel.
class Batch {
  private points: number[] = [];
  private colors: number[] = [];
  private index: number[] = [];
  private rgb = new THREE.Color();

  grid(rows: Point[][], tint: number | ((row: number, col: number) => number)) {
    const stride = rows[0].length;
    for (const [row, strip] of rows.entries()) {
      for (const [col, point] of strip.entries()) {
        const i = this.points.length / 3;
        this.points.push(...point);
        const color = this.rgb.setHex(typeof tint === 'function' ? tint(row, col) : tint);
        this.colors.push(color.r, color.g, color.b);
        if (row && col) this.index.push(i - stride - 1, i - 1, i, i - stride - 1, i, i - stride);
      }
    }
  }

  quad(color: number, a: Point, b: Point, c: Point, d: Point) {
    this.grid([[a, b], [d, c]], color);
  }

  box(color: number, at: Point, size: Point, rotation: Point = [0, 0, 0]) {
    const box = new THREE.BoxGeometry(...size);
    box.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]).translate(...at);
    const start = this.points.length / 3;
    const { r, g, b } = this.rgb.setHex(color);
    this.points.push(...box.attributes.position.array);
    for (let i = 0; i < box.attributes.position.count; i++) this.colors.push(r, g, b);
    for (const i of box.index!.array) this.index.push(i + start);
    box.dispose();
  }

  geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setIndex(this.index);
    geo.computeVertexNormals();
    return geo;
  }
}

// Stations from the nose to the trailing edge, in metres. The centreline
// and wheel shoulders follow separate curves to form the four haunches.
const profile = [
  // z, half width, bonnet/deck height, shoulder height
  [-2.14,.752,.456,.446], [-2.075,.87,.489,.526], [-1.936,.948,.542,.656],
  [-1.745,.978,.574,.747], [-1.55,.995,.605,.828], [-1.32,1,.643,.865],
  [-1.07,.975,.682,.812], [-.846,.943,.707,.754], [-.538,.909,.734,.747],
  [.064,.893,.741,.746], [.49,.915,.747,.76], [.891,.978,.761,.823],
  [1.155,1.005,.784,.863], [1.34,1.014,.795,.888], [1.57,1.009,.814,.88],
  [1.82,.995,.831,.852], [2.025,.972,.814,.815], [2.117,.904,.762,.772],
];

function section(z: number) {
  let i = 1;
  while (i < profile.length - 1 && profile[i][0] < z) i++;
  const a = profile[i - 1], b = profile[i];
  const t = (z - a[0]) / (b[0] - a[0]);
  const value = (n: number) => THREE.MathUtils.lerp(a[n], b[n], t);
  const w = value(1), y = value(2), high = value(3);
  const d = Math.min(...axles.map(center => Math.abs(center - z)));
  const arch = d <= .3851 ? radius + Math.sqrt(Math.max(0, .385 ** 2 - d * d)) : .145;
  return { z, w, y, high, arch };
}

function stripes(trim: Batch, rows: (x: number) => Point[]) {
  for (const side of sides) {
    for (const [a, b, color] of [[.022,.143,carbon],[.154,.168,0xfff8da]]) {
      trim.grid([rows(side * a), rows(side * b)], color);
    }
  }
}

function hull(paint: Batch, trim: Batch) {
  const ticks = new Set(profile.map(row => row[0]));
  for (const z of axles) {
    for (let i = 0; i <= 14; i++) ticks.add(z + .385 * Math.cos(i * Math.PI / 14));
    for (const side of sides) ticks.add(z + side * .406);
  }
  const cross = [...ticks].sort((a, b) => a - b).map(section);
  for (const side of sides) {
    paint.grid(cross.map(({ z, w, y, high }) => [
      [0,y,z], [.38 * side,y - .004,z], [.63 * w * side, .55 * y + .45 * high - .018,z],
      [.79 * w * side,high - .009,z], [.873 * w * side,high,z],
      [.954 * w * side,high - .017,z], [w * side,high - .068,z],
    ]), (_, i) => [0xffffff,0xfaffff,0xbed7ef,0xedfaff,0xffffff,0xf0faff,0xc4defa][i]);
    paint.grid(cross.map(({ z, w, high, arch }) => [
      [w * side,high - .068,z], [(w - .003) * side,.73 * (high - .068) + .27 * arch,z],
      [(w - .024) * side,.32 * (high - .068) + .68 * arch,z], [(w - .005) * side,arch,z],
    ]), (_, i) => [0xecffff,0xe3f6ff,0x91adcb,0xc7d7ea][i]);
    trim.grid(cross.map(({ z, w, arch }) => [
      [(w - .005) * side,arch,z], [(w - .05) * side,arch - .016,z], [.665 * side,arch - .026,z],
    ]), black);

    // Sill, kick-up into the cooling duct and a recessed handle.
    trim.box(carbon, [.889 * side,.132,.01],[.118,.081,1.84]);
    paint.box(0xffffff, [.949 * side,.16,.01],[.009,.018,1.81]);
    const door = (z: number, y: number, offset = 0): Point => [(section(z).w + offset) * side,y,z];
    trim.quad(carbon,door(-.36,.197),door(.642,.512),door(.904,.597),door(.778,.198));
    trim.quad(black,door(.545,.403,.022),door(.878,.56,.022),door(.732,.236,.022),door(.46,.22,.022));
    trim.quad(edge,door(-.39,.198,.025),door(.667,.519,.025),door(.691,.515,.025),door(-.31,.2,.025));
    for (let i = 0; i < 3; i++) {
      const z = .524 + .086 * i;
      trim.box(edge,door(z,.326 + i * .012,.026),[.014,.188 + i * .031,.022],[-.45,0,0]);
    }
    trim.box(carbon,door(.191,.643),[.019,.033,.174],[0,side * .036,0]);
    trim.box(0x8393b4,door(.195,.652,.011),[.006,.006,.114]);

    // Vent blades above the front wheels.
    for (let i = 0; i < 3; i++) {
      const z = -1.454 + i * .076;
      const { w, high } = section(z);
      trim.box(carbon,[side * w * .846,high + .002,z],[.154,.013,.036],[0,side * .16,0]);
    }
  }
  stripes(trim, x => cross.map(({ z, y }): Point => [x, y + .003 - Math.abs(x) * .01, z]));
  trim.box(black,[0,.168,0],[1.346,.119,4.06]);
  // Wrap the front fascia, splitter and air intakes around the nose.
  for (const side of sides) {
    const nose = (x: number, y: number, offset = 0): Point =>
      [x * side,y,-2.171 + .031 * x * x + Math.max(x - .7,0) * .61 - offset];
    const columns = [0,.37,.67,.765,.873];
    paint.grid([
      [[0,.456,-2.14],[.38 * side,.452,-2.14],[.673 * side,.45,-2.14],
        [.751 * side,.378,-2.14],[.869 * side,.458,-2.075]],
      columns.map(x => nose(x,.403 - .02 * x)),
      columns.map(x => nose(x,.268,-.008)),
      columns.map(x => nose(x,.146)),
    ], row => [0xffffff,0xedf5ff,0xa6bed7,0xd3ebff][row]);
    trim.grid(columns.map(x => [nose(x,.158,.022),nose(x,.115,.029),nose(x,.101,-.138)]),
      (_,col) => [edge,carbon,black][col]);
    trim.quad(black,nose(0,.405,.012),nose(.462,.386,.012),nose(.566,.158,.012),nose(0,.158,.012));
    trim.grid([[nose(.516,.373,.017),nose(.7,.36,.023),nose(.798,.355,.026)],
      [nose(.609,.165,.017),nose(.7,.165,.023),nose(.767,.165,.026)]],carbon);
    for (let i = 0; i < 3; i++) {
      const y = .212 + .054 * i;
      trim.grid([.599 - .021 * i,.7,.771 + i * .006].map(x => [nose(x,y,.03),nose(x,y + .015,.034)]),edge);
      trim.box(carbon,nose(.225,.206 + .059 * i,.013),[.45,.014,.015]);
    }
    trim.quad(carbon,[.343 * side,.447,-2.156],[.743 * side,.404,-2.149],
      [.885 * side,.563,-2.024],[.704 * side,.543,-2.068]);
    trim.quad(0xe0f7ff,[.427 * side,.452,-2.165],[.732 * side,.425,-2.161],
      [.855 * side,.542,-2.056],[.701 * side,.506,-2.106]);
  }
}

function cabin(paint: Batch, trim: Batch, lights: Batch) {
  // Sweep the side pillars with the glass, keeping the roof rails above
  // the glazing and the rear screen curved across its width.
  const canopy = [
    // z, half width at roof, top, sill half width, sill height
    [-1.097,.718,.728,.759,.67], [-.992,.712,.807,.766,.686],
    [-.66,.658,1.039,.77,.7], [-.365,.607,1.187,.77,.713],
    [-.27,.602,1.215,.765,.719], [.021,.61,1.251,.758,.73],
    [.351,.62,1.239,.75,.743], [.532,.626,1.206,.744,.751],
    [.615,.627,1.175,.745,.751], [.908,.652,1.04,.749,.78],
    [1.178,.663,.922,.746,.783], [1.422,.683,.828,.744,.777],
  ];
  const surface = (row: number, t: number, offset = 0): Point => {
    const [z, width, y] = canopy[row];
    return [width * t,y - .055 * t * t + offset,z];
  };
  const slices = [-1, -.9, -.68, -.38, 0, .38, .68, .9, 1];
  const top = canopy.map((_, i) => slices.map(t => surface(i,t)));
  const pane = (i: number, col: number) => {
    const shade = [0x0c1229,0x1a294a,0x514769,0x15182f,0,0,0,0,0x1b1a31,0x58476a,0x28385d,0x10192d];
    return col === 0 || col === slices.length - 1 ? 0x0c1020 : shade[i];
  };
  trim.grid(top.slice(0,4),pane);
  paint.grid(top.slice(3,9),0xffffff);
  trim.grid(top.slice(8),(i,col) => pane(i + 8,col));
  stripes(trim, x => canopy.slice(3,9).map((row, i) => surface(i + 3, x / row[1], .004)));
  // Follow the curvature of the rear window with two glints and the stop light.
  const glass = (t: number, u: number): Point => {
    const a = surface(8,t), b = surface(9,t);
    return [THREE.MathUtils.lerp(a[0],b[0],u),THREE.MathUtils.lerp(a[1],b[1],u) + .002,
      THREE.MathUtils.lerp(a[2],b[2],u)];
  };
  for (const [t, width] of [[-.884,.201],[-.599,.046]]) {
    trim.grid(Array.from({length: 9}, (_,i) => [glass(t + i * .13,i/8),glass(t + i * .13 + width,i/8)]),
      row => [0x2c293f,0x433550,0x554160,0x644d6a,0x725674,0x795d7b,0x806281,0x896c88,0x60486f][row]);
  }
  lights.grid([.163,.33].map(u => [-.335,-.17,0,.17,.335].map(t => glass(t,u))),0xff1745);
  for (const side of sides) {
    const sidePane = canopy.map(([z, w, y, x, low]): Point[] => [
      [side * w,y - .055,z], [side * (w + .033),y - .086,z], [side * x,low,z],
    ]);
    trim.grid(sidePane.slice(2,9), (row, col) => col === 0 || row === 0 || row === 6 ? 0x161a30 : 0x2b3959);
    paint.grid(canopy.map((_, i) => [surface(i,side * .879,.006), surface(i,side,.004),sidePane[i][1]]),0xf4fbff);
    paint.grid(sidePane.slice(8),0xc9ddf0);
    paint.grid(sidePane.slice(0,3),0xddeafa);
    trim.box(carbon,[side * .821,.811,-.617],[.226,.051,.069],[0,side * -.15,side * .27]);
    const mirror = (scale: number, z: number) => circle(10).map((a): Point =>
      [side * (.932 + .093 * scale * Math.cos(a)),.853 + .059 * scale * Math.sin(a),z + .016 * Math.cos(a)]);
    paint.grid([mirror(.03,-.704),mirror(.81,-.67),mirror(1,-.604),mirror(1,-.545)],
      row => [0x92a9c4,0xf7ffff,0xffffff,0xcce6f3][row]);
    trim.grid([mirror(1,-.545),mirror(.83,-.528),mirror(.69,-.531),mirror(0,-.531)],
      row => [carbon,black,0x606c92,0xc8b3bf][row]);
  }
}

function plate(trim: Batch) {
  trim.box(black,[0,.398,2.153],[.458,.139,.032]);
  trim.box(0xffe1a1,[0,.398,2.173],[.422,.113,.019]);
  // Bespoke plate lettering using solid strokes. No textures or font loads.
  for (const side of sides) trim.box(0x138775,[side * .183,.398,2.184],[.024,.113,.005]);
  for (const x of [-.119,-.033,.05,.115]) trim.box(ink,[x,.397,2.185],[.016,.079,.005]);
  for (const side of sides) {
    trim.box(ink,[-.09,.398 + side * .033,2.185],[.071,.014,.005]);
    trim.box(ink,[.082,.398 + side * .033,2.185],[.076,.014,.005]);
    trim.box(ink,[.003,.398 + side * .018,2.185],[.016,.068,.005],[0,0,-side * .855]);
  }
  trim.box(ink,[-.092,.397,2.185],[.06,.013,.005]);
}

const circle = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n * 2 * Math.PI);
function tail(paint: Batch, trim: Batch, lights: Batch, jets: Batch) {
  for (const side of sides) {
    const p = (x: number, y: number, offset = 0): Point => [x * side,y,2.144 - x * x * .032 + offset];
    const strip = (batch: Batch, color: number, corners: [number, number][], offset: number) => {
      batch.grid([corners.slice(0,2), corners.slice(2).reverse()].map(pair => pair.map(([x,y]) => p(x,y,offset))),color);
    };
    // Floating wing with swept outer plates and two angled support struts.
    const foil: Point[][] = [0,.521,.84,.934].map(x => {
      const y = .947 + .038 * x * x, z = 1.865 - .085 * x * x;
      return [[x * side,y,z],[x * side,y + .019,z + .128],[x * side,y + .044,z + .202],
        [x * side,y + .013,z + .205],[x * side,y - .026,z + .121],[x * side,y,z]];
    });
    trim.grid(foil, (_, col) => [edge,0x46475d,alloy,carbon,black,edge][col]);
    trim.box(black,[side * .536,.898,1.919],[.044,.197,.103],[.35,0,0]);
    paint.box(0xfffafa,[side * .93,.98,1.916],[.035,.123,.277],[-.081,0,0]);
    trim.box(carbon,[side * .953,.979,1.917],[.018,.097,.252],[-.081,0,0]);

    for (let j = 0; j < 5; j++) {
      const z = 1.465 + j * .085;
      const { y, high } = section(z);
      trim.box(black,[side * .419, .89 * y + .11 * high, z],[.392,.019,.046],[0,-side * .06,0]);
    }

    paint.grid([
      [[0,.762,2.117],[side * .905,.772,2.117]],
      [p(0,.738),p(.922,.704)], [p(0,.528),p(.899,.516)],
      [p(0,.446),p(.929,.442)], [p(0,.226,-.008),p(.922,.197,-.009)],
      [p(0,.157,-.02),p(.882,.145,-.011)],
    ], row => [0xffffff,0xe5f5ff,0xbac9d9,0xe8f5ff,0x96adbe,0x8999ba][row]);
    // Thin continuous running light and three angled cuts in the lamp lens.
    strip(trim,carbon,[[0,.694],[.926,.705],[.854,.501],[0,.537]],.006);
    strip(trim,black,[[.235,.672],[.923,.707],[.821,.478],[.382,.501]],.009);
    strip(lights,0xff1840,[[0,.634],[.453,.655],[.414,.617],[0,.61]],.016);
    strip(lights,0xff1840,[[.453,.655],[.914,.678],[.875,.627],[.414,.617]],.016);
    strip(lights,0xff293c,[[.32,.568],[.869,.607],[.805,.526],[.383,.523]],.018);
    strip(lights,0xff8790,[[.391,.556],[.847,.583],[.818,.565],[.402,.539]],.021);
    for (let i = 0; i < 3; i++) {
      const x = .482 + i * .104;
      strip(lights,0xff4354,[[x,.553],[x + .044,.55],[x + .107,.65],[x + .048,.647]],.019);
    }
    strip(paint,0xfff5ee,[[0,.509],[.396,.505],[.329,.469],[0,.47]],.014);
    strip(trim,carbon,[[0,.352],[.951,.395],[.864,.124],[0,.101]],.016);
    strip(trim,black,[[0,.257],[.868,.323],[.793,.154],[0,.127]],.019);
    strip(trim,edge,[[0,.148],[.809,.174],[.888,.131],[0,.099]],.025);
    for (const x of [.115,.246,.413]) {
      trim.box(edge,[side * x,.221,2.146],[.028,.204,.099],[0,side * .068,0]);
    }
    // Twin flared, rolled metal outlets and their recessed black bores.
    const center = side * .667, height = .266;
    const ring = (r: number, z: number) => circle(16).map((a): Point =>
      [center + .134 * r * Math.cos(a),height + .091 * r * Math.sin(a),z]);
    trim.grid([ring(.97,2.137), ring(1,2.179), ring(.94,2.2), ring(.811,2.196),ring(.767,2.167)],
      row => [carbon,0x697386,0xd3dfed,0xbacfea,black][row]);
    trim.grid([ring(.78,2.17),ring(0,2.169)],black);
    for (const r of [.694,1.05]) {
      const flare = (radius: number, depth: number) => ring(radius * r, depth);
      jets.grid([flare(1,0),flare(.872,.187 * r),flare(.414,.555 * r),flare(.002,.91 * r)],
        row => [0xc1ffff,0x58ecff,0x0d78fa,0x001136][row]);
    }
  }
  plate(trim);
}

function wheelPair(pair: boolean) {
  const tires = new Batch();
  const angle = circle(24);
  for (const side of pair ? sides : [1]) {
    const x = pair ? .84 : 0;
    const ring = (r: number, depth: number) => angle.map((a): Point =>
      [side * (x + depth),Math.cos(a) * r,Math.sin(a) * r]);
    const profile = [
      [-.162,.24,black],[-.163,.312,black],[-.128,radius,0x242532],
      [-.052,radius,0x141522],[-.042,.35,black],[-.034,radius,0x151723],
      [.041,radius,0x151723],[.052,.35,black],[.064,radius,0x151723],
      [.128,radius,0x232636],[.161,.321,0x242531],[.169,.265,black],
      [.167,.254,0x939caf],[.161,.235,alloy],[.141,.214,carbon],[.139,.157,0x495164],
      [.14,.068,edge],[.174,.056,alloy],[.181,.039,carbon],[.182,0,carbon],
    ];
    tires.grid(profile.map(([z,r]) => ring(r,z)), row => profile[row][2]);
    for (let j = 0; j < 10; j++) {
      const a = j * Math.PI / 5;
      const spoke = (r: number, angle: number): Point =>
        [side * (x + .159),Math.cos(angle) * r,Math.sin(angle) * r];
      tires.quad(j % 2 ? 0x748096 : alloy,spoke(.053,a),spoke(.052,a + .285),spoke(.244,a + .201),spoke(.244,a + .066));
    }
  }
  return tires.geometry();
}

function coachwork() {
  const paint = new Batch(), trim = new Batch(), lights = new Batch(), jets = new Batch();
  hull(paint,trim);
  cabin(paint,trim,lights);
  tail(paint,trim,lights,jets);
  return {
    coat: paint.geometry(), fittings: trim.geometry(), lamps: lights.geometry(),
    exhaust: jets.geometry(), front: wheelPair(false), back: wheelPair(true),
  };
}

let shapes: ReturnType<typeof coachwork> | undefined;
const polished = { vertexColors: true, side: THREE.DoubleSide, specular: 0x8791aa, shininess: 48 };
const trimFinish = new THREE.MeshPhongMaterial({ ...polished, specular: 0x4d5b7a, shininess: 67 });
const wheelFinish = new THREE.MeshPhongMaterial({ ...polished, specular: 0x293447, shininess: 45 });
const hot = new THREE.MeshBasicMaterial({
  vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true, toneMapped: false,
});

export function makeVehicle(id: number) {
  const geo = shapes ??= coachwork();
  const group = new THREE.Group(), body = new THREE.Group();
  const coat = new THREE.MeshPhongMaterial({ ...polished, color: liveries[id] ?? liveries[0] });
  const lens = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const boost = new THREE.Mesh(geo.exhaust, hot);
  // Jet depth is animated around the plane of the outlets.
  boost.position.z = 2.18;
  const wheels = sides.map(side => {
    const wheel = new THREE.Mesh(geo.front,wheelFinish);
    wheel.scale.x = side;
    wheel.position.set(.84 * side,radius,axles[0]);
    return wheel;
  });
  const rear = new THREE.Mesh(geo.back,wheelFinish);
  rear.position.set(0,radius,axles[1]);
  body.add(new THREE.Mesh(geo.coat,coat),new THREE.Mesh(geo.fittings,trimFinish),new THREE.Mesh(geo.lamps,lens),boost);
  group.add(body, rear, ...wheels);

  function update(distance: number, steer: number, braking: boolean, boosting: boolean, time: number) {
    const roll = -distance / radius;
    rear.rotation.x = roll;
    for (const wheel of wheels) wheel.rotation.set(roll, -.29 * steer, 0, 'YXZ');
    body.rotation.z = steer * .035;
    body.rotation.x = braking ? -.022 : boosting ? .018 : 0;
    body.position.y = .004 * Math.sin(distance * .9);
    lens.color.setScalar(braking ? 5.2 : .84);
    boost.visible = boosting;
    boost.scale.z = boosting ? .95 + .16 * Math.sin(time * 39) + .113 * Math.sin(time * 83) : 0;
  }
  update(0,0,false,false,0);
  return { group, update };
}
