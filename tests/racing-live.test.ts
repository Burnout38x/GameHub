import test from 'node:test';
import assert from 'node:assert/strict';
import type { LiveUpdate } from '../src/lib/live/types';
import { BRAKE, car, drive, HZ, MAX_TICKS, NITRO, RIGHT } from '../src/lib/racing/engine';
import { MAX_BATCH, racingEngine as engine, type RacingView } from '../src/lib/racing/live';
import { networkRace, type Network } from '../src/components/racing/networkRace';

const input = {
  players: [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Bola' }],
  difficulty: 'mixed' as const, mode: 'duel', rounds: 1, seconds: null, seed: 123, now: 10_000, setup: {},
};
function grid() {
  const state = engine.create(input);
  assert.ok(!('error' in state));
  return state;
}
function accepted(update: LiveUpdate<RacingView>) {
  if ('error' in update) assert.fail(update.error);
  assert.equal(update.changed, true);
  return update.state;
}
function ready() {
  const first = accepted(engine.act(grid(), 'a', { type: 'ready' }, 11_000));
  return accepted(engine.act(first, 'b', { type: 'ready' }, 12_000));
}
function move(state: RacingView, id: string, inputs: string, now: number) {
  return engine.act(state, id, { type: 'drive', from: state.drivers[id].ticks, startAt: state.startAt, inputs }, now);
}

test('only two distinct drivers can race, on one clock after both signal readiness', () => {
  assert.ok('error' in engine.create({ ...input, players: input.players.slice(1) }));
  assert.ok('error' in engine.create({ ...input, players: [...input.players, ...input.players] }));
  assert.ok('error' in engine.create({ ...input, players: [input.players[0], input.players[0]] }));
  const state = grid();
  assert.equal(engine.settle(state), null);
  assert.deepEqual(engine.parse(JSON.parse(JSON.stringify(state))), state);
  assert.equal(engine.parse({ ...state, drivers: {} }), null);
  assert.ok('error' in engine.act(state, 'guest', { type: 'ready' }, 11_000));
  const first = accepted(engine.act(state, 'a', { type: 'ready' }, 11_000));
  assert.equal(first.startAt, null);
  assert.equal(state.drivers.a.ready, false);
  assert.ok('error' in move(first, 'a', '0'.repeat(HZ), 12_000));
  const race = ready();
  assert.equal(race.startAt, 16_000);
  assert.equal(race.deadline, 119_000);
  assert.ok('error' in move(race, 'b', '0'.repeat(HZ), 15_999));
  assert.equal(engine.progressed(race), false);
  assert.equal(accepted(engine.remove(race, 'b', 14_000)).forfeited, null);
  const missed = accepted(engine.advance(first, first.deadline));
  assert.equal(missed.startAt, null);
  assert.deepEqual(engine.settle(missed), { scores: { a: 0, b: 0 }, winners: [] });
});

test('server simulates bounded, consecutive controls and ignores claimed results', () => {
  const race = ready(), now = race.startAt! + 1000;
  const controls = NITRO.toString(16) + RIGHT.toString(16).repeat(HZ - 1);
  const split = { type: 'drive', from: 0, startAt: race.startAt, inputs: controls };
  for (const inputs of ['', 'x', '0'.repeat(HZ) + '\n', '0'.repeat(HZ + 1), '0'.repeat(MAX_BATCH + 1)]) {
    assert.ok('error' in move(race, 'a', inputs, now));
  }
  assert.ok('error' in engine.act(race, 'a', { ...split, startAt: 10 }, now));
  assert.ok('error' in engine.act(race, 'a', { type: 'finish', ms: 123 }, now));
  const next = accepted(engine.act(race, 'a', { ...split, finish: 3, ms: 3, version: 1 }, now));
  assert.ok('error' in engine.act(next, 'a', split, now + 1000));
  assert.equal(race.drivers.a.ticks, 0);
  assert.equal(next.drivers.a.ticks, HZ);
  const expected = car();
  Array.from(controls, (mask, tick) => drive(expected, parseInt(mask, 16), tick));
  assert.deepEqual(next.drivers.a.car, expected);
  assert.equal(next.drivers.a.car.finish, null);
  assert.equal(next.drivers.b.car.distance, 0);
  assert.equal(engine.progressed(next), true);
  const left = accepted(engine.remove(next, 'a', now + 1));
  assert.deepEqual(engine.settle(left), { scores: { a: 0, b: 1 }, winners: ['b'] });
});

test('a lost connection brakes through elapsed time, never admits a late replay', () => {
  const state = ready(), now = state.startAt! + 9000;
  assert.ok('error' in move(state, 'a', '0'.repeat(HZ), now));
  const next = accepted(engine.act(state, 'a', { type: 'rejoin', startAt: state.startAt, from: 0 }, now));
  assert.equal(next.drivers.a.ticks, 9 * HZ);
  assert.equal(next.drivers.a.car.distance, 0);
  assert.equal(next.drivers.a.car.braking, true);
  const resuming = accepted(move(next, 'a', '0'.repeat(HZ), now + 1000));
  assert.ok(resuming.drivers.a.car.speed > 0);
  const expired = accepted(move(resuming, 'b', '0'.repeat(HZ), state.deadline));
  assert.deepEqual(engine.settle(expired), { scores: { a: 0, b: 0 }, winners: [] });
});

// Extend complete races through the same wire interface used on the track.
function run(brakeSeconds: number | null) {
  let state = ready();
  const cars = [car(), car()];
  for (let second = 0; second < MAX_TICKS / HZ && !state.ended; second++) {
    for (const [i, id] of ['a', 'b'].entries()) {
      if (cars[i].finish !== null || (i && brakeSeconds === null)) continue;
      const control = i && second < brakeSeconds! ? BRAKE : 0;
      let packet = '';
      for (let frame = 0; frame < HZ && !cars[i].finish; frame++) {
        drive(cars[i], control, second * HZ + frame);
        packet += control.toString(16);
      }
      const now = state.startAt! + (second + 1) * 1000;
      if (cars[i].finish) assert.ok('error' in move(state, id, packet + '0', now + 50));
      state = accepted(move(state, id, packet, now));
      assert.deepEqual(state.drivers[id].car, cars[i]);
    }
  }
  return state;
}
test('first finish waits for the other car, exact ties share the win and DNFs earn zero', () => {
  const tied = run(0);
  assert.deepEqual(engine.settle(tied), { scores: { a: 2, b: 2 }, winners: ['a', 'b'] });
  assert.deepEqual(engine.advance(tied, tied.deadline), { changed: false, state: tied });
  const chase = run(3);
  assert.equal(chase.drivers.b.car.finish! - chase.drivers.a.car.finish!, 3000);
  assert.deepEqual(engine.settle(chase), { scores: { a: 2, b: 1 }, winners: ['a'] });
  const waiting = run(null);
  assert.equal(engine.settle(waiting), null);
  const expired = accepted(engine.advance(waiting, waiting.deadline));
  assert.deepEqual(engine.settle(expired), { scores: { a: 2, b: 0 }, winners: ['a'] });
  const leaving = accepted(engine.remove(waiting, 'a', waiting.deadline));
  assert.deepEqual(engine.settle(leaving), engine.settle(expired));
});

test('network driver rejoins mid-race, tolerates lost packets, and never changes verified rival data', async () => {
  let now = 15_000;
  let state = ready();
  let delivered = false;
  const me = car(), rival = car(6);
  let tick = networkRace(me, rival);
  const net: Network = {
    userId: 'a', rival: 'b', leaving: false, busy: false, seconds: 0, error: null, view: state,
    send: async payload => {
      assert.ok(JSON.stringify({ action: 'move', move: payload }).length < 1024);
      if (!delivered) { delivered = true; return false; }
      state = accepted(engine.act(state, 'a', payload, now));
      return true;
    },
  };
  for (; now < 100_000 && !state.drivers.a.car.finish; now += 50) {
    if (now === 28_000) tick = networkRace(me, rival);
    net.view = engine.view(state, 'a', now) as RacingView;
    tick(net, now, () => 0);
    assert.equal(state.drivers.b.car.id, 0);
    await Promise.resolve();
  }
  assert.ok(state.drivers.a.car.finish);
  assert.deepEqual(state.drivers.a.car, me);
  assert.equal(state.drivers.b.car.distance, 0);
});

test('slow frames coast without inventing braking or extending a previous tap', async () => {
  const control = car();
  for (let i = 0; i < MAX_TICKS && !control.finish; i++) drive(control, 0, i);
  const me = car(), tick = networkRace(me, car(6));
  let state = ready(), now = state.startAt!;
  const net: Network = {
    userId: 'b', rival: 'a', leaving: false, busy: false, seconds: 0, error: null, view: state,
    send: async payload => {
      state = accepted(engine.act(state, 'b', payload, now));
      return true;
    },
  };
  // Roughly one frame every two seconds through the full race.
  for (; now < 110_000 && !state.drivers.b.car.finish; now += 1940) {
    net.view = engine.view(state, 'b', now) as RacingView;
    tick(net, now, () => 0);
    await Promise.resolve();
  }
  assert.equal(state.drivers.b.car.finish, control.finish);
  assert.equal(me.finish, control.finish);
  const tapCar = car(), stalledTick = networkRace(tapCar, car(6));
  const other = ready();
  let pressed = true;
  const controls = () => {
    if (!pressed) return 0;
    pressed = false;
    return RIGHT;
  };
  const expected = car();
  for (let i = 0; i < 2 * HZ; i++) drive(expected, i === HZ * 1.5 ? RIGHT : 0, i);
  stalledTick({ ...net, busy: true, view: engine.view(other, 'b', other.startAt! + 2000) as RacingView }, 0, controls);
  assert.deepEqual(tapCar, expected);
});

test('two drivers can both reach the time limit without a winner or points', () => {
  let state = ready();
  for (let i = 1; i <= MAX_TICKS / HZ; i++) {
    for (const id of ['a', 'b']) {
      state = accepted(move(state, id, BRAKE.toString(16).repeat(HZ), state.startAt! + i * 1000));
    }
  }
  assert.equal(state.ended, true);
  assert.deepEqual(engine.settle(state), { scores: { a: 0, b: 0 }, winners: [] });
});
