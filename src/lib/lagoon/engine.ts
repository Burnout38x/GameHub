import { AMMO, MAX_ANGLE, MIN_ANGLE, PLATEAU_Y, WORLD_WIDTH } from '../fortress/content';
import { launchVelocity, simulateShot, type Replay } from '../fortress/physics';
import type { BlockState, WorldState } from '../fortress/world';

export type Course = 'jetty' | 'arches' | 'spire';
export type Ball = 'stone' | 'iron' | 'bomb';
export type Throw = { angle: number; power: number; ammo: Ball };
export interface LagoonMatch {
  course: Course;
  breeze: boolean;
  worlds: [WorldState, WorldState];
  scores: [number, number];
  used: [Ball[], Ball[]];
  /** Number of completed throws across both players. */
  turn: number;
  seat: 0 | 1;
  ended: boolean;
  winner: 0 | 1 | null;
}

// Horizontal acceleration in m/s². The two seats share each forecast, including
// when a clear rebuilds just one player's pier. Keep v2 forecasts stable for links.
const forecasts: Record<Course, readonly number[]> = {
  jetty: [0.6, -1.2, 0.9],
  arches: [-0.8, 1.3, -1.0],
  spire: [1.0, -1.5, 1.2],
};

export function lagoonWind(match: Pick<LagoonMatch, 'course' | 'turn' | 'breeze'>): number {
  return match.breeze ? forecasts[match.course][Math.floor(match.turn / 2)] ?? 0 : 0;
}

const POWER_SCALE = 0.55;
export const PIG_BONUS = 100;
export function isCourse(value: unknown): value is Course {
  return value === 'jetty' || value === 'arches' || value === 'spire';
}

export function isThrow(value: unknown): value is Throw {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { angle, power, ammo } = value as Partial<Throw>;
  return typeof angle === 'number' && angle >= MIN_ANGLE && angle <= MAX_ANGLE
    && typeof power === 'number' && power >= 0 && power <= 1
    && (ammo === 'stone' || ammo === 'iron' || ammo === 'bomb');
}

export function lagoonVelocity(input: Throw) {
  return launchVelocity(0, input.angle, POWER_SCALE * input.power, AMMO[input.ammo].speedScale);
}

type Material = 'wood' | 'stone' | 'glass';
const strength = { wood: 18, stone: 32, glass: 8 };
const RADIUS = 1.05;
const PIG_HP = 8;
// Planck keeps a small skin around polygon fixtures at rest.
const GAP = 0.015;

