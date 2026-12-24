import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeChallenge, encodeChallenge, replayChallenge, type Challenge } from '../src/lib/lagoon/challenge';
import { createLagoon, throwBall, type Throw } from '../src/lib/lagoon/engine';

const moves: Throw[] = [
  { ammo: 'iron', angle: 22, power: 0.65 }, { ammo: 'stone', angle: 85, power: 0 },
  { ammo: 'bomb', angle: 35, power: 0.45 }, { ammo: 'bomb', angle: 5, power: 1 },
  { ammo: 'stone', angle: 40, power: 0.29 }, { ammo: 'iron', angle: 60, power: 0.01 },
];

test('A Lagoon fragment carries only version, course and throws at each handoff', () => {
  for (const course of ['jetty', 'arches', 'spire'] as const) {
    for (let turn = 0; turn <= 6; turn++) {
      const challenge = { course, throws: moves.slice(0, turn) };
      const withExtras = { ...challenge, name: 'Private', scores: [900, 0], winner: 0 };
      const hash = encodeChallenge(withExtras);
      assert.ok(hash.length <= 47);
      assert.match(hash, /^#v1-[jas](-[sib][0-9]{5})*$/);
      assert.deepEqual(decodeChallenge(hash), challenge);
    }
  }
  assert.deepEqual(decodeChallenge('#v1-j-s35045'), { course: 'jetty', throws: [{ ammo: 'stone', angle: 35, power: 0.45 }] });
  assert.deepEqual(replayChallenge({ course: 'spire', throws: [] }), { match: createLagoon('spire'), last: null });
});

test('Reject malformed, out-of-range, oversized and repeated throws before replay', () => {
  const full = encodeChallenge({ course: 'arches', throws: moves });
  for (const bad of ['', 'v1-j', '#v2-j', '#v1-z', '#v1-jetty', '#v1-j-', '#v1-j-X35045',
    '#v1-j-s3504', '#v1-j-s35045\n', '#v1-j-s35045&name=Ada', '#v1-j-s35101',
    '#v1-j-s04000', '#v1-j-s86100', '#v1-j-s3e010', '#v1-j-i35045-b35045-i35045',
    '#v1-j-s35045-b35045-i35045-b30010', full + '-s35045', '#'.repeat(100000)]) {
    assert.equal(decodeChallenge(bad), null);
  }
  assert.equal(decodeChallenge('#v1-j-i35045-i35045')?.throws.length, 2, 'opponents may pick the same ball');
  for (const throws of [[...moves, moves[0]], [moves[0], moves[1], moves[0]],
    [{ ...moves[0], angle: 22.5 }], [{ ...moves[0], power: 0.501 }], [{ ...moves[0], power: NaN }]]) {
    const challenge: Challenge = { course: 'jetty', throws };
    assert.throws(() => encodeChallenge(challenge), /Invalid/);
    assert.throws(() => replayChallenge(challenge), /Invalid/);
  }
});

test('Two phones regenerate the same match, last replay and points without trusting submitted scores', () => {
  const firstPhone: Challenge = { course: 'jetty', throws: moves };
  const secondPhone = decodeChallenge(encodeChallenge(firstPhone))!;
  const forged = { ...secondPhone, winner: 1, scores: [0, 99999] };
  const { match, last } = replayChallenge(forged);
  let before = createLagoon('jetty');
  for (const move of moves.slice(0, -1)) before = throwBall(before, move).match;
  const final = throwBall(before, moves.at(-1)!);
  assert.deepEqual(match, final.match);
  assert.deepEqual(last, { before, points: final.points, replay: final.replay });
  assert.ok(match.ended);
  assert.equal(match.winner, 0);
  assert.deepEqual(secondPhone, firstPhone);
});
