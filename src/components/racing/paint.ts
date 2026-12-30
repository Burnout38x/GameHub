import { bend, ROAD, TRACK, type Car } from '@/lib/racing/engine';
import { padArt } from './padArt';

type Ctx = CanvasRenderingContext2D;
type Ink = string | CanvasGradient;
const TAU = Math.PI * 2;
const STEP = 4;

const BEHIND = 11;
const HORIZON = .427;
const WATER = .45;
const mod = (a: number, b: number) => ((a % b) + b) % b;
const fraction = (n: number) => mod(Math.sin(n * 138.74 + 27.451) * 38583.172, 1);

function gradient(c: Ctx, y1: number, y2: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, y1, 0, y2);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function fill(c: Ctx, ink: Ink, ...points: number[]) {
  c.fillStyle = ink;
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.fill();
}

function line(c: Ctx, ink: Ink, width: number, x: number, y: number, u: number, v: number) {
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  c.stroke();
}

function ellipse(c: Ctx, ink: Ink, x: number, y: number, rx: number, ry = rx) {
  c.fillStyle = ink;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

function halo(c: Ctx, color: string, x: number, y: number, radius: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  ellipse(c, g, x, y, radius);
}

// Static artwork is rasterized once, including the hundreds of small windows.
// All dimensions in this illustration are fractions of the viewport height.
export function waterfront(c: Ctx, width: number) {
  const sun = width * .58;
  c.fillStyle = gradient(c, 0, WATER, '#44367e', '#b85391', '#f9807a', '#ffae6b', '#ffd991');
  c.fillRect(0, 0, width, WATER);
  halo(c, '#ffbd5ce0', sun, .31, .42);
  halo(c, '#fff490ba', sun, .31, .22);
  ellipse(c, gradient(c, .21, .41, '#fffdea', '#fff4a5', '#ffc069'), sun, .313, .097);
  for (let i = 0; i < 24; i++) {
    const x = fraction(i) * width, y = .086 + fraction(i + 106) * .242;
    const span = .028 + fraction(i + 341) * .22, h = span * .058;
    const tint = y < .24 ? '#ec93ad62' : '#ffe7a061';
    fill(c, tint, x - span, y, x - span * .34, y - h * .35, x, y - h, x + span * .24, y - h * .65, x + span, y, x, y + h * .15);
    line(c, '#ffe1b559', .0014, x - span * .47, y + .003, x + span * .33, y + .003);
  }

  // A receding waterfront with a cluster of taller Marina office towers.
  for (let layer = 0; layer < 2; layer++) {
    const wall = gradient(c, .22, WATER, layer ? '#67406b' : '#d57576', layer ? '#332d54' : '#ad5877');
    let x = -.02;
    for (let i = 0; x < width; i++) {
      const n = i + layer * 500;
      const w = .014 + fraction(n + 11) * .045;
      const center = x + w / 2;
      const cluster = Math.max(0, 1 - Math.abs(center - width * .305) * 5, 1 - Math.abs(center - width * .82) * 6);
      const ht = (.017 + fraction(n + 7) * (.07 + cluster * .135)) * (layer ? .94 : 1.15);
      const y = WATER - ht;
      c.fillStyle = wall;
      c.fillRect(x, y, w, ht);
      c.fillRect(x + w * .16, y - .005, w * .58, .006);
      if (ht > .115) {
        line(c, '#744361', .0016, center, y, center, y - .025);
        ellipse(c, '#ffd5ab', center, y - .025, .0018);
      }
      const face = center < sun ? x + w * .76 : x;
      c.fillStyle = layer ? '#ee857059' : '#ffd08059';
      c.fillRect(face, y, w * .24, ht);
      if (layer) {
        for (let row = 0; row < (ht - .009) / .007; row++) {
          c.fillStyle = row % 4 ? '#251f411c' : '#f5a17238';
          c.fillRect(x, y + row * .007 + .005, w, .0027);
          if (fraction(n + row) > .37) {
            c.fillStyle = '#ffcf858c';
            const left = x + .002 + fraction(n * 21 + row) * w * .61;
            c.fillRect(left, y + row * .007 + .005, w * .21, .002);
          }
        }
      }
      x += w * (layer ? 1.04 : .92);
    }
  }
  // The distant cable crossing makes a second silhouette over the lagoon.
  for (const side of [-1, 1]) {
    const x = width * (side < 0 ? .18 : .885);
    for (let i = -7; i <= 7; i++) {
      line(c, '#463051a1', .0014, x, .256 + Math.abs(i) * .007, x + i * .028, .431);
      if (i % 3 === 0) line(c, '#392943', .007, x + i * .028, .43, x + i * .028, .452);
    }
    fill(c, '#45304e', x - .013, WATER, x - .003, .245, x + .005, .245, x + .009, WATER);
    line(c, '#ffbd74', .0025, x - side * .003, .245, x - side * .01, .43);
    line(c, '#432746', .007, x - .24, .431, x + .24, .431);
  }

  c.fillStyle = gradient(c, WATER, .84, '#bc6682', '#734f83', '#354d73', '#233a5d');
  c.fillRect(0, WATER, width, 1 - WATER);
  for (let i = 0; i < 120; i++) {
    const x = fraction(i * 19) * width;
    const depth = .016 + .125 * fraction(i + 41);
    c.fillStyle = gradient(c, WATER, WATER + depth, i % 4 ? '#37214e45' : '#ffd28557', '#a4537300');
    c.fillRect(x, WATER, .004 + fraction(i) * .043, depth);
  }
  for (let i = 0; i < 700; i++) {
    const x = fraction(109 + i) * width;
    const depth = Math.pow(fraction(96 + i), 2) * .38;
    const bright = Math.abs(x - sun) < (.07 + depth * 1.5) * fraction(i + 2);
    c.fillStyle = bright ? '#ffcd80a6' : i % 3 ? '#f8b2b32b' : '#291d4930';
    c.fillRect(x, WATER + depth, (.009 + depth * .17) * fraction(i + 31), .001 + depth * .006);
  }
  for (let i = 0; i < 5; i++) {
    const x = width * .43 + i * .026, y = .185 + Math.sin(i * 1.3) * .018;
    line(c, '#5d3557', .002, x - .008, y - .004, x, y);
    line(c, '#5d3557', .002, x, y, x + .009, y - .006);
  }
}

function palm(c: Ctx) {
  fill(c, '#352037', .45, 1, .486, .68, .452, .4, .49, .4, .545, .70, .54, 1);
  fill(c, '#af5e44', .519, 1, .521, .69, .478, .4, .49, .4, .545, .7, .54, 1);
  for (let i = 0; i < 12; i++) {
    const y = .45 + i * .046;
    const x = .473 + Math.min(.03, i * .006);
    line(c, '#6e3942', .007, x - .023, y, x + .025, y + .014);
  }
  for (let i = 0; i < 12; i++) {
    c.save();
    c.translate(.466, .407);
    c.scale(i % 2 ? 1 : -1, 1);
    c.rotate(-1.26 + .357 * (i >> 1) + fraction(i) * .25);
    const length = .26 + fraction(i + 2) * .18;
    const curve = (t: number) => length * (.75 * t * t - .52 * t);
    c.fillStyle = ['#132a37', '#104048', '#193344', '#1e5150'][i % 4];
    c.beginPath();
    c.moveTo(0, 0);
    for (let j = 1; j <= 16; j++) {
      const t = j / 16;
      const y = curve(t);
      const leaf = .034 * Math.sin(Math.PI * t);
      c.lineTo(length * t, y - leaf);
      c.lineTo(length * t - .016, y - leaf * .35);
    }
    for (let j = 15; j >= 0; j--) {
      const t = j / 16;
      const y = curve(t);
      const leaf = .068 * Math.sin(Math.PI * t);
      c.lineTo(length * t + .031, y + leaf);
      c.lineTo(length * t, y + leaf * .18);
    }
    c.fill();
    c.restore();
  }
}

const liveries = [
  ['#bbfff4', '#22efce', '#04b6af', '#006975'],
  ['#ffdc83', '#ff8b31', '#ff4719', '#ab1825'],
  ['#ffe4ee', '#ff757a', '#df2152', '#780f50'],
  ['#fffbc3', '#ffe043', '#fcab20', '#9e521b'],
  ['#c6eaff', '#5fc6fc', '#2878f7', '#2432a0'],
  ['#e9ff9f', '#b4fa5a', '#65b743', '#29604d'],
  ['#eed3ff', '#ee6bff', '#b03af5', '#6124a2'],
];

/** Rear three-quarter-height chase sprite, drawn symmetrically about the rear axle. */
function coupe(c: Ctx, id: number) {
  const [glint, paint, shade, dark] = liveries[id];
  const path = (ink: Ink, d: string) => { c.fillStyle = ink; c.fill(new Path2D(d)); };
  const rubber = gradient(c, 78, 156, '#1c1b33', '#080917');
  const body = gradient(c, 8, 146, glint, paint, shade, dark);
  for (const sign of [-1, 1]) {
    c.save();
    c.translate(160, 0); c.scale(sign, 1); c.translate(-160, 0);
    path(rubber, 'M23 78H66V151Q65 157 59 157H27Q19 157 19 150Z');
    path('#3d3446', 'M21 95L23 148L26 153V110Z');
    path(dark, 'M60 51L30 42Q21 41 22 49Q24 56 35 56H61Z');
    path(paint, 'M23 47Q25 39 40 44L50 50H23Z');
    c.restore();
  }
  path(gradient(c, 3, 78, glint, shade, dark), 'M40 66L77 19Q83 8 109 7Q160 3 211 7Q237 8 243 19L280 66Z');
  path(gradient(c, 14, 61, '#463255', '#232444', '#100f25'), 'M69 57L90 22Q95 14 108 14Q160 11 212 14Q225 14 230 22L251 57Z');
  path('#745573', 'M82 37L92 21Q96 16 107 16L199 14L124 30Z');
  path('#bd799047', 'M120 48L207 15Q226 16 229 25L228 29Z');
  path('#0c1224', 'M72 53Q160 41 248 53L266 64H54Z');
  path('#ff6869', 'M131 46H189L192 49H128Z');
  path(body, 'M15 79Q19 57 48 52L78 49Q160 60 242 49L272 52Q301 57 305 79L302 119L293 140Q160 152 27 140L18 119Z');
  path(glint, 'M16 79L25 62Q42 50 76 50L119 57L50 55L30 63Z');
  path(glint, 'M304 79L295 62Q278 50 244 50L201 57L270 55L290 63Z');
  path('#062031', 'M25 78Q160 89 295 78L282 106L231 109L207 100H113L89 109L38 106Z');
  path('#342438', 'M62 115L112 102H208L258 115L232 128H88Z');
  path('#0d1323', 'M25 123L68 117L101 125H219L252 117L295 123L284 140L220 151H100L36 140Z');
  path('#42354a', 'M86 133H234L216 145H104Z');
  for (let i = 0; i <= 6; i++) fill(c, '#101123', 94 + i * 21, 132, 99 + i * 21, 132, 102 + i * 20, 151, 96 + i * 20, 151);
  for (const sign of [-1, 1]) {
    c.save();
    c.translate(160, 0); c.scale(sign, 1); c.translate(-160, 0);
    path(dark, 'M17 89L37 108L98 112L70 117L28 118Z');
    path('#0e1630', 'M58 76L81 55H91L83 76Z');
    path('#fd174e', 'M29 83L117 88L102 101H47L36 96Z');
    path('#ff8058', 'M33 85L111 89L101 94H43Z');
    path('#fff0c9', 'M34 85L110 89L105 91L40 89Z');
    for (let i = 0; i < 3; i++) {
      fill(c, '#f53556', 52 + i * 12, 88, 57 + i * 12, 88, 61 + i * 12, 101, 55 + i * 12, 101);
    }
    halo(c, '#ff315465', 61, 91, 30);
    path('#05091c', 'M57 53L29 54L33 62L57 60Z');
    ellipse(c, '#72637a', 56, 132, 18, 8.5);
    ellipse(c, '#13101e', 56, 132, 15, 6.5);
    line(c, '#ee605c', 2, 48, 128, 63, 128);
    c.restore();
  }
  path('#141427', 'M26 51Q160 56 294 51L288 60Q160 67 32 60Z');
  path('#665273', 'M26 51Q160 56 294 51L291 53Q160 61 29 53Z');
  path('#ffffff82', 'M139 65H154V80H137ZM161 65H170L171 80H161Z');
  path('#121d2a', 'M126 104H194L188 124H132Z');
  c.fillStyle = '#ffd992';
  c.fillRect(138, 106, 44, 15);
  c.fillStyle = '#291b3a';
  c.font = '900 13px sans-serif';
  c.textAlign = 'center';
  c.fillText('EK ' + String(id + 1).padStart(2, '0'), 160, 118);
}

function artwork(c: Ctx, w: number, h: number) {
  const density = Math.min(2, Math.max(1, c.getTransform().a));
  const canvas = (width: number, height: number) => {
    const sheet = document.createElement('canvas');
    sheet.width = Math.ceil(width); sheet.height = Math.ceil(height);
    return sheet.getContext('2d')!;
  };
  const sky = canvas((w + h * .5) * density, h * density);
  sky.scale(h * density, h * density);
  waterfront(sky, w / h + .5);
  const tree = canvas(420, 420);
  tree.scale(420, 420);
  palm(tree);
  const cars = liveries.map((_, i) => {
    const sprite = canvas(640, 320);
    sprite.scale(2, 2);
    coupe(sprite, i);
    return sprite.canvas;
  });
  return { sky: sky.canvas, tree: tree.canvas, cars, w, h };
}
const cache = new WeakMap<Ctx, ReturnType<typeof artwork>>();

type Section = { x: number; y: number; scale: number; station: number };
function band(c: Ctx, a: Section, b: Section, left: number, right: number, color: Ink) {
  fill(c, color, a.x + left * a.scale, a.y + .35, a.x + right * a.scale, a.y + .35,
    b.x + right * b.scale, b.y - .35, b.x + left * b.scale, b.y - .35);
}

function rail(c: Ctx, a: Section, b: Section, side: number, marker: boolean) {
  const x = a.x + side * 11.95 * a.scale, u = b.x + side * 11.95 * b.scale;
  const y = a.y, v = b.y, s = a.scale, t = b.scale;
  if (s < 5) {
    line(c, '#32223a', s, x, y - .6 * s, u, v - .6 * t);
    return;
  }
  fill(c, '#261e35', x, y, x, y - .51 * s, u, v - .51 * t, u, v);
  fill(c, marker ? '#ffcb76' : '#93536b', x, y - .24 * s, x, y - .46 * s, u, v - .46 * t, u, v - .24 * t);
  line(c, '#281f3a', s * .16, x, y - .44 * s, x, y - 1.08 * s);
  line(c, '#3e344f', (s + t) * .085, x, y - 1.08 * s, u, v - 1.08 * t);
  line(c, '#efa77e', (s + t) * .022, x, y - 1.16 * s, u, v - 1.16 * t);
}

function tower(c: Ctx, point: Section, sections: Section[], index: number) {
  const { x, y, scale: s } = point;
  for (const side of [-1, 1]) {
    for (let i = -10; i <= 10; i++) {
      const ground = sections[index + i];
      if (!ground || i === 0) continue;
      const top = y - s * (25 + Math.abs(i) * .51);
      line(c, '#713852', Math.max(.48, .044 * s), x + side * 9.7 * s, top,
        ground.x + side * 12.5 * ground.scale, ground.y - ground.scale);
    }
  }
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  fill(c, '#713541', -10, -22, -8, -24, 8, -24, 10, -22, 10, -20.7, 7, -22.1, -7, -22.1, -10, -20.7);
  fill(c, '#df7650', -10, -22.3, -8, -23.8, 8, -23.8, 10, -22.3, 8, -22.9, -8, -22.9);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    fill(c, '#823747', 10, 0, 8.7, -31, 10.4, -31, 12, 0);
    fill(c, '#f58756', 10.4, 0, 9.2, -31, 10.4, -31, 12, 0);
    fill(c, '#ffc778', 10, 0, 8.7, -31, 9.1, -31, 10.5, 0);
    fill(c, '#a94441', 10.2, -2, 9.8, -10, 11.46, -10, 11.9, -2);
    halo(c, '#ff4836ba', 9.5, -31.2, 1.4);
    ellipse(c, '#fff0ad', 9.5, -31.2, .2);
    c.restore();
  }
  c.restore();
}