function buildCourse(course: Course): WorldState {
  const world: WorldState = { terrain: [], bodies: [], nextId: 1 };
  for (let x = 0; x <= WORLD_WIDTH; x++) world.terrain.push(x, PLATEAU_Y);

  function block(piece: BlockState['piece'], material: Material, x: number, bottom: number, w: number, h: number) {
    const hp = Math.max(12, Math.round(strength[material] * w * h));
    world.bodies.push({
      id: world.nextId++, side: 1, kind: 'block', piece, material, shape: 'box',
      w, h, x, y: bottom + h / 2, a: 0, burn: 0, hp, maxHp: hp,
    });
  }

  function deck(x: number, bottom: number, width: number, material: Material = 'wood') {
    block('beam', material, x, bottom, width, 0.6);
    return bottom + 0.6 + GAP;
  }

  function pier(x: number, bottom: number, width: number, height: number, material: Material) {
    const offset = width / 2 - 0.65;
    for (const dx of [-offset, offset]) block('column', material, x + dx, bottom, material === 'glass' ? 0.5 : 0.7, height);
    return deck(x, bottom + height + GAP, width);
  }

  // The shared physics engine treats a pig as a fixed-rotation round target.
  function pig(x: number, bottom: number) {
    world.bodies.push({
      id: world.nextId++, side: 1, kind: 'royal', role: 'knight', r: RADIUS,
      x, y: bottom + RADIUS, a: 0, hp: PIG_HP, maxHp: PIG_HP,
    });
  }

  const floor = PLATEAU_Y + GAP;
  if (course === 'jetty') {
    // Three independent piers step up from the water.
    for (const [i, x] of [71, 76, 81].entries()) {
      let y = pier(x, floor, 4.6, 3.4, i === 0 ? 'wood' : 'stone');
      if (i >= 1) y = pier(x, y, 4.2, 2.8, i === 1 ? 'glass' : 'wood');
      if (i === 2) y = pier(x, y, 3.8, 2.8, 'wood');
      pig(x, y);
    }
  } else if (course === 'arches') {
    // A continuous bridge. Losing a shared support can tip several decks.
    for (const x of [68.5, 73.5, 78.5, 83.5]) block('column', 'stone', x, floor, 1.1, 3.5);
    for (const x of [71, 76, 81]) {
      const y = deck(x, floor + 3.5 + GAP, 4.94);
      pig(x, x === 76 ? y : pier(x, y, 4.35, 3.2, 'glass'));
    }
  } else {
    // Low landing stages flank a tapering three-storey signal tower.
    for (const x of [71, 81]) pig(x, pier(x, floor, 4.1, 3.2, 'glass'));
    const base = pier(76, floor, 5.5, 3.6, 'stone');
    const middle = pier(76, base, 4.5, 3.3, 'wood');
    pig(76, pier(76, middle, 3.5, 3, 'glass'));
  }
  return world;
}

export function createLagoon(course: Course, breeze = false): LagoonMatch {
  if (!isCourse(course)) throw new Error('Choose a lagoon course.');
  if (typeof breeze !== 'boolean') throw new Error('Choose a valid breeze setting.');
  const world = buildCourse(course);
  return { course, breeze, worlds: [world, structuredClone(world)], scores: [0, 0], used: [[], []], turn: 0, seat: 0, ended: false, winner: null };
}

export function throwBall(match: LagoonMatch, input: Throw): { match: LagoonMatch; replay: Replay; points: number } {
  if (match.ended) throw new Error('This match is over.');
  if (!isThrow(input)) throw new Error('Choose a valid bird, angle and power.');
  const seat = match.seat;
  if (match.used[seat].includes(input.ammo)) throw new Error('You already used that bird.');
  const shot = simulateShot(match.worlds[seat], { side: 0, angle: input.angle, power: POWER_SCALE * input.power, ammo: input.ammo }, lagoonWind(match));
  const replay = shot.replay!;
  // A pig that slides into the water or out of the lane is out, even
  // if it survived the impact. Record that ruling in the last replay frame.
  let knockouts = shot.knockouts.length;
  shot.world.bodies = shot.world.bodies.filter(body => {
    if (body.kind !== 'royal') return true;
    if (body.hp > 0 && body.y > PLATEAU_Y + body.r + GAP && body.x >= 22 + body.r && body.x <= 91 - body.r) return true;
    replay.events.push({ f: replay.frames.length - 1, t: 'ko', id: body.id, x: body.x, y: body.y });
    knockouts++;
    return false;
  });
  const points = shot.damage[1] + PIG_BONUS * knockouts;
  const next: LagoonMatch = {
    ...match, turn: match.turn + 1, seat: seat === 0 ? 1 : 0,
    worlds: [...match.worlds], scores: [...match.scores], used: [...match.used],
  };
  next.worlds[seat] = shot.world;
  next.scores[seat] += points;
  next.used[seat] = [...match.used[seat], input.ammo];
  if (next.turn === 6) {
    next.ended = true;
    next.winner = next.scores[0] === next.scores[1] ? null : next.scores[0] > next.scores[1] ? 0 : 1;
  } else if (!next.worlds[next.seat].bodies.some(body => body.kind === 'royal')) {
    // Rebuild only as that player steps up again, keeping the last replay intact.
    next.worlds[next.seat] = buildCourse(match.course);
  }
  return { match: next, replay, points };
}
