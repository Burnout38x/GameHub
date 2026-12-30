import test from 'node:test';
import assert from 'node:assert/strict';
import { bankEngine as game } from '../src/lib/bank/engine';
import { tableFor, shoot, HEIGHT, WIDTH, WALL, PUCK, FPS } from '../src/lib/bank/physics';
import { schedule, totals, type BankView } from '../src/lib/bank/types';
import type { LiveUpdate } from '../src/lib/live/types';

const input = {
  players: [
    { id: 'a', name: 'Tolu' },
    { id: 'b', name: 'Uche' },
  ],
  setup: {},
  difficulty: 'mixed' as const,
  seed: 10,
  rounds: 14,
  mode: 'classic',
  now: 0,
  seconds: null,
};
const opening = { type: 'shoot', turn: 0, angle: 0, power: 49 };
function start(rounds: number = 14) {
  const s = game.create({ ...input, rounds });
  if ('error' in s) assert.fail(s.error);
  return s;
}
function accept(update: LiveUpdate<BankView>) {
  if ('error' in update) assert.fail(update.error);
  assert.equal(update.changed, true);
  assert.deepEqual(game.parse(JSON.parse(JSON.stringify(update.state))), update.state);
  return update.state;
}

function seats(count: number) {
  return Array.from({ length: count }, (_, i) => ({ id: 'p' + i, name: 'Player ' + i }));
}

function room(count: number, rounds = 6) {
  const s = game.create({ ...input, players: seats(count), rounds });
  if ('error' in s) assert.fail(s.error);
  return s;
}

test('Bank Shot Bay requires 2 to 10 different players and an even supported length', () => {
  for (const players of [
    seats(11),
    [...seats(9), seats(1)[0]],
    input.players.slice(1),
    [...input.players, input.players[0]],
    [input.players[1], input.players[1]],
  ]) {
    assert.ok('error' in game.create({ ...input, players }));
  }
  for (const rounds of [0, 3, 5, 7, 12, 16]) assert.ok('error' in game.create({ ...input, rounds }));
  const s = start();
  assert.equal(game.settle(s), null);
  assert.equal(game.progressed(s), false);
  assert.deepEqual(game.advance(s, 999_999), { state: s, changed: false });
  assert.equal(game.parse({ ...s, variant: 'other' }), null);
  assert.equal(game.parse({ ...s, ended: true }), null);
  assert.equal(game.parse({ ...s, version: 2 }), null);
});

test('all ten seats play each table exactly once and preserve the original rematch setting', () => {
  for (const rounds of [6, 10, 14]) {
    let state = room(10, rounds);
    const total = rounds * 5;
    assert.equal(schedule(state).length, total);
    for (let turn = 0; turn < total; turn++) {
      const seat = turn % 10;
      assert.deepEqual(schedule(state)[turn], { seat, table: Math.floor(turn / 10) });
      const move = { ...opening, turn, power: turn === 9 ? 49 : turn < 10 ? 46 : 10 };
      assert.ok('error' in game.act(state, 'p' + ((seat + 1) % 10), move, turn));
      assert.ok('error' in game.act(state, 'p' + seat, { ...move, turn: turn - 1 }, turn));
      state = accept(game.act(state, 'p' + seat, move, turn));
      assert.equal(state.ended, turn === total - 1);
    }
    assert.equal(state.shots.length, total);
    assert.equal(game.rounds(state), rounds);
    assert.deepEqual(totals(state), [...Array(9).fill(3), 5]);
    assert.deepEqual(game.settle(state)?.winners, ['p9']);
  }
});

test('departures skip future turns, keep each previous shot and exclude former players from standings', () => {
  let state = room(5);
  state = accept(game.act(state, 'p0', opening, 0));
  state = accept(game.act(state, 'p1', { ...opening, turn: 1, power: 46 }, 1));
  const shots = state.shots;
  state = accept(game.remove(state, 'p2', 2));
  state = accept(game.remove(state, 'p0', 2));
  assert.deepEqual(state.left, [{ id: 'p2', after: 2 }, { id: 'p0', after: 2 }]);
  assert.deepEqual(state.shots, shots);
  const order = [0, 1, 3, 4, 1, 3, 4, 1, 3, 4];
  assert.deepEqual(schedule(state).map(slot => slot.seat), order);
  assert.ok('error' in game.remove(state, 'p0', 2));
  assert.ok('error' in game.act(state, 'p2', { ...opening, turn: 2 }, 2));
  for (const invalid of [
    { id: 'p2', after: 2 }, { id: 'guest', after: 2 }, { id: 'p0', after: 3 }, { id: 'p0', after: 1 },
  ]) assert.equal(game.parse({ ...state, left: [state.left![0], invalid] }), null);
  for (let turn = 2; turn < order.length; turn++) {
    state = accept(game.act(state, 'p' + order[turn], { ...opening, turn, power: turn === 2 ? 46 : 10 }, turn));
  }
  assert.deepEqual(totals(state), [5, 3, 0, 3, 0]);
  assert.deepEqual(game.settle(state), { winners: ['p1', 'p3'], scores: { p1: 3, p3: 3, p4: 0 } });
});