function lamp(c: Ctx, x: number, y: number, s: number, side: number) {
  const top = y - 6.65 * s;
  const bulb = x - side * 1.8 * s;
  line(c, '#362741', .14 * s, x, y, x, top + s);
  line(c, '#362741', .14 * s, x, top + s, bulb, top);
  line(c, '#613750', .28 * s, bulb - .44 * s, top, bulb + .44 * s, top);
  halo(c, '#fff5af87', bulb, top, 1.38 * s);
  ellipse(c, '#fffec1', bulb, top + .08 * s, .41 * s, .1 * s);
}

function finish(c: Ctx, p: Section, atEnd: boolean) {
  c.save();
  c.translate(p.x, p.y - p.scale * 1.1);
  c.scale(p.scale * 1.2, p.scale);
  c.fillStyle = '#212035';
  c.fillRect(-9.95, -8.9, .6, 10); c.fillRect(9.35, -8.9, .6, 10);
  c.fillRect(-10, -9.1, 20, 2.9);
  c.fillStyle = '#ffb86f';
  c.fillRect(-10, -6.4, 20, .2);
  c.fillStyle = '#fffadf';
  c.textAlign = 'center';
  c.font = 'italic 900 1.48px sans-serif';
  c.fillText(atEnd ? 'FINISH' : 'EKO CIRCUIT', 0, -7.15);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) {
      if ((j + i) % 2) c.fillRect(side * (5.9 + i * .58), -8.6 + j * .58, .58 * side, .58);
    }
  }
  c.restore();
}

