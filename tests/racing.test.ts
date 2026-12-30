import test from 'node:test';
import assert from 'node:assert/strict';
import { bend, car, drive, encodeRun, decodeRun, HZ, MAX_TICKS, NITRO, RIGHT, LEFT, BRAKE, position, startingGrid, paceCar, TRACK, pads, nextPad } from '../src/lib/racing/engine';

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
  assert.match(hash, /^#eko4-/);
  assert.deepEqual(decodeRun(hash), { inputs, ms: me.finish, version: 4 });
  assert.equal(startingGrid(true)[0].id, 6);
  for (const invalid of ['', '#eko1-!', '#eko1-a', '#eko1-' + 'B'.repeat(4001), '#eko2-?', hash.replace('#eko4-', '#eko5-'),
    encodeRun([BRAKE]), encodeRun([...inputs, 0]), encodeRun(inputs.slice(0, -1))]) {
    assert.equal(decodeRun(invalid), null);
  }
});

test('a recorded v1 link keeps its original input sequence, time and head-to-head physics', () => {
  // Captured before the handling update. A shared start, simultaneous steer
  // and boost, then a tap of the brake and seven ticks of left steering.
  const link = '#eko1-OlAEAGHw' + '8PDw'.repeat(36) + '8HA';
  const run = decodeRun(link);
  assert.ok(run);
  assert.equal(run.version, 1);
  assert.equal(run.ms, 59543);
  assert.equal(run.inputs.length, 1787);
  assert.equal(encodeRun(run.inputs, run.version), link);
  const driver = car(), [ghost] = startingGrid(true);
  for (const [tick, input] of run.inputs.entries()) {
    drive(driver, input, tick, run.version);
    drive(ghost, input, tick, run.version);
    assert.equal(driver.distance, ghost.distance);
    assert.equal(driver.x, ghost.x);
  }
  assert.equal(driver.finish, run.ms);
  assert.equal(ghost.finish, run.ms);
  assert.equal(position(driver, [ghost]), 1);
});

test('v2 links retain the original 2.4 km finish while new recordings use the extended track', () => {
  const inputs = Array(1885).fill(0);
  assert.deepEqual(decodeRun(encodeRun(inputs,2)),{inputs,ms:62813,version:2});
  assert.equal(decodeRun(encodeRun(inputs,3)),null);
});

test('v3 runs still use the original course without pads or a time change', () => {
  const inputs = Array(3761).fill(0);
  assert.deepEqual(decodeRun(encodeRun(inputs,3)),{inputs,ms:125359,version:3});
  assert.equal(decodeRun(encodeRun(inputs,4)),null);
});

test('v4 ghost input is independent of the challenger and stops at the original finish', () => {
  const original = race(true, true);
  const run = decodeRun(encodeRun(original.inputs));
  assert.ok(run);
  const [ghost] = startingGrid(true);
  const challenger = car();
  for (const [tick, input] of run.inputs.entries()) {
    drive(challenger, tick % 2 ? LEFT : BRAKE, tick, run.version);
    drive(ghost, input, tick, run.version);
  }
  drive(ghost, BRAKE, run.inputs.length, run.version);
  assert.deepEqual(ghost, { ...original.me, id: 6 });
  assert.equal(position(challenger, [ghost]), 2);
});

test('the inside line awards one timed burst, a nitro refill and a streak that breaks on a miss', () => {
  const driver = car();
  assert.equal(pads.length,14);
  for (const [index,pad] of pads.entries()) {
    assert.equal(Math.sign(pad.x),Math.sign(bend(pad.at)));
    const hit = index !== 5;
    Object.assign(driver,{distance:pad.at-1,x:hit?pad.x:0,speed:50,charge:40,rush:0});
    drive(driver,0,index);
    assert.equal(driver.rush,hit ? HZ : 0);
    assert.equal(driver.pads, index < 5 ? index+1 : index);
    assert.equal(driver.chain,index < 5 ? index+1 : index-5);
    assert.equal(driver.charge>=60,hit);
  }
  assert.equal(driver.longest,8);
  drive(driver,BRAKE,100);
  assert.equal(driver.rush,0);
  assert.equal(driver.pads,13);
});

