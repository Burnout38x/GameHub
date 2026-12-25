import assert from 'node:assert/strict';
import test from 'node:test';
import { STEP } from '@/lib/fortress/content';
import { REPLAY_FPS, simulateShot } from '@/lib/fortress/physics';
import { decodeChallenge, encodeChallenge, replayChallenge } from '@/lib/lagoon/challenge';
import { createLagoon, isThrow, lagoonPosition, lagoonWind, throwBall, type Throw } from '@/lib/lagoon/engine';

const shots: Throw[] = [
  { ammo: 'stone', angle: 25, power: 0.75, abilityFrame: 45 },
  { ammo: 'iron', angle: 15, power: 0.45, abilityFrame: 18 },
  { ammo: 'bomb', angle: 40, power: 0.47, abilityFrame: 72 },
];

test('The three flight controls reward timing and preserve the already displayed flight', () => {
  const start = createLagoon('jetty');
  const original = structuredClone(start);
  for (const input of shots) {
    const { abilityFrame, ...plain } = input;
    const base = throwBall(start, plain);
    const { replay, points, match } = throwBall(start, input);
    assert.ok(abilityFrame !== undefined && abilityFrame <= base.replay.abilityUntil);
    assert.equal(replay.abilityFrame, abilityFrame);
    assert.equal(replay.abilityUntil, -1);
    assert.deepEqual(replay.frames.slice(0, abilityFrame + 1), base.replay.frames.slice(0, abilityFrame + 1));
    assert.ok(points > base.points, input.ammo + ' can improve a carefully aimed shot');
    assert.deepEqual(match.scores, [points, 0]);
    assert.equal(match.turn, 1);
    assert.deepEqual(match.used, [[input.ammo], []]);
    assert.deepEqual(start, original);
    const i = abilityFrame + 2;
    if (input.ammo === 'bomb') {
      const bursts = replay.events.filter(e => e.t === 'boom');
      assert.equal(bursts.length, 1);
      assert.equal(bursts[0].f, abilityFrame + 1);
      assert.equal(replay.events.find(e => e.t === 'gone')?.f, abilityFrame + 1);
      const at = lagoonPosition(input, 0, (abilityFrame + 1) / REPLAY_FPS);
      assert.ok(Math.hypot(at.x - bursts[0].x, at.y - bursts[0].y) < 1e-6);
      assert.deepEqual(lagoonPosition(input, 0, 10), at);
      assert.equal(throwBall(start, { ...input, abilityFrame: 0 }).points, 0);
    } else {
      const pose = replay.frames[i].find(p => p[0] === start.worlds[0].nextId)!;
      const before = base.replay.frames[i].find(p => p[0] === start.worlds[0].nextId)!;
      assert.ok(input.ammo === 'stone' ? pose[2] < before[2] : pose[2] > before[2]);
      assert.ok(pose[1] < before[1], 'both corrections trade some forward speed');
    }
  }
});

test('The input window includes frame zero and closes on first contact, even on a bounce', () => {
  const start = createLagoon('arches');
  for (const { ammo } of shots) {
    const move = { angle: 35, power: 0.45, ammo };
    const base = throwBall(start, move);
    const last = base.replay.abilityUntil;
    assert.ok(last > 0 && last < base.replay.frames.length - 1);
    assert.equal(throwBall(start, { ...move, abilityFrame: 0 }).replay.abilityFrame, 0);
    assert.equal(throwBall(start, { ...move, abilityFrame: last }).replay.abilityFrame, last);
    assert.deepEqual(throwBall(start, { ...move, abilityFrame: last + 1 }), base);
  }
});

