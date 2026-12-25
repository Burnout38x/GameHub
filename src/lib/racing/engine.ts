// The same fixed-step simulation drives local, recorded and challenge runs.
// Only steering, braking and nitro inputs travel in a link. Never trust a time.
export const TRACK = 2400;
export const HZ = 30;
export const MAX_TICKS = HZ * 100;
export const LEFT = 1, RIGHT = 2, BRAKE = 4, NITRO = 8;
export type Version = 1 | 2;
export type Car = {
  id: number; x: number; distance: number; speed: number; steer: number;
  lateral: number; slip: number; braking: boolean;
  boost: number; charge: number; nitroHeld: boolean; finish: number | null;
};
export function car(id = 0): Car {
  return {
    id, x: 0, distance: 0, speed: 0, steer: 0, lateral: 0, slip: 0, braking: false,
    boost: 0, charge: 100, nitroHeld: false, finish: null,
  };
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
// Preserve the precise timing and trajectory of recordings made before the
// handling update. Both players use this model in a version 1 challenge.
function legacyDrive(c: Car, input: number, tick: number) {
  const target = Number(!!(input & RIGHT)) - Number(!!(input & LEFT));
  c.steer += .25 * (target - c.steer);
  const curve = bend(c.distance);
  const pace = c.speed / 65;
  const lateral = c.steer * Math.min(1, .18 + pace * 1.5) * 1.75 - curve * pace ** 2 * 1.37;
  c.lateral = lateral;
  c.braking = !!(input & BRAKE);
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

const CRUISE = 65; // m/s
const BOOST = 82;

/** Fixed 30 Hz, metres forward and half-road widths laterally. */
function simulate(c: Car, tick: number, target: number, braking: boolean, nitro: boolean, cruise = CRUISE) {
  const curve = bend(c.distance);
  const pace = c.speed / CRUISE;
  // Steer into a corner smoothly. Recentre quickly when a thumb is lifted.
  c.steer += (target === 0 ? .39 : .27) * (target - c.steer);
  c.braking = braking;
  const onGravel = Math.abs(c.x) > 1;
  // Cornering load rises with speed squared. Scrubbing sideways on a fast
  // bend costs speed and reduces steering authority until grip recovers.
  const load = Math.abs(curve) * pace * pace;
  const scrub = Math.max(0, Math.abs(c.lateral) - .88) * pace;
  const slip = clamp((load - .74) * 2.55 + .37 * scrub, 0, 1);
  c.slip += (slip > c.slip ? .19 : .12) * (slip - c.slip);
  const grip = (onGravel ? .67 : 1) * (1 - .21 * c.slip);
  const lateral = c.steer * 1.82 * Math.min(1, pace * 2.25) * grip - 1.4 * curve * pace * pace;
  c.lateral += (lateral - c.lateral) * (onGravel ? .19 : .31);
  c.x = clamp(c.x + c.lateral / HZ, -1.32, 1.32);
  if (Math.abs(c.x) === 1.32) c.lateral = 0;

  const gravel = Math.abs(c.x) > 1;
  if (braking || onGravel || gravel) c.boost = 0;
  else if (nitro && !c.nitroHeld && c.charge >= 100 && !c.boost) {
    c.boost = 2;
    c.charge = 0;
  }
  c.nitroHeld = nitro;
  // Recharge from clean driving. Sitting still or grinding the barrier
  // cannot bank a second boost.
  if (!braking && !c.boost && Math.abs(c.x) < .75) {
    const rate = (3 + 17 * Math.abs(curve)) * Math.min(1, pace * 1.45) * (1 - .7 * c.slip);
    c.charge = Math.min(100, c.charge + rate / HZ);
  }

  const depth = clamp((Math.abs(c.x) - 1) / .32, 0, 1);
  const limit = gravel ? 27 - 4 * depth : c.boost ? BOOST : cruise;
  const cruisePower = 13.4 - 7.4 * pace * pace;
  // The tyres can only put the extra torque down when the car has grip.
  const power = c.boost ? cruisePower + (1 + 15 * Math.min(1, pace)) * (1 - c.slip) : cruisePower;
  const drag = 43 * c.slip ** 2 + 3.5 * scrub;
  const acceleration = braking ? -22 : c.speed > limit ? (gravel ? -19 - 18 * depth : -8) : power;
  c.speed = clamp(c.speed + (acceleration - drag) / HZ, 0, Math.max(limit, c.speed));
  // Count whole steps so floating point residue cannot extend nitro a tick.
  c.boost = Math.max(0, Math.round(c.boost * HZ) - 1) / HZ;
  advance(c, tick);
}

export function drive(c: Car, input: number, tick: number, version: Version = 2) {
  if (c.finish !== null) return;
  if (version === 1) return legacyDrive(c, input, tick);
  const target = Number(!!(input & RIGHT)) - Number(!!(input & LEFT));
  simulate(c, tick, target, !!(input & BRAKE), !!(input & NITRO));
}

// Independent non-contact opponents take different entries, apexes and exits.
// Each uses the same traction, nitro and acceleration model as the player.
const drivers = [
  { speed: 61.4, lane: .12, apex: .48, anticipation: 23, boostAt: 56 },
  { speed: 59, lane: -.24, apex: .38, anticipation: 17, boostAt: 210 },
  { speed: 56, lane: .36, apex: .29, anticipation: 14, boostAt: 320 },
  { speed: 51, lane: -.49, apex: .24, anticipation: 10, boostAt: 880 },
  { speed: 46, lane: .54, apex: .19, anticipation: 7, boostAt: 1040 },
];

export function paceCar(c: Car, tick: number) {
  if (c.finish !== null) return;
  const driver = drivers[c.id - 1];
  if (!driver) return; // Humans and their ghosts are always input-driven.
  const curve = bend(c.distance + driver.anticipation);
  const next = bend(c.distance + 96);
  const line = driver.lane + driver.apex * (curve - .61 * next);
  const steer = clamp(.82 * curve + 1.45 * (line - c.x) - .27 * c.lateral, -1, 1);
  const nitro = c.distance > driver.boostAt && c.charge === 100 && Math.abs(curve) < .26 && Math.abs(next) < .51;
  const cruise = driver.speed - Math.abs(next) * (.5 + c.id);
  simulate(c, tick, steer, false, nitro, cruise);
}
export function timeLabel(ms: number) {
  return Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(3).padStart(6, '0');
}

export type Run = { inputs: number[]; ms: number; version: Version };
export function encodeRun(inputs: number[], version: Version = 2) {
  let bytes = '';
  for (let i = 0; i < inputs.length;) {
    let count = 1;
    while (count < 16 && inputs[i + count] === inputs[i]) count++;
    bytes += String.fromCharCode((count - 1) * 16 + inputs[i]);
    i += count;
  }
  return '#eko' + version + '-' + btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
export function decodeRun(hash: string): Run | null {
  if (hash.length > 4006 || !/^#eko[12]-[a-zA-Z0-9_-]+$/.test(hash)) return null;
  const version = hash[4] === '1' ? 1 : 2;
  const inputs: number[] = [];
  const ghost = car(6);
  try {
    for (const ch of atob(hash.slice(6).replaceAll('-', '+').replaceAll('_', '/'))) {
      const value = ch.charCodeAt(0);
      for (let n = 0; n <= (value >> 4); n++) {
        if (inputs.length >= MAX_TICKS || ghost.finish !== null) return null;
        drive(ghost, value & 15, inputs.length, version);
        inputs.push(value & 15);
      }
    }
  } catch { return null; }
  return ghost.finish ? { inputs, ms: ghost.finish, version } : null;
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
