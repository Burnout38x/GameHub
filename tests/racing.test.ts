import test from 'node:test';
import assert from 'node:assert/strict';
import { bend, car, drive, encodeRun, decodeRun, HZ, MAX_TICKS, NITRO, RIGHT, LEFT, BRAKE, position, startingGrid, paceCar, TRACK } from '../src/lib/racing/engine';

function race(guide: boolean, nitro: boolean) {
  const me = car();
  const rivals = startingGrid(false);
  const inputs = [];
  for (let i = 0; i < MAX_TICKS && !me.finish; i++) {
    const correction = bend(me.distance + 15) * .8 - me.x * 3 - me.steer;
    const input = (guide ? correction > .15 ? RIGHT : correction < -.15 ? LEFT : 0 : 0) |
      (nitro && me.charge === 100 && me.speed >= 60 && Math.abs(bend(me.distance)) < .3 ? NITRO : 0);
    inputs.push(input);
    drive(me, input, i);
    rivals.forEach(c => paceCar(c, i));
  }
  return { inputs, me, rank: position(me, rivals) };
}
test('Eko Circuit rewards cornering and boost timing. A clean run can win from last', () => {
  const free = race(false, false), steady = race(true, false), fast = race(true, true);
  assert.equal(free.rank, 6);
  assert.ok(steady.me.finish! < free.me.finish!);
  assert.ok(fast.me.finish! < steady.me.finish!);
  assert.equal(fast.rank, 1);
  assert.equal(fast.me.distance, TRACK);
  assert.ok(fast.me.finish! >= TRACK * 1000 / 82);
  assert.equal(position(fast.me, [{ ...fast.me }]), 1);
});
test('Shared race replays exactly and rejects invalid, incomplete or extended challenges', () => {
  const { inputs, me } = race(true, true);
  const hash = encodeRun(inputs);
  assert.deepEqual(decodeRun(hash), { inputs, ms: me.finish });
  assert.equal(startingGrid(true)[0].id, 6);
  for (const invalid of ['', '#eko1-!', '#eko1-a', '#eko1-' + 'B'.repeat(4001), encodeRun([BRAKE]), encodeRun([...inputs, 0])]) {
    assert.equal(decodeRun(invalid), null);
  }
});
test('Braking cancels boosts, shoulders lose speed, held steering stays in bounds', () => {
  const me = car();
  for (let t = 0; t < HZ * 12; t++) {
    drive(me, t < 8 * HZ ? 0 : LEFT, t);
    assert.ok(Math.abs(me.x) <= 1.32);
  }
  assert.ok(me.speed <= 27);
  me.x = 0;
  drive(me, NITRO, 360);
  assert.ok(me.boost > 0);
  drive(me, BRAKE, 361);
  assert.equal(me.boost, 0);
  assert.equal(bend(425), bend(425 + TRACK));
});

test('Holding nitro cannot trigger a second boost without a fresh press', () => {
  const me = car();
  drive(me, NITRO, 0);
  assert.ok(me.boost > 0);
  me.boost = 0;
  me.charge = 100;
  drive(me, NITRO, 1);
  assert.equal(me.boost, 0);
  drive(me, 0, 2);
  drive(me, NITRO, 3);
  assert.ok(me.boost > 0);
});