test('following the telegraphed line beats the pro field and replays exactly', () => {
  const me=car(), inputs:number[]=[];
  let steering=0;
  for(let i=0;i<MAX_TICKS&&!me.finish;i++){
    const pad=nextPad(me.distance);
    const target=pad && pad.at-me.distance<75 ? pad.x : 0;
    const correction=bend(me.distance+15)*.8+(target-me.x)*3-me.steer;
    if(i%5===0) steering=correction>.15 ? RIGHT : correction<-.15 ? LEFT : 0;
    const nitro=me.charge===100 && me.speed>=60 && Math.abs(bend(me.distance))<.3;
    const mask=steering | (nitro ? NITRO : 0);
    inputs.push(mask);
    drive(me,mask,i);
  }
  assert.ok(me.pads!>=10);
  assert.ok(me.finish! < race(true,true).me.finish!);
  assert.equal(decodeRun(encodeRun(inputs))?.ms,me.finish);
  let previous=Infinity;
  for(const level of ['rookie','sport','pro'] as const) {
    const rivals=startingGrid(false);
    for(let i=0;i<MAX_TICKS&&!rivals[0].finish;i++)rivals.forEach(c=>paceCar(c,i,level));
    assert.ok(rivals[0].finish! < previous);
    assert.ok(position(me,rivals)===1);
    previous=rivals[0].finish!;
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

test('a tap makes a small correction, a held turn builds smoothly, braking at rest cannot move sideways', () => {
  const tap = { ...car(), speed: 65 }, hold = { ...tap }, stopped = { ...car(), charge: 0 };
  for (let i = 0; i < HZ; i++) {
    drive(tap, i === 0 ? RIGHT : 0, i);
    drive(hold, i < 9 ? RIGHT : 0, i);
    drive(stopped, BRAKE | LEFT, i);
  }
  assert.ok(tap.x > .02 && tap.x < .1);
  assert.ok(hold.x > .4 && hold.x < .65);
  assert.ok(Math.abs(hold.lateral) < .01);
  assert.equal(stopped.x, 0);
  assert.equal(stopped.charge, 0);
  assert.equal(stopped.braking, true);
});

test('braking into the tight right bend reduces slip and restores steering authority', () => {
  const hot = { ...car(), distance: 1520, speed: 65 };
  const careful = { ...hot };
  for (let i = 0; i < 20; i++) {
    drive(hot, RIGHT, i);
    drive(careful, RIGHT | (i < 11 ? BRAKE : 0), i);
  }
  assert.ok(careful.speed < hot.speed);
  assert.ok(careful.slip < .15 && hot.slip > .4);
  assert.ok(careful.x > hot.x);
});

test('deep gravel costs more than touching the edge and a driver can steer back out', () => {
  const edge = { ...car(), speed: 65, x: 1.01 };
  const deep = { ...edge, x: 1.32 };
  for (let i = 0; i < HZ; i++) {
    drive(edge, NITRO, i);
    drive(deep, NITRO, i);
  }
  assert.equal(deep.boost, 0);
  assert.equal(deep.charge, 100);
  assert.ok(deep.speed < edge.speed - 10);
  for (let i = HZ; i < 2 * HZ; i++) drive(deep, deep.x > .3 ? LEFT : 0, i);
  assert.ok(Math.abs(deep.x) < .5);
});

test('a driver who makes corrections every 200 ms can beat the pack with well-timed boosts', () => {
  const me = car();
  const rivals = startingGrid(false);
  let steering = 0;
  for (let tick = 0; tick < MAX_TICKS && !me.finish; tick++) {
    if (tick % 6 === 0) {
      const correction = bend(me.distance + 15) * .8 - me.x * 3 - me.steer;
      steering = correction > .15 ? RIGHT : correction < -.15 ? LEFT : 0;
    }
    const exit = Math.abs(bend(me.distance)) < .5 && Math.abs(bend(me.distance + 69)) < .35;
    drive(me, steering | (me.charge === 100 && exit ? NITRO : 0), tick);
    rivals.forEach(c => paceCar(c, tick));
  }
  assert.ok(me.finish);
  assert.equal(position(me, rivals), 1);
  assert.ok(me.finish < race(true, false).me.finish!);
});

test('five opponents follow distinct continuous lines and finish without clipping through each other', () => {
  const racers = startingGrid(false);
  for (let tick = 0; tick < MAX_TICKS && racers.some(c => !c.finish); tick++) {
    for (const c of racers) {
      const { x, distance } = c;
      paceCar(c, tick);
      assert.ok(Math.abs(c.x) <= 1 && Math.abs(c.x - x) < .08);
      assert.ok(c.distance >= distance && c.distance <= distance + 82 / HZ + 1e-9);
    }
    for (const a of racers) for (const b of racers) {
      if (a.id >= b.id || a.finish || b.finish) continue;
      assert.ok(Math.abs(a.distance - b.distance) > 4.4 || Math.abs(a.x - b.x) > .32);
    }
  }
  const times = racers.map(c => c.finish);
  assert.ok(times.every(ms => ms && ms < MAX_TICKS / HZ * 1000));
  assert.equal(new Set(times).size, 5);
});