function racer(c: Ctx, sprite: HTMLCanvasElement, car: Car, p: Section, time: number, opacity: number, contact: boolean) {
  // The sprite includes transparent side margins. Keep its painted body
  // aligned with the 2.12 m collision width when two drivers meet.
  const size = p.scale * (contact ? 2.31 : 2.96);
  const jitter = Math.min(1, car.speed / 65) * Math.sin(time * 72 + car.id);
  c.save();
  c.translate(p.x + car.x * ROAD * p.scale, p.y);
  c.scale(size, size);
  c.globalAlpha = opacity;
  ellipse(c, '#0b071a90', 0, -.045, .56, .086);
  ellipse(c, '#050518c7', 0, -.047, .46, .065);
  if (car.boost > 0 || car.rush) {
    ellipse(c, '#16e7ffa6', 0, -.018, .44, .05);
    for (const side of [-1, 1]) {
      const x = .327 * side;
      const tip = .11 + .051 * Math.sin(time * 36 + side);
      halo(c, '#65faffac', x, 0, .19);
      fill(c, '#31d9ffb3', x - .062, -.065, x + .062, -.065, x + side * .06, tip + .08);
      fill(c, '#d9fffc', x - .044, -.06, x + .044, -.06, x + side * .032, tip);
    }
  }
  if (Math.abs(car.x) > 1 && car.speed > 8) {
    for (let i = 0; i < 13; i++) {
      const age = mod(time * 3.9 + i / 13, 1);
      ellipse(c, '#fdbe7338', Math.sign(car.x) * (.35 + fraction(i) * age * .5), age * .16 - .05, age * .12);
    }
  }
  c.translate(0, jitter * .0025);
  c.rotate(car.steer * .03);
  c.transform(1, 0, -.1 * car.steer, 1, 0, 0);
  c.drawImage(sprite, -.5, -.5, 1, .5);
  c.restore();
}

