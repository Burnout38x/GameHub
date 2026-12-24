import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeChallenge, encodeChallenge, replayChallenge, type Challenge } from '@/lib/lagoon/challenge';
import { createLagoon, lagoonWind, throwBall, type Throw } from '@/lib/lagoon/engine';

const moves: Throw[] = [
  { ammo: 'stone', angle: 35, power: 0.45 },
  { ammo: 'iron', angle: 22, power: 0.65 },
  { ammo: 'bomb', angle: 40, power: 0.4 },
];

test('Lagoon keeps calm v1 links exact and validates the v2 breeze setting before playback', () => {
  const calm = { course: 'jetty', throws: [moves[0]] } as const;
  const v1 = { ...calm, throws: [...calm.throws] };
  assert.equal(encodeChallenge({ ...v1, breeze: false }), '#v1-j-s35045');
  assert.deepEqual(decodeChallenge('#v1-j-s35045'), v1);
  assert.equal(lagoonWind(replayChallenge(v1).match), 0);
  assert.equal(encodeChallenge({ ...v1, breeze: true }), '#v2-b-j-s35045');
  for (const bad of ['#v2-j', '#v2-c-j', '#v1-b-j', '#v2-b-b-j', '#v2-b-jetty', '#v2-b-j-s35045-1.5',
    '#v2-b-j-s35045-s35045-s35045', '#v2-b-a-s35045-', '#v2-b-s-b50099-s22045-i10056-b22000-s05010-i35100-s20100']) {
    assert.equal(decodeChallenge(bad), null);
  }
  assert.throws(() => encodeChallenge({ ...v1, breeze: 1 } as unknown as Challenge), /Invalid/);
  assert.throws(() => createLagoon('arches', 'no' as never), /breeze/);
});

test('Lagoon forecast is fixed per pair, affects the trajectory, and gives equal throws equal points', () => {
  const forecasts = { jetty: [0.6, -1.2, 0.9], arches: [-0.8, 1.3, -1], spire: [1, -1.5, 1.2] };
  for (const course of ['jetty', 'arches', 'spire'] as const) {
    let state = createLagoon(course, true);
    const turns: Throw[] = [];
    for (const [index, move] of moves.entries()) {
      assert.equal(lagoonWind(state), forecasts[course][index]);
      const first = throwBall(state, move);
      if (index === 0) {
        const calm = throwBall(createLagoon(course), move);
        assert.notDeepEqual(first.replay.frames[5], calm.replay.frames[5]);
      }
      assert.equal(lagoonWind(first.match), lagoonWind(state));
      const second = throwBall(first.match, move);
      assert.equal(second.points, first.points);
      assert.deepEqual(second.replay, first.replay);
      state = second.match;
      turns.push(move, move);
    }
    assert.equal(state.winner, null);
    assert.ok(state.ended);
    assert.equal(lagoonWind(state), 0);
    const challenge = { course, breeze: true, throws: turns };
    for (let i = 0; i <= 6; i++) {
      const slice = { ...challenge, throws: turns.slice(0, i) };
      assert.deepEqual(decodeChallenge(encodeChallenge(slice)), slice);
    }
    const replayed = replayChallenge(decodeChallenge(encodeChallenge(challenge))!);
    assert.deepEqual(replayed.match, state);
    assert.equal(lagoonWind(replayed.last!.before), forecasts[course][2]);
  }
});
