// The same fixed-step simulation drives local, recorded and challenge runs.
// Only steering, braking and nitro inputs travel in a link. Never trust a time.
export const TRACK = 2400;
export const HZ = 30;
export const MAX_TICKS = HZ * 100;
export const LEFT = 1, RIGHT = 2, BRAKE = 4, NITRO = 8;
export type Car = {
  id: number; x: number; distance: number; speed: number; steer: number;
  boost: number; charge: number; nitroHeld: boolean; finish: number | null;
};
export function car(id = 0): Car {
  return { id, x: 0, distance: 0, speed: 0, steer: 0, boost: 0, charge: 100, nitroHeld: false, finish: null };
}
const sectors = [
  [150, 460, .83], [530, 775, -.95], [800, 970, .55], [1100, 1425, -.88],
  [1460, 1690, 1], [1740, 1890, -.6], [2010, 2250, .8],
];
export function bend(distance: number) {
  const z = ((distance % TRACK) + TRACK) % TRACK;
  for (const [start, end, strength] of sectors) {
    if (z > start && z < end) return strength * Math.sin(Math.PI * (z - start) / (end - start));
  }
  return 0;
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
function advance(c: Car, tick: number) {
  c.distance += c.speed / HZ;
  if (c.distance >= TRACK) {
    c.finish = Math.round(1000 * (tick + 1 - (c.distance - TRACK) * HZ / c.speed) / HZ);
    c.distance = TRACK;
  }
}
export function drive(c: Car, input: number, tick: number) {
  if (c.finish !== null) return;
  const target = Number(!!(input & RIGHT)) - Number(!!(input & LEFT));
  c.steer += .25 * (target - c.steer);
  const curve = bend(c.distance);
  const pace = c.speed / 65;
  const lateral = c.steer * Math.min(1, .18 + pace * 1.5) * 1.75 - curve * pace ** 2 * 1.37;
  c.x = clamp(c.x + lateral / HZ, -1.32, 1.32);
  const dirt = Math.abs(c.x) > 1;
  const braking = !!(input & BRAKE);
  const pressed = !!(input & NITRO) && !c.nitroHeld;
  c.nitroHeld = !!(input & NITRO);
  if (!dirt && !braking && pressed && c.charge >= 100 && c.boost <= 0) {
    c.boost = 2;
    c.charge = 0;
  }
  if (braking || dirt) c.boost = 0;
  if (!dirt && !braking && !c.boost && Math.abs(c.x) < .75) {
    c.charge = Math.min(100, c.charge + (3 + 15 * Math.abs(curve)) / HZ);
  }
  // The shoulder has gravel drag. Braking helps keep faster turns within grip.
  const limit = dirt ? 26 : c.boost > 0 ? 82 : 65;
  const acceleration = braking ? -33 : c.speed > limit ? (dirt ? -31 : -9) : c.boost ? 26 : 15 - 8 * pace;
  c.speed = clamp(c.speed + acceleration / HZ, 0, Math.max(limit, c.speed));
  c.boost = Math.max(0, c.boost - 1 / HZ);
  advance(c, tick);
}
// Pacers run an independent, predictable line, with no catch-up teleporting.
// A friend's recorded car and the pacers are non-contact ghosts.
export function paceCar(c: Car, tick: number) {
  if (c.finish !== null) return;
  const curve = bend(c.distance + 20);
  const target = 67 - c.id * 3 - (2 + c.id) * Math.abs(curve);
  c.x = (c.id % 2 ? 1 : -1) * (.28 + .082 * c.id) + .145 * Math.sin(c.distance / 51 + c.id);
  c.speed = clamp(target, c.speed - 12 / HZ, c.speed + (14 - c.id * 1.1) / HZ);
  c.steer = curve;
  advance(c, tick);
}
export function timeLabel(ms: number) {
  return Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(3).padStart(6, '0');
}

export type Run = { inputs: number[]; ms: number };
export function encodeRun(inputs: number[]) {
  let bytes = '';
  for (let i = 0; i < inputs.length;) {
    let count = 1;
    while (count < 16 && inputs[i + count] === inputs[i]) count++;
    bytes += String.fromCharCode((count - 1) * 16 + inputs[i]);
    i += count;
  }
  return '#eko1-' + btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
export function decodeRun(hash: string): Run | null {
  if (hash.length > 4006 || !/^#eko1-[a-zA-Z0-9_-]+$/.test(hash)) return null;
  const inputs: number[] = [];
  const ghost = car(6);
  try {
    for (const ch of atob(hash.slice(6).replaceAll('-', '+').replaceAll('_', '/'))) {
      const value = ch.charCodeAt(0);
      for (let n = 0; n <= (value >> 4); n++) {
        if (inputs.length >= MAX_TICKS || ghost.finish !== null) return null;
        drive(ghost, value & 15, inputs.length);
        inputs.push(value & 15);
      }
    }
  } catch { return null; }
  return ghost.finish ? { inputs, ms: ghost.finish } : null;
}

export function startingGrid(challenge: boolean) {
  if (challenge) return [car(6)];
  return Array.from({ length: 5 }, (_, i) => {
    const c = car(i + 1);
    c.distance = 7 + Math.floor((4 - i) / 2) * 5;
    c.x = (c.id % 2 ? 1 : -1) * (.28 + .082 * c.id);
    return c;
  });
}

export function position(me: Car, rivals: Car[]) {
  return 1 + rivals.filter(c => me.finish !== null && c.finish !== null
    ? c.finish < me.finish : c.distance > me.distance).length;
}
