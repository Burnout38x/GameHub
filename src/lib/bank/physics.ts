import { schedule, type Aim, type BankShot, type BankView, type Slot } from './types';
import { isRecord, seeded } from '../live/types';

export type Point = { x: number; y: number };
type Buoy = Point & { r: number };
export type Table = {
  name: string;
  start: Point;
  target: Point;
  radius: number;
  buoys: Buoy[];
};
export const WIDTH = 420,
  HEIGHT = 510,
  WALL = 24,
  PUCK = 12;
export const ANGLE = 75,
  LOW = 10;
export const FPS = 60;

// Hand-set routes through the buoys. A shorter match still visits the
// narrows and the final breakwater. Reverse the table for alternating seats
// so each player gets exactly the same distances and possible scores.
const courses: { name: string; start: number; x: number; y: number; buoys: number[][] }[] = [
  { name: 'Open water', start: 210, x: 210, y: 122, buoys: [] },
  { name: 'The inlet', start: 155, x: 274, y: 121, buoys: [[155, 229, 29]] },
  {
    name: 'Twin piers',
    start: 226,
    x: 170,
    y: 111,
    buoys: [
      [137, 256, 28],
      [284, 227, 34],
    ],
  },
  {
    name: 'The narrows',
    start: 210,
    x: 210,
    y: 113,
    buoys: [
      [210, 251, 37],
      [88, 332, 19],
    ],
  },
  {
    name: 'Beacon bend',
    start: 136,
    x: 294,
    y: 118,
    buoys: [
      [172, 275, 33],
      [302, 233, 25],
      [82, 152, 21],
    ],
  },
  {
    name: 'Tidal run',
    start: 279,
    x: 128,
    y: 139,
    buoys: [
      [155, 264, 30],
      [265, 229, 28],
      [341, 133, 23],
      [101, 357, 18],
    ],
  },
  {
    name: 'Breakwater',
    start: 210,
    x: 212,
    y: 104,
    buoys: [
      [210, 217, 30],
      [111, 309, 25],
      [309, 309, 25],
      [81, 145, 20],
      [332, 139, 18],
    ],
  },
];

type Layout = Pick<BankView, 'seed' | 'rounds'>;

export function tableFor(game: Layout | BankView, turn: number): Table {
  // The original two-player format also allowed just {seed, rounds}.
  const slot = 'players' in game ? schedule(game)[turn] : { table: Math.floor(turn / 2), seat: turn % 2 };
  return tableAt(game, slot);
}

export function tableAt(game: Layout, { table, seat }: Slot): Table {
  const index = Math.round((table * (courses.length - 1)) / (game.rounds / 2 - 1));
  const course = courses[index];
  const random = seeded(game.seed + index * 677);
  const reverse = random() < 0.5 !== (seat % 2 === 1);
  const across = (x: number) => (reverse ? WIDTH - x : x);
  const shift = index === 0 ? 0 : Math.floor(random() * 35) - 17;
  return {
    name: course.name,
    radius: 68 - index * 4,
    start: { x: across(course.start), y: 413 },
    target: { x: across(course.x + shift), y: course.y },
    buoys: course.buoys.map(([x, y, r]) => ({ x: across(x), y, r })),
  };
}

/** Used by both the authoritative live engine and offline practice. */
export function takeShot(view: BankView, aim: Aim): BankView {
  const slots = schedule(view);
  const turn = view.shots.length;
  if (view.ended || !slots[turn]) throw new Error('No shots left.');
  const { shot } = shoot(tableAt(view, slots[turn]), aim, false);
  return {
    ...view, version: view.version + 1, shots: [...view.shots, shot], ended: turn + 1 === slots.length,
  };
}

export function isAim(value: unknown): value is Aim {
  return (
    isRecord(value) &&
    typeof value.angle === 'number' &&
    Number.isInteger(value.angle) &&
    Math.abs(value.angle) <= ANGLE &&
    typeof value.power === 'number' &&
    Number.isInteger(value.power) &&
    value.power >= LOW &&
    value.power <= 100
  );
}

export const INNER = 0.32,
  MIDDLE = 0.65;
export type Frame = Point & { spin: number; banks: number; impact: boolean };
export type Flight = { frames: Frame[]; shot: BankShot };
const drag = 380,
  speed = 960,
  dt = 1 / (2 * FPS);
const left = WALL + PUCK,
  right = WIDTH - left,
  top = left,
  bottom = HEIGHT - top;

// Dry friction removes a constant amount of speed per second. Integrating
// the average speed leaves short shots controllable. A half-frame moves at
// most 8 units, less than even the smallest bumper radius.
export function shoot(table: Table, aim: Aim, record = true): Flight {
  if (!isAim(aim)) throw new Error('Choose an angle and power.');
  const angle = (aim.angle * Math.PI) / 180;
  let vx = (Math.sin(angle) * speed * aim.power) / 100;
  let vy = (-Math.cos(angle) * speed * aim.power) / 100;
  let { x, y } = table.start;
  let spin = 0,
    impact = false;
  const hit = new Set<number>();
  const banks = () => Math.min(3, hit.size);
  const frames: Frame[] = [];
  if (record) frames.push({ x, y, spin, banks: 0, impact });
  function wall(n: number) {
    hit.add(n);
    impact = true;
    vx *= 0.94;
    vy *= 0.94;
  }
  for (let i = 0; i < 4 * FPS * 2; i++) {
    const pace = Math.hypot(vx, vy);
    if (pace < 0.0001) break;
    const time = Math.min(dt, pace / drag);
    const next = Math.max(0, 1 - (drag * time) / pace);
    const travel = (time * (1 + next)) / 2;
    x += vx * travel;
    y += vy * travel;
    spin += pace * travel * 0.93;
    vx *= next;
    vy *= next;
    if (x < left) {
      x = 2 * left - x;
      vx = -vx;
      wall(0);
    }
    if (x > right) {
      x = 2 * right - x;
      vx = -vx;
      wall(1);
    }
    if (y < top) {
      y = 2 * top - y;
      vy = -vy;
      wall(2);
    }
    if (y > bottom) {
      y = 2 * bottom - y;
      vy = -vy;
      wall(3);
    }
    for (const buoy of table.buoys) {
      const dx = x - buoy.x,
        dy = y - buoy.y;
      const radius = PUCK + buoy.r;
      if (dx * dx + dy * dy >= radius * radius) continue;
      const length = Math.hypot(dx, dy) || 1;
      const nx = dx / length,
        ny = dy / length;
      x = buoy.x + nx * radius;
      y = buoy.y + ny * radius;
      const toward = nx * vx + ny * vy;
      if (toward < 0) {
        vx -= 1.88 * toward * nx;
        vy -= 1.88 * toward * ny;
        impact = true;
      }
    }
    if (record && (i % 2 === 1 || Math.hypot(vx, vy) < 0.0001)) {
      frames.push({ x, y, spin, banks: banks(), impact });
      impact = false;
    }
  }
  const distance = Math.round(Math.hypot(x - table.target.x, y - table.target.y) * 1000) / 1000;
  const ring =
    distance <= table.radius * INNER ? 5 : distance <= table.radius * MIDDLE ? 3 : distance <= table.radius ? 1 : 0;
  const points = ring ? ring + banks() * 2 : 0;
  return { frames, shot: { angle: aim.angle, power: aim.power, banks: banks(), ring, points } };
}