test('Aiming dots track the recorded fixed-step poses before and after steering, including wind', () => {
  for (const course of ['arches', 'spire'] as const) {
    const state = createLagoon(course, true);
    const wind = lagoonWind(state);
    for (const ammo of ['stone', 'iron', 'bomb'] as const) {
      const move = { ammo, angle: 35, power: 0.45, abilityFrame: 15 };
      const { replay } = throwBall(state, move);
      // Frame zero contains the first simulated step. Poses are stored in cm.
      for (let f = 0; f <= (ammo === 'bomb' ? 15 : 25); f++) {
        const forecast = lagoonPosition(move, wind, f / replay.fps + STEP);
        const pose = replay.frames[f].find(p => p[0] === state.worlds[0].nextId)!;
        assert.ok(Math.abs(pose[1] - 100 * forecast.x) <= 0.501);
        assert.ok(Math.abs(pose[2] - 100 * forecast.y) <= 0.501);
      }
    }
  }
});

test('v3 round-trips timed and ordinary throws, regenerating equal paired scores without extra turns', () => {
  for (const breeze of [false, true]) {
    const moves = [shots[0], { ...shots[1], abilityFrame: 0 }, shots[2]].flatMap(move => [move, move]);
    const challenge = { course: 'jetty' as const, ...(breeze ? { breeze } : {}), throws: moves };
    const hash = encodeChallenge(challenge);
    assert.equal(hash, '#v3-' + (breeze ? 'b' : 'c') + '-j-s25075.045-s25075.045-i15045.000-i15045.000-b40047.072-b40047.072');
    assert.deepEqual(decodeChallenge(hash), challenge);
    let expected = createLagoon('jetty', breeze);
    for (let i = 0; i < moves.length; i += 2) {
      const a = throwBall(expected, moves[i]);
      const b = throwBall(a.match, moves[i + 1]);
      assert.equal(a.points, b.points);
      assert.deepEqual(a.replay, b.replay);
      expected = b.match;
    }
    const { match, last } = replayChallenge(decodeChallenge(hash)!);
    assert.deepEqual(match, expected);
    assert.ok(match.ended);
    assert.equal(match.winner, null);
    assert.deepEqual(last?.replay, throwBall(last!.before, moves.at(-1)!).replay);
  }
  const mixed = '#v3-c-a-s25075-i15045.018';
  assert.equal(encodeChallenge(decodeChallenge(mixed)!), mixed);
});

test('Frame validation rejects malformed links and impossible replay times', () => {
  for (const frame of [-1, 1.5, NaN, Infinity, '9', null, false, 359, 360]) {
    const move = { ...shots[0], abilityFrame: frame } as Throw;
    assert.equal(isThrow(move), false);
    assert.throws(() => encodeChallenge({ course: 'jetty', throws: [move] }), /Invalid/);
    assert.throws(() => throwBall(createLagoon('jetty'), move), /valid/);
  }
  for (const hash of ['#v3-j-s25075.012', '#v3-c-j', '#v3-b-j-s25075', '#v1-j-s25075.045',
    '#v2-b-j-i15045.018', '#v3-c-j-s25075.', '#v3-c-j-s25075.01', '#v3-c-j-s25075.0399',
    '#v3-b-j-s25075.009.001', '#v3-c-j-b25075.999', '#v3-b-j-s25075.010-i15045-s25075.001']) {
    assert.equal(decodeChallenge(hash), null, hash);
  }
});

test('Legacy Lagoon fragments retain their scores and plain physics traces', () => {
  for (const [version, score] of [['v1', 898], ['v2-b', 668]] as const) {
    const hash = '#' + version + '-j-s35045-s35045-i35045-i35045-b35045-b35045';
    const challenge = decodeChallenge(hash)!;
    assert.equal(encodeChallenge(challenge), hash);
    const { match, last } = replayChallenge(challenge);
    assert.deepEqual(match.scores, [score, score]);
    const before = last!.before;
    const direct = simulateShot(before.worlds[before.seat], {
      side: 0, ammo: 'bomb', angle: 35, power: 0.45 * 0.55,
    }, lagoonWind(before));
    assert.deepEqual(last!.replay.frames, direct.replay!.frames);
    assert.deepEqual(last!.replay.events.slice(0, direct.replay!.events.length), direct.replay!.events);
  }
});
