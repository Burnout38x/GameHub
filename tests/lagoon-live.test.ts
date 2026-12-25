import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLagoon, lagoonWind, throwBall, type Throw } from '@/lib/lagoon/engine';
import { boardAt, lagoonEngine as engine, totals, type LagoonView } from '@/lib/lagoon/live';
import { SCENES, validSeries } from '@/lib/lagoon/series';

const players = [{ id: 'a', name: 'Tola' }, { id: 'b', name: 'Ife' }];
const flock = ['stone', 'iron', 'bomb'] as const;
const launch: Throw = { angle: 35, power: .45, ammo: 'stone' };
function start(rounds = 3, seed = 17) {
  const state = engine.create({ players, rounds, now: 10, seconds: null, difficulty: 'mixed',
    seed, mode: 'competitive', setup: { breeze: true } });
  assert.ok(!('error' in state));
  return state;
}
function play(state: LagoonView, shot: Throw) {
  const turn = state.shots.length;
  const result = engine.act(state, players[turn%2].id, { turn, shot, points: 9999999 }, 0);
  assert.ok('state' in result);
  assert.equal(result.state.version, state.version+1);
  const parsed = engine.parse(JSON.parse(JSON.stringify(result.state)));
  assert.ok(parsed);
  return parsed;
}
test('Room shots must be current, playable and from the right seat', () => {
  const room = start();
  assert.equal(engine.progressed(room), false);
  assert.equal(engine.settle(room), null);
  for (const id of ['b','outsider']) assert.ok('error' in engine.act(room, id, { turn: 0, shot: launch }, 0));
  for (const shot of [{ ...launch, power: .999 }, { ...launch, angle: 6.7 }, { ...launch, abilityFrame: 275 }]) {
    assert.ok('error' in engine.act(room, 'a', { turn: 0, shot }, 0));
  }
  const first = play(room, { ...launch, abilityFrame: 10 });
  assert.deepEqual(room.shots, []);
  assert.equal(first.shots[0].points, throwBall(boardAt(room), { ...launch, abilityFrame: 10 }).points);
  const second = play(first, launch);
  assert.ok('error' in engine.act(second, 'a', { turn: 0, shot: launch }, 0));
  assert.ok('error' in engine.act(second, 'a', { turn: 2, shot: launch }, 0));
  assert.equal(engine.progressed(second), true);
  const exit = engine.remove(second, 'a', 10);
  assert.ok('state' in exit);
  assert.deepEqual(engine.settle(exit.state)?.winners, ['b']);
});
test('Both seats play the same six towers with the same wind. Solo uses one turn per scene.', () => {
  let room = start(6);
  assert.ok(validSeries(room.series));
  assert.notDeepEqual(room.series, start(6, 89).series);
  let solo = createLagoon(SCENES[room.series[0]].course, true, room.series);
  solo.solo = true;
  for (let i = 0; i < 6; i++) {
    const move = { ...launch, ammo: flock[i%3] };
    const first = boardAt(room);
    assert.deepEqual(first.used[0], flock.slice(0,i%3));
    assert.equal(solo.seat, 0);
    assert.equal(solo.turn, i*2);
    assert.equal(solo.ended, false);
    solo = throwBall(solo, move).match;
    room = play(room, move);
    const second = boardAt(room);
    assert.deepEqual(first.worlds[0], second.worlds[1]);
    assert.equal(lagoonWind(first), lagoonWind(second));
    room = play(room, move);
    assert.deepEqual(totals(room.shots), [solo.scores[0], solo.scores[0]]);
  }
  assert.ok(solo.ended && room.ended);
  assert.equal(solo.pointsByTurn.length, 6);
  assert.equal(solo.scores[1], 0);
  assert.equal(engine.rounds(room), 6);
  assert.ok('error' in engine.act(room,'a',{turn:12,shot:launch},0));
  assert.deepEqual(engine.settle(room)?.winners, ['a','b']);
});
test('The winner uses unrounded totals over all scenes', () => {
  let room = start();
  for (const ammo of flock) {
    room = play(room, { ...launch, ammo });
    room = play(room, { angle: 85, power: 0, ammo });
  }
  assert.deepEqual(engine.settle(room)?.winners, ['a']);
  const close = { ...room, shots: room.shots.map((s,i) => ({...s,points: i === 1 ? 101 : 100})) };
  assert.deepEqual(engine.settle(close), { scores: { a: 3, b: 3 }, winners: ['b'] });
});
