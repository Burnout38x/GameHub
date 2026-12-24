import type { Replay } from '../fortress/physics';
import { createLagoon, isCourse, isThrow, throwBall, type Ball, type Course, type LagoonMatch, type Throw } from './engine';

export interface Challenge { course: Course; throws: Throw[] }

// The fragment carries only a course and up to six moves. For example,
// #v1-j-s35045 opens Jetty after a stone at 35 degrees and 45% power.
const courses: Course[] = ['jetty', 'arches', 'spire'];
const balls: Ball[] = ['stone', 'iron', 'bomb'];
const limit = 6;
const maxLength = '#v1-j'.length + limit * '-s35045'.length;

function valid({ course, throws }: Challenge) {
  if (!isCourse(course) || !Array.isArray(throws) || throws.length > limit) return false;
  const used = [new Set<Ball>(), new Set<Ball>()];
  for (const [i, move] of throws.entries()) {
    if (!isThrow(move) || !Number.isInteger(move.angle) || Math.round(move.power * 100) / 100 !== move.power) return false;
    const bag = used[i % 2];
    if (bag.has(move.ammo)) return false;
    bag.add(move.ammo);
  }
  return true;
}

export function encodeChallenge(challenge: Challenge): string {
  if (!valid(challenge)) throw new Error('Invalid Lagoon Launch challenge.');
  const moves = challenge.throws.map(({ ammo, angle, power }) =>
    `${ammo[0]}${String(angle).padStart(2, '0')}${String(Math.round(power * 100)).padStart(3, '0')}`);
  return ['#v1', challenge.course[0], ...moves].join('-');
}

export function decodeChallenge(hash: string): Challenge | null {
  if (typeof hash !== 'string' || hash.length > maxLength) return null;
  const [version, code, ...moves] = hash.split('-');
  const course = courses.find(c => c[0] === code);
  if (version !== '#v1' || !course || moves.length > limit) return null;
  const throws: Throw[] = [];
  for (const move of moves) {
    if (move.length !== 6 || !/^[sib][0-9]{5}$/.test(move)) return null;
    const ammo = balls.find(ball => ball[0] === move[0])!;
    throws.push({ ammo, angle: Number(move.slice(1, 3)), power: Number(move.slice(3)) / 100 });
  }
  return valid({ course, throws }) ? { course, throws } : null;
}

export function replayChallenge(challenge: Challenge) {
  if (!valid(challenge)) throw new Error('Invalid Lagoon Launch challenge.');
  let match = createLagoon(challenge.course);
  let last: { before: LagoonMatch; replay: Replay; points: number } | null = null;
  for (const move of challenge.throws) {
    const result = throwBall(match, move);
    last = { before: match, replay: result.replay, points: result.points };
    match = result.match;
  }
  return { match, last };
}
