import { createLagoon, isCourse, isThrow, throwBall, type Ball, type Course, type LagoonMatch, type LagoonReplay, type Throw } from './engine';
import { SCENES, progressive, validSeries } from './series';
import type { WorldState } from '../fortress/world';

export interface Challenge { course: Course; series?: number[]; fortified?: boolean; breeze?: boolean; throws: Throw[] }

// v1 carries a course and up to six moves in calm weather. v2-b uses the
// course's fixed sea breeze. v3 adds an optional three-digit activation frame
// per shot. v4 encodes the ordered scene indices instead of a single course.
// v5 uses one base-36 digit per scene or a single fortified course letter.
// No format trusts a submitted score, wind value or winner.
const courses: Course[] = ['jetty', 'arches', 'spire'];
const balls: Ball[] = ['stone', 'iron', 'bomb'];
const maxLength = '#v4-b-036147'.length + 12 * '-s35045.000'.length;

function valid({ course, throws, breeze, series, fortified }: Challenge) {
  if (fortified !== undefined && (fortified !== true || series !== undefined || course === 'jetty')) return false;
  if (series !== undefined && (!validSeries(series) || SCENES[series[0]].course !== course)) return false;
  const limit = series ? series.length * 2 : 6;
  if (breeze !== undefined && typeof breeze !== 'boolean') return false;
  if (!isCourse(course) || !Array.isArray(throws) || throws.length > limit) return false;
  const used = [new Set<Ball>(), new Set<Ball>()];
  for (const [i, move] of throws.entries()) {
    if (!isThrow(move) || !Number.isInteger(move.angle) || Math.round(move.power * 100) / 100 !== move.power) return false;
    if (i === 6) used.forEach(bag => bag.clear());
    const bag = used[i % 2];
    if (bag.has(move.ammo)) return false;
    bag.add(move.ammo);
  }
  return true;
}

export function encodeChallenge(challenge: Challenge): string {
  if (!valid(challenge)) throw new Error('Invalid Lagoon Launch challenge.');
  const timed = challenge.throws.some(move => move.abilityFrame !== undefined);
  const modern = challenge.fortified || (challenge.series && progressive(challenge.series));
  const version = modern ? (challenge.breeze ? '#v5-b' : '#v5-c')
    : challenge.series ? (challenge.breeze ? '#v4-b' : '#v4-c')
    : timed ? (challenge.breeze ? '#v3-b' : '#v3-c') : (challenge.breeze ? '#v2-b' : '#v1');
  const moves = challenge.throws.map(({ ammo, angle, power, abilityFrame }) => {
    const activation = abilityFrame === undefined ? '' : '.' + String(abilityFrame).padStart(3, '0');
    return `${ammo[0]}${String(angle).padStart(2, '0')}${String(Math.round(power * 100)).padStart(3, '0')}${activation}`;
  });
  return [version, challenge.series?.map(id => id.toString(36)).join('') ?? challenge.course[0], ...moves].join('-');
}

export function decodeChallenge(hash: string): Challenge | null {
  if (typeof hash !== 'string' || hash.length > maxLength) return null;
  const modern = hash.startsWith('#v5-b-') || hash.startsWith('#v5-c-');
  const tour = hash.startsWith('#v4-b-') || hash.startsWith('#v4-c-');
  const timed = hash.startsWith('#v3-b-') || hash.startsWith('#v3-c-');
  const breeze = hash.startsWith('#v2-b-') || hash.startsWith('#v3-b-') || hash.startsWith('#v4-b-') || hash.startsWith('#v5-b-');
  if (!modern && !tour && !timed && !breeze && !hash.startsWith('#v1-')) return null;
  const [code, ...moves] = hash.slice(modern || tour || timed || breeze ? 6 : 4).split('-');
  if (tour && !/^[0-8]{3}(?:[0-8]{3})?$/.test(code)) return null;
  const single = modern && /^[as]$/.test(code);
  if (modern && !single && !/^[0-9a-n]{3}(?:[0-9a-n]{3})?$/.test(code)) return null;
  const series = tour || (modern && !single) ? Array.from(code, c => parseInt(c,36)) : undefined;
  if (modern && series && !progressive(series)) return null;
  const course = series ? SCENES[series[0]]?.course : courses.find(c => c[0] === code);
  if (!course || moves.length > (series?.length ?? 3) * 2) return null;
  const throws: Throw[] = [];
  for (const move of moves) {
    if (!/^[sib][0-9]{5}(?:\.[0-9]{3})?$/.test(move)) return null;
    const ammo = balls.find(ball => ball[0] === move[0])!;
    throws.push({
      ammo, angle: Number(move.slice(1, 3)), power: Number(move.slice(3, 6)) / 100,
      ...(move.length === 10 ? { abilityFrame: Number(move.slice(7)) } : {}),
    });
  }
  if (!modern && !tour && timed !== throws.some(move => move.abilityFrame !== undefined)) return null;
  const challenge = { course, throws, ...(breeze && { breeze }), ...(series && { series }), ...(single && { fortified: true }) };
  return valid(challenge) ? challenge : null;
}

// Yield before each simulation so restoring a long link can paint progress,
// handle Back and discard a stale link without playing all twelve turns.
export function* replayTurns(challenge: Challenge) {
  if (!valid(challenge)) throw new Error('Invalid Lagoon Launch challenge.');
  let match = createLagoon(challenge.course, challenge.breeze, challenge.series, challenge.fortified);
  let last: { before: LagoonMatch; replay: LagoonReplay; points: number; landed?: WorldState } | null = null;
  for (const [index,move] of challenge.throws.entries()) {
    yield index + 1;
    const result = throwBall(match, move);
    last = { before: match, replay: result.replay, points: result.points, ...(challenge.series && { landed: result.landed }) };
    match = result.match;
  }
  return { match, last };
}

export function replayChallenge(challenge: Challenge) {
  const turns = replayTurns(challenge);
  let step = turns.next();
  while (!step.done) step = turns.next();
  return step.value;
}
