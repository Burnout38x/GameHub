import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLagoon, lagoonWind, throwBall, type Throw } from '@/lib/lagoon/engine';
import { decodeChallenge, encodeChallenge, replayChallenge, type Challenge } from '@/lib/lagoon/challenge';
import { randomSeries, SCENES, validSeries } from '@/lib/lagoon/series';

const birds = ['stone', 'iron', 'bomb'] as const;
const aim: Throw = { angle: 35, power: .45, ammo: 'stone' };
const miss: Throw = { angle: 85, power: 0, ammo: 'stone' };

test('Shuffle visits every coast per flock with no repeated layout or consecutive coast', () => {
  for (const length of [3, 6] as const) {
    const first = new Set<number>();
    for (let seed = 0; seed < 96; seed++) {
      let n = seed;
      const series = randomSeries(length, () => (n++ * .61803398875) % 1);
      first.add(series[0]);
      assert.ok(SCENES[series[0]].variant < 3);
      assert.deepEqual(series.slice(1).map(id => SCENES[id].variant), length === 3 ? [3,7] : [3,4,5,6,7]);
      assert.ok(validSeries(series));
      assert.equal(new Set(series).size, length);
      for (let i = 0; i < length; i += 3) {
        assert.equal(new Set(series.slice(i, i+3).map(id => SCENES[id].course)).size, 3);
      }
      if (length === 6) assert.notEqual(SCENES[series[2]].course, SCENES[series[3]].course);
    }
    assert.equal(first.size, 9);
  }
});

test('All nine opening layouts start stable and distinct, with no automatic points', () => {
  const layouts = new Set<string>();
  for (let variant = 0; variant < 3; variant++) {
    let match = createLagoon('jetty', false, [variant, variant+3, variant+6]);
    for (const ammo of birds) {
      const [a,b] = match.worlds;
      assert.notEqual(a,b);
      assert.deepEqual(a,b);
      assert.equal(a.bodies.filter(body => body.kind === 'royal').length, 3);
      layouts.add(JSON.stringify(a.bodies));
      for (let seat = 0; seat < 2; seat++) {
        const shot = throwBall(match, { ...miss, ammo });
        assert.equal(shot.points, 0);
        match = shot.match;
      }
    }
    assert.equal(match.ended, true);
    assert.equal(match.winner, null);
  }
  assert.equal(layouts.size, 9);
});

test('Six scenes share weather and towers per pair and restore both flocks halfway', () => {
  const series = [0,3,6,1,4,7];
  let match = createLagoon('jetty', true, series);
  const challenge: Challenge = { course: 'jetty', breeze: true, series, throws: [] };
  for (const [i, id] of series.entries()) {
    assert.equal(match.course, SCENES[id].course);
    assert.equal(match.used[0].length, i % 3);
    assert.equal(match.used[1].length, i % 3);
    const move = { ...aim, ammo: birds[i % 3], ...(i % 2 ? { abilityFrame: 12 } : {}) };
    const a = throwBall(match, move);
    assert.equal(a.match.ended, false);
    assert.equal(a.match.winner, null);
    assert.notEqual(lagoonWind(match), 0);
    assert.equal(lagoonWind(match), lagoonWind(a.match));
    assert.deepEqual(a.match.worlds[1], match.worlds[0]);
    if (i % 3 !== 2) assert.throws(() => throwBall(throwBall(a.match, move).match, move), /already/);
    const b = throwBall(a.match, move);
    assert.deepEqual(a.replay, b.replay);
    assert.equal(a.points, b.points);
    assert.deepEqual(a.landed, b.landed);
    match = b.match;
    assert.equal(match.ended, i === 5);
    challenge.throws.push(move, move);
    const link = encodeChallenge(challenge);
    assert.match(link, /^#v4-b-036147-/);
    assert.deepEqual(decodeChallenge(link), challenge);
    const other = replayChallenge(decodeChallenge(link)!);
    assert.deepEqual(other.match, match);
    assert.deepEqual(other.last?.landed, b.landed);
    assert.deepEqual(other.last?.before, a.match);
  }
  assert.equal(match.winner, null);
  assert.throws(() => throwBall(match, aim), /over/);
});

test('Winning on cumulative points survives losing the last scene and ignores injected totals', () => {
  const challenge: Challenge = { course: 'jetty', series: [0,3,6], throws: [
    aim, miss, { ...aim, ammo: 'iron' }, { ...miss, ammo: 'iron' },
    { ...miss, ammo: 'bomb' }, { ...aim, ammo: 'bomb', abilityFrame: 0 },
  ] };
  // Give Teal a grazing hit on the final board.
  const last = challenge.throws[5];
  const before = replayChallenge({ ...challenge, throws: challenge.throws.slice(0,-1) }).match;
  assert.equal(before.winner, null);
  for (let power = 20; power < 75; power++) {
    const move = { ...last, power: power / 100, abilityFrame: undefined };
    const shot = throwBall(before, move);
    if (shot.points > 0 && shot.points < before.scores[0]) { challenge.throws[5] = move; break; }
  }
  const hash = encodeChallenge(challenge);
  const forged = { ...decodeChallenge(hash)!, scores: [0, 99999], winner: 1 };
  const { match } = replayChallenge(forged);
  assert.ok(match.pointsByTurn[5] > match.pointsByTurn[4]);
  for (let i = 0; i < 2; i++) {
    assert.equal(match.scores[i], match.pointsByTurn.reduce((sum,n,j) => sum + (j%2 === i ? n : 0), 0));
  }
  assert.equal(match.winner, 0);
});

test('Reject ambiguous series, reusing a bird too early, and playing after the last scene', () => {
  for (const bad of ['039','093','012','0367','036036','036714','0361471','03 ', '03.','3e0','00','']) {
    assert.equal(decodeChallenge('#v4-c-' + bad), null, bad);
  }
  for (const bad of [null, [0,3,-1], [0,3,6.1], ['0',3,6], Array(3), {}, '036']) assert.ok(!validSeries(bad));
  assert.throws(() => createLagoon('spire', false, [0,3,6]), /series/);
  assert.equal(decodeChallenge('#v4-c-036-s35045-b35045-s35045'), null);
  assert.equal(decodeChallenge('#v4-c-036-s35045-s35045-i35045-i35045-b35045-b35045-i35045'), null);
  assert.equal(decodeChallenge('#v4-c-036147' + '-s35045'.repeat(13)), null);
  assert.equal(decodeChallenge('#v4-b-036-s35045&score=900'), null);
});