function onBridge(z: number) {
  return (z >= 36 && z <= 224) || (z >= 956 && z <= 1144) || (z >= 1856 && z <= 2044) || (z >= 2312 && z <= 2500) || (z >= 3544 && z <= 3736) || (z >= 4520 && z <= 4712);
}

export function paint(ctx: Ctx, w: number, h: number, me: Car, rivals: Car[], time: number, length=TRACK, contact=false, showPads=true): void {
  if (w <= 0 || h <= 0) return;
  let art = cache.get(ctx);
  if (!art || art.w !== w || art.h !== h) {
    art = artwork(ctx, w, h);
    cache.set(ctx, art);
  }
  const position = Math.min(me.distance, length);
  const turn = bend(position);
  const nitro = Math.min(1, Math.max(me.boost * 3, me.rush ? .75 : 0));
  const horizon = h * HORIZON;
  const focal = Math.min(h * 1.42, w * 1.04) * (1 - nitro * .07);
  const roadOffset = me.x * ROAD * .85;
  const viewCenter = w / 2 - turn * h * .047;
  const skyShift = h * (.102 * Math.sin(TAU * position / TRACK * 3) - turn * .09);
  ctx.save();
  ctx.drawImage(art.sky, skyShift - .25 * h, 0, w + h * .5, h);
  const first = Math.floor(position / STEP) * STEP - STEP * 2;
  const sections: Section[] = [];
  // Integrate curvature twice, projecting each strip into the camera frame.
  // Road stripes and props follow fixed world stations so speed moves them together.
  let lateral = 0, slope = 0, previous = 0;
  for (let i = 0; i <= 84; i++) {
    const d = first + i * STEP - position;
    if (d > 0) {
      const length = d - previous;
      const deltaSlope = bend(position + (previous + d) / 2) * .0088 * length;
      lateral += (slope + .5 * deltaSlope) * length;
      slope += deltaSlope;
      previous = d;
    }
    // Clip the nearest strip behind the car, before the camera plane.
    const depth = Math.max(3, BEHIND + d);
    const scale = focal / depth;
    sections.push({
      x: viewCenter + (lateral - roadOffset) * scale,
      y: horizon + h * 4.64 / depth, scale,
      station: first + i * STEP,
    });
  }

  const asphalt = gradient(ctx, horizon, h, '#bb757a', '#59445f', '#403753', '#272841', '#1d2035');
  for (let i = sections.length - 2; i >= 0; i--) {
    const b = sections[i + 1];
    // At the vanishing point, combine sub-pixel strips and skip lane detail.
    const distant = sections[i].y - b.y < .62;
    if (distant) i -= Math.min(i, 2);
    const a = sections[i], tile = a.station / STEP;
    if (b.y > h || Math.max(a.x, b.x) + 14 * a.scale < 0 || Math.min(a.x, b.x) - 14 * a.scale > w) continue;
    if (distant) {
      band(ctx, a, b, -12.05, 12.05, '#794e5b');
      band(ctx, a, b, -ROAD, ROAD, asphalt);
      continue;
    }
    if (!onBridge(a.station) || !onBridge(b.station)) {
      band(ctx, a, b, -13.7, 13.7, '#9a6159');
      band(ctx, a, b, -13.34, 13.34, tile % 3 ? '#245153' : '#27575a');
    }
    band(ctx, a, b, -12.05, 12.05, tile % 2 ? '#6d5361' : '#715563');
    band(ctx, a, b, -ROAD, ROAD, asphalt);
    if (tile % 2) band(ctx, a, b, -ROAD, ROAD, '#2b15350b');
    for (const side of [-1, 1]) {
      band(ctx, a, b, side * ROAD, side * (ROAD + .5), tile % 2 ? '#f45043' : '#fff1ca');
      band(ctx, a, b, side * (ROAD-.28), side * (ROAD-.15), '#ffe6bc');
      if (tile % 3 === 0) band(ctx, a, b, side * 4.03, side * 4.17, '#fff1cecc');
      if (i < 26) {
        band(ctx, a, b, side * 4.1, side * 4.29, '#241d382d');
        band(ctx, a, b, side * 4.68, side * 4.80, '#241d382d');
        band(ctx, a, b, side * 7.29, side * 7.46, '#442b4457');
      }
    }
    if (tile % 3 === 0) band(ctx,a,b,-.08,.08,'#ffdf95');
    if (showPads) {
      const stripes = padArt.get(a.station);
      if (stripes) for (const stripe of stripes) {
        ctx.fillStyle = stripe.ink;
        ctx.beginPath();
        for (const [side,t] of stripe.points) {
          ctx.lineTo((a.x + side*a.scale)*(1-t) + (b.x + side*b.scale)*t, a.y + (b.y-a.y)*t);
        }
        ctx.fill();
      }
    }
    if (a.station === length) {
      const mid = { ...a, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, scale: (a.scale + b.scale) / 2 };
      const edge = { ...a, x: (a.x + mid.x) / 2, y: (a.y + mid.y) / 2, scale: (a.scale + mid.scale) / 2 };
      for (let j = -10; j < 10; j++) {
        band(ctx, a, edge, j * .78, (j + 1) * .78, j % 2 ? '#201c32' : '#fff1cf');
        band(ctx, edge, mid, j * .78, (j + 1) * .78, j % 2 ? '#fff1cf' : '#201c32');
      }
    }
  }

  const traffic = rivals.map(car => ({
    car, d: car.distance - me.distance + (car.finish === null ? 0 : Math.max(0,time-car.finish/1000)*car.speed),
  })).filter(({ d, car }) => d >= -3.7 && d < 280 && (car.finish === null || time-car.finish/1000 < 1.5));
  traffic.push({ car: me, d: 0 });
  traffic.sort((a, b) => a.d - b.d || Number(b.car === me) - Number(a.car === me));

  for (let i = sections.length - 2; i >= 0; i--) {
    const p = sections[i], next = sections[i + 1], z = p.station;
    const segment = z / STEP;
    const bendHere = bend(z);
    if ([80,180,1000,1100,1900,2000,2352,2456,3588,3692,4564,4668].includes(z)) tower(ctx, p, sections, i);
    if (z === length || z === 28) finish(ctx, p, z === length);
    for (const side of [-1, 1]) {
      if (!onBridge(z) && segment % 6 === (side === -1 ? 1 : 4)) {
        const x = p.x + side * p.scale * (13.6 + fraction(segment) * .85);
        const size = p.scale * (9.4 + fraction(segment + 121) * 4.6);
        if (x > -size * .5 && x < w + size * .5) {
          ctx.save();
          ctx.translate(x, p.y);
          ctx.scale(-side, 1);
          ellipse(ctx, '#22173499', 0, 0, p.scale * 1.5, p.scale * .22);
          ctx.drawImage(art.tree, -size / 2, -size, size, size);
          ctx.restore();
        }
      }
      const post = p.x + side * p.scale * 12.25;
      if (segment % 8 === 0 && post > -3.2 * p.scale && post < w + 3.2 * p.scale) {
        lamp(ctx, post, p.y, p.scale, side);
      }
      if (side * bendHere < -.31 && segment % 5 === 0) {
        ctx.save();
        ctx.translate(p.x + side * 12.1 * p.scale, p.y - 2.48 * p.scale);
        ctx.scale(-side * p.scale, p.scale);
        ctx.fillStyle = '#231a36';
        ctx.fillRect(-.1, .9, .2, 1.58);
        ctx.fillRect(-1.14, -1.02, 2.28, 2.26);
        fill(ctx, '#ffd25a', -.84, -.8, .03, -.8, .91, .1, .03, .99, -.84, .99, .02, .1);
        ctx.restore();
      }
      rail(ctx, p, next, side, segment % 2 === 0);
    }

    const d = first + i * STEP - position;
    while (traffic.length && traffic[traffic.length - 1].d >= d) {
      const item = traffic.pop()!;
      const f = (item.d - d) / STEP;
      const scale = focal / (BEHIND + item.d);
      const point = {
        x: viewCenter + scale * ((1 - f) * (p.x - viewCenter) / p.scale + f * (next.x - viewCenter) / next.scale),
        y: horizon + h * 4.64 / (BEHIND + item.d), scale, station: 0,
      };
      // Non-contact cars fade as they drop back past the chase camera.
      const opacity = Math.min(1, 1 + item.d / 3.7) * (!contact && item.car.id === 6 ? .73 : 1);
      racer(ctx, art.cars[item.car.id], item.car, point, time, opacity, contact);
    }
  }
  if (me.speed > 49) {
    ctx.globalAlpha = Math.min(1, (me.speed - 49) * .017 + nitro * .55);
    for (let i = 0; i < 40; i++) {
      const phase = mod(position / (20 + i % 5) + fraction(i), 1);
      const x = (i % 2 ? 1 : -1) * w * (.38 + .3 * phase);
      const y = (fraction(i + 63) - .38) * h;
      const stretch = .91 - nitro * .16;
      line(ctx, nitro ? '#98fff974' : '#ffe0a94d', h * .002, viewCenter + x, horizon + y, viewCenter + x * stretch, horizon + y * stretch);
    }
  }
  ctx.restore();
}
