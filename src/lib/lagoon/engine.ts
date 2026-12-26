import { AMMO, GRAVITY, MAX_ANGLE, MAX_SHOT_SECONDS, MIN_ANGLE, PLATEAU_Y, STEP, WORLD_WIDTH } from '../fortress/content';
import { launchVelocity, REPLAY_FPS, simulateShot, type Replay } from '../fortress/physics';
import { launcherPosition, type BlockState, type WorldState } from '../fortress/world';
import { buildFort, forts } from './forts';
import { SCENES, progressive, validSeries, type Variant } from './series';

export type Course = 'jetty' | 'arches' | 'spire';
export type Ball = 'stone' | 'iron' | 'bomb';
export type Throw = { angle: number; power: number; ammo: Ball; abilityFrame?: number };
export interface LagoonReplay extends Replay {
  /** Inclusive final frame for input before first contact. -1 once activated. */
  abilityUntil: number;
  /** Displayed frame when the player tapped. Motion changes on the next frame. */
  abilityFrame?: number;
}
export const BIRD_ABILITIES = {
  stone: { name: 'Reef dive', hint: 'Dive down just before a target' },
  iron: { name: 'Gust', hint: 'Lift over a low pier' },
  bomb: { name: 'Sun flare', hint: 'Burst near a cluster of pigs' },
} as const;
export interface LagoonMatch {
  course: Course;
  breeze: boolean;
  worlds: [WorldState, WorldState];
  scores: [number, number];
  /** Series scene indices, one per pair of shots. Omitted for a classic duel. */
  series?: number[];
  fortified?: boolean;
  solo?: boolean;
  pointsByTurn: number[];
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

export function lagoonWind(match: Pick<LagoonMatch, 'course' | 'turn' | 'breeze' | 'series'>): number {
  const pair = Math.floor(match.turn / 2);
  if (!match.breeze || pair >= (match.series?.length ?? 3)) return 0;
  return forecasts[match.course][pair % 3];
}

const POWER_SCALE = 0.55;
export const PIG_BONUS = 100;
export function isCourse(value: unknown): value is Course {
  return value === 'jetty' || value === 'arches' || value === 'spire';
}

export function isThrow(value: unknown): value is Throw {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { angle, power, ammo, abilityFrame } = value as Partial<Throw>;
  return typeof angle === 'number' && angle >= MIN_ANGLE && angle <= MAX_ANGLE
    && typeof power === 'number' && power >= 0 && power <= 1
    && (abilityFrame === undefined || (Number.isInteger(abilityFrame)
      && abilityFrame >= 0 && abilityFrame < MAX_SHOT_SECONDS * REPLAY_FPS - 1))
    && (ammo === 'stone' || ammo === 'iron' || ammo === 'bomb');
}

export function lagoonVelocity(input: Throw) {
  return launchVelocity(0, input.angle, POWER_SCALE * input.power, AMMO[input.ammo].speedScale);
}

type Vector = { x: number; y: number };

// The dive trades reach for a downward strike. A gust lifts a low throw at
// the cost of some forward speed. Airbursts cover more area than an impact,
// but deliver less force and forgo all direct collision damage.
function ability(ammo: Ball, velocity: Vector) {
  switch (ammo) {
    case 'stone': return { x: velocity.x * 0.62, y: Math.min(-13, velocity.y - 6) };
    case 'iron': return { x: velocity.x * 0.93, y: velocity.y + 7 };
    // Piers are 5 m apart. A well-timed flare can reach the next support.
    case 'bomb': return { blast: { radius: 6.3, damage: 55, force: 44 } };
  }
}

/** Free-flight preview in metres. Planck applies gravity and wind before
 * movement on each fixed step, hence t(t + STEP) instead of t². */
export function lagoonPosition(input: Throw, wind: number, seconds: number): Vector {
  const origin = launcherPosition(0);
  const velocity = lagoonVelocity(input);
  const advance = (from: Vector, v: Vector, t: number) => ({
    x: from.x + v.x * t + wind * t * (t + STEP) / 2,
    y: from.y + v.y * t - GRAVITY * t * (t + STEP) / 2,
  });
  const at = input.abilityFrame === undefined ? Infinity : (input.abilityFrame + 1) / REPLAY_FPS;
  if (seconds <= at) return advance(origin, velocity, seconds);
  const position = advance(origin, velocity, at);
  const change = ability(input.ammo, { x: velocity.x + wind * at, y: velocity.y - GRAVITY * at });
  return change.blast ? position : advance(position, change, seconds - at);
}

type Material = 'wood' | 'stone' | 'glass';
const strength = { wood: 18, stone: 32, glass: 8 };
const RADIUS = 1.05;
const PIG_HP = 8;
// Planck keeps a small skin around polygon fixtures at rest.
const GAP = 0.015;

export function buildCourse(course: Course, variant: Variant = 0): WorldState {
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
  function tower(x: number, ...levels: [Material, number, number][]) {
    let y = floor;
    for (const [material, width, height] of levels) y = pier(x, y, width, height, material);
    pig(x, y);
  }

  if (variant !== 0 && variant !== 1 && variant !== 2) {
    buildFort(forts[variant][course],floor,GAP,block,pig);
  } else if (course === 'jetty' && variant === 1) {
    // Harbour Steps. Approach the tallest stack first or lob over it.
    tower(71, ['stone', 4.8, 3.2], ['wood', 4.3, 2.8], ['glass', 3.8, 2.6]);
    tower(76, ['wood', 4.5, 3.1], ['glass', 4, 2.7]);
    tower(81.5, ['wood', 4.5, 3]);
  } else if (course === 'jetty' && variant === 2) {
    // Driftwood Bay. Two high landings frame a low stone breakwater.
    tower(70.7, ['wood', 4.6, 3.7], ['wood', 4.2, 2.9]);
    tower(76, ['stone', 4, 1.9]);
    tower(81.3, ['wood', 4.7, 3.5], ['glass', 4, 3.1]);
  } else if (course === 'arches' && variant === 1) {
    // Sunset Bridge. A broad central lookout rests on the shared span.
    for (const x of [68.6, 73.5, 76, 78.5, 83.4]) block('column', 'stone', x, floor, 1, 3);
    const base = deck(72.1, floor + 3 + GAP, 7.74);
    deck(79.9, floor + 3 + GAP, 7.74);
    pig(70.8, base);
    pig(81.2, base);
    const lookout = pier(76, base, 5.5, 3.1, 'wood');
    pig(76, pier(76, lookout, 4.1, 2.8, 'glass'));
  } else if (course === 'arches' && variant === 2) {
    // Golden Gate. Two pigs shelter between the storeys of a double bridge.
    for (const x of [68.6, 73.5, 78.5, 83.4]) block('column', 'stone', x, floor, 1, 2.4);
    const lower = floor + 2.4 + GAP;
    for (const x of [71, 81]) pig(x, deck(x, lower, 4.94));
    const upper = deck(76, lower, 4.94);
    // Timber at the centre carries the roof after one glass end is broken.
    for (const x of [68.7, 73.5, 78.5, 83.3]) {
      const inner = Math.abs(x - 76) < 3;
      block('column', inner ? 'wood' : 'glass', x, upper, inner ? .7 : .5, 3.6);
    }
    pig(76, deck(76, upper + 3.6 + GAP, 15.5));
  } else if (course === 'spire' && variant === 1) {
    // Beacon Hill. A tapering stone tower guards two lower landing stages.
    tower(71.1, ['stone', 5.7, 3.7], ['wood', 4.4, 3.1], ['glass', 3.4, 2.6]);
    tower(76.6, ['wood', 4.1, 2.3]);
    tower(81.5, ['glass', 3.9, 4]);
  } else if (course === 'spire' && variant === 2) {
    // Moonrise. The central crown sits between two offset wings.
    tower(70.4, ['glass', 3.8, 3.7]);
    tower(76, ['stone', 6.1, 3.4], ['wood', 5.2, 3], ['glass', 3.7, 2.8]);
    tower(81.6, ['stone', 4.1, 3], ['wood', 3.8, 2.6]);
  } else if (course === 'jetty') {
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

// Single-course games keep damage between turns. Preserve the layouts
// in earlier links while giving the second and third courses real forts.
export function singleVariant(course: Course): Variant {
  return course === 'jetty' ? 0 : course === 'arches' ? 4 : 7;
}

export function createLagoon(course: Course, breeze = false, series?: number[], fortified = false): LagoonMatch {
  if (!isCourse(course)) throw new Error('Choose a lagoon course.');
  if (typeof breeze !== 'boolean') throw new Error('Choose a valid breeze setting.');
  if (series !== undefined && (!validSeries(series) || SCENES[series[0]].course !== course)) {
    throw new Error('Choose a valid series starting on this course.');
  }
  const world = buildCourse(course, series ? SCENES[series[0]].variant : fortified ? singleVariant(course) : 0);
  return {
    course, breeze, ...(series && { series: [...series] }), ...(!series && fortified && { fortified }),
    worlds: [world, structuredClone(world)], scores: [0, 0], pointsByTurn: [], used: [[], []],
    turn: 0, seat: 0, ended: false, winner: null,
  };
}

export function throwBall(match: LagoonMatch, input: Throw): {
  match: LagoonMatch; replay: LagoonReplay; points: number; landed: WorldState;
} {
  if (match.ended) throw new Error('This match is over.');
  if (!isThrow(input)) throw new Error('Choose a valid bird, angle and power.');
  const seat = match.seat;
  if (match.used[seat].includes(input.ammo)) throw new Error('You already used that bird.');
  let abilityUntil = -1;
  let fired = false;
  const fort = match.series ? SCENES[match.series[Math.floor(match.turn/2)]].variant >= 3 : match.fortified;
  const modern = !!match.fortified || (!!match.series && progressive(match.series));
  const shot = simulateShot(match.worlds[seat], {
    side: 0, angle: input.angle, power: POWER_SCALE * input.power, ammo: input.ammo,
  }, lagoonWind(match), {
    minImpactSpeed: fort ? 1.1 : 0,
    landingDrag: modern ? .95 : 0,
    consistentRotation: modern,
    onFlightFrame(frame, velocity) {
      abilityUntil = frame;
      if (frame !== input.abilityFrame) return;
      fired = true;
      return ability(input.ammo, velocity);
    },
  });
  const replay: LagoonReplay = {
    ...shot.replay!,
    ...(fired ? { abilityUntil: -1, abilityFrame: input.abilityFrame } : { abilityUntil }),
  };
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
    ...match, turn: match.turn + (match.solo ? 2 : 1), seat: !match.solo && seat === 0 ? 1 : 0,
    worlds: [...match.worlds], scores: [...match.scores], used: [...match.used],
    pointsByTurn: [...match.pointsByTurn, points],
  };
  next.worlds[seat] = shot.world;
  next.scores[seat] += points;
  next.used[seat] = [...match.used[seat], input.ammo];
  if (next.turn === (next.series?.length ?? 3) * 2) {
    next.ended = true;
    next.winner = match.solo ? null : next.scores[0] === next.scores[1] ? null : next.scores[0] > next.scores[1] ? 0 : 1;
  } else if (next.series) {
    if (next.seat === 0) {
      const scene = SCENES[next.series[next.turn / 2]];
      const world = buildCourse(scene.course, scene.variant);
      next.course = scene.course;
      next.worlds = [world, structuredClone(world)];
      if (next.turn === 6) next.used = [[], []];
    }
  } else if (!next.worlds[next.seat].bodies.some(body => body.kind === 'royal')) {
    // Rebuild only as that player steps up again, keeping the last replay intact.
    next.worlds[next.seat] = buildCourse(match.course, match.fortified ? singleVariant(match.course) : 0);
  }
  return { match: next, replay, points, landed: shot.world };
}