test('leaving on the last turn settles without inventing a shot, and the last pair can forfeit', () => {
  let state = room(3);
  for (let turn = 0; turn < 8; turn++) {
    state = accept(game.act(state, 'p' + (turn % 3), { ...opening, turn, power: turn ? 10 : 49 }, turn));
  }
  state = accept(game.remove(state, 'p2', 8));
  assert.equal(state.ended, true);
  assert.equal(state.shots.length, 8);
  assert.equal(state.forfeited, null);
  assert.deepEqual(game.settle(state), { winners: ['p0'], scores: { p0: 5, p1: 0 } });

  let pair = accept(game.act(room(3), 'p0', opening, 0));
  pair = accept(game.remove(pair, 'p1', 1));
  assert.equal(pair.ended, false);
  assert.deepEqual(schedule(pair)[1], { seat: 2, table: 0 });
  pair = accept(game.remove(pair, 'p2', 2));
  assert.equal(pair.forfeited, 'p2');
  assert.deepEqual(game.settle(pair), { winners: ['p0'], scores: { p0: 5 } });
});

test('server validates turns and shot parameters, and never accepts a claimed landing or score', () => {
  const s = start();
  for (const id of ['b', 'guest']) assert.ok('error' in game.act(s, id, opening, 1));
  for (const invalid of [
    { type: 'goal' },
    { turn: 1 },
    { angle: 76 },
    { angle: -76 },
    { angle: 1.25 },
    { angle: '0' },
    { power: 9 },
    { power: 101 },
    { power: 49.1 },
    { power: NaN },
    { power: '49' },
    { power: Infinity },
  ]) {
    assert.ok('error' in game.act(s, 'a', { ...opening, ...invalid }, 1));
  }
  const next = accept(game.act(s, 'a', { ...opening, points: 100, banks: 7, position: [0, 100] }, 1));
  assert.equal(s.shots.length, 0);
  assert.deepEqual(next.shots, [{ angle: 0, power: 49, banks: 0, points: 5, ring: 5 }]);
  assert.equal(game.progressed(next), true);
  assert.ok('error' in game.act(next, 'a', opening, 2));
  assert.ok('error' in game.act(next, 'b', opening, 2));
  assert.equal(game.parse({ ...next, shots: [{ ...next.shots[0], points: 99 }] }), null);
  assert.equal(game.parse({ ...next, shots: [{ ...next.shots[0], angle: -100 }] }), null);
  const left = accept(game.remove(next, 'a', 3));
  assert.deepEqual(game.settle(left)?.winners, ['b']);
  assert.ok('error' in game.remove(next, 'outsider', 2));
});

test('a direct shot, three-rail bullseye and a banked miss score by the resting centre', () => {
  const course = tableFor(start(), 0);
  const hit = shoot(course, { angle: -57, power: 89 });
  assert.equal(hit.shot.points, 11);
  assert.equal(hit.shot.banks, 3);
  assert.equal(hit.shot.ring, 5);
  assert.deepEqual(hit, shoot(course, { angle: -57, power: 89 }));
  assert.deepEqual(shoot(course, hit.shot, false), { shot: hit.shot, frames: [] });
  const miss = shoot(course, { angle: 70, power: 90 });
  assert.ok(miss.shot.banks > 0);
  assert.equal(miss.shot.points, 0);
  assert.equal(shoot(course, { angle: 0, power: 46 }).shot.points, 3);
  assert.equal(shoot(course, { angle: 0, power: 49 }).shot.points, 5);
});

test('every table offers a scoring bank and equivalent reflected paths, even around the breakwater', () => {
  const state = start();
  const lines = [
    [-57, 89],
    [-61, 95],
    [-57, 81],
    [-57, 89],
    [-49, 81],
    [-37, 75],
    [-51, 93],
  ];
  let radius = Infinity;
  for (const [i, [angle, power]] of lines.entries()) {
    const first = tableFor(state, i * 2),
      second = tableFor(state, i * 2 + 1);
    assert.ok(first.radius < radius);
    radius = first.radius;
    assert.equal(first.target.x + second.target.x, WIDTH);
    const a = shoot(first, { angle, power }),
      b = shoot(second, { angle: -angle, power });
    assert.equal(a.shot.points, b.shot.points);
    assert.ok(a.shot.banks >= 1 && a.shot.points >= 7, first.name);
    assert.equal(a.frames.length, b.frames.length);
    assert.ok(a.frames.length < 3 * FPS);
    for (const [index, f] of a.frames.entries()) {
      const g = b.frames[index];
      assert.ok(Math.abs(f.x + g.x - WIDTH) < 0.0001 && Math.abs(f.y - g.y) < 0.0001);
      assert.ok(f.x >= WALL + PUCK && f.x <= WIDTH - WALL - PUCK);
      assert.ok(f.y >= WALL + PUCK && f.y <= HEIGHT - WALL - PUCK);
      for (const buoy of first.buoys) assert.ok(Math.hypot(f.x - buoy.x, f.y - buoy.y) + 0.0001 >= PUCK + buoy.r);
    }
  }
});

test('all match lengths alternate evenly and preserve ties, wins and scoreless draws', () => {
  for (const rounds of [6, 10, 14]) {
    let state = start(rounds);
    assert.equal(game.rounds(state), rounds);
    assert.equal(tableFor(state, rounds - 1).name, 'Breakwater');
    for (let turn = 0; turn < rounds; turn++) {
      const power = rounds === 14 || turn >= 2 ? 10 : turn === 1 && rounds === 6 ? 46 : 49;
      state = accept(game.act(state, turn % 2 ? 'b' : 'a', { ...opening, turn, power }, turn));
      assert.equal(state.ended, turn === rounds - 1);
    }
    assert.deepEqual(
      game.settle(state),
      rounds === 14
        ? { scores: { a: 0, b: 0 }, winners: [] }
        : rounds === 6
          ? { scores: { a: 5, b: 3 }, winners: ['a'] }
          : { scores: { a: 5, b: 5 }, winners: ['a', 'b'] },
    );
    assert.ok('error' in game.act(state, 'a', { ...opening, turn: rounds }, 100));
  }
});
