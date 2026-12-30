import test from 'node:test';
import assert from 'node:assert/strict';
import type { LiveUpdate } from '../src/lib/live/types';
import { BRAKE, car, drive, drivePair, encounter, gridCar, HZ, LEFT, MAX_TICKS, NITRO, RIGHT, ROAD, TRACK, pads } from '../src/lib/racing/engine';
import { MAX_BATCH, received, racingEngine as engine, type RacingView } from '../src/lib/racing/live';
import { controlsPacket, networkRace, type Network } from '../src/components/racing/networkRace';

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
  return engine.act(state, id, { type: 'drive', from: received(state.drivers[id]), startAt: state.startAt, inputs }, now);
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
  assert.equal(race.deadline, 201_000);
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
  assert.equal(next.drivers.a.ticks, 0);
  assert.equal(received(next.drivers.a), HZ);
  const inSync = accepted(move(next,'b','0'.repeat(HZ),now));
  assert.equal(inSync.drivers.a.ticks,HZ);
  const expected = gridCar(0), opponent = gridCar(1);
  Array.from(controls,(mask,tick) => drivePair(expected,opponent,parseInt(mask,16),0,tick));
  assert.deepEqual(inSync.drivers.a.car, expected);
  assert.deepEqual(inSync.drivers.b.car, opponent);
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
  assert.equal(received(next.drivers.a), 9 * HZ);
  assert.equal(next.drivers.a.ticks, HZ);
  assert.equal(next.drivers.b.ticks, HZ);
  assert.equal(next.drivers.a.pending?.length, MAX_BATCH);
  assert.deepEqual(engine.parse(next),next);
  assert.equal(next.drivers.a.car.distance, 0);
  assert.equal(next.drivers.a.car.braking, true);
  const resuming = accepted(move(next, 'a', '0'.repeat(HZ), now + 1000));
  const both = accepted(move(resuming,'b','0'.repeat(MAX_BATCH),now+1000));
  assert.ok(both.drivers.a.car.speed > 0);
  assert.ok(both.drivers.b.car.speed > 0);
  const expired = accepted(move(both, 'b', '0'.repeat(HZ), state.deadline));
  assert.deepEqual(engine.settle(expired), { scores: { a: 0, b: 0 }, winners: [] });
});

// Extend complete races through the same wire interface used on the track.
function run(brakeSeconds: number | null, reverse = false) {
  let state = ready();
  const order = reverse ? ['b','a'] : ['a','b'];
  for (let second = 0; second < MAX_TICKS / HZ && !state.ended; second++) {
    for (const id of order) {
      if (state.drivers[id].car.finish !== null || (id === 'b' && brakeSeconds === null)) continue;
      const control = id === 'b' && second < brakeSeconds! ? BRAKE : 0;
      state = accepted(move(state,id,control.toString(16).repeat(HZ),state.startAt!+(second+1)*1000));
      assert.ok(engine.parse(state));
      if (state.ended) break;
    }
  }
  return state;
}
test('both input arrival orders produce identical finishes, saved times survive disconnection and expiry', () => {
  const chase = run(3);
  assert.deepEqual(run(3,true).drivers,chase.drivers);
  assert.equal(chase.drivers.a.car.distance, TRACK);
  assert.ok(chase.drivers.b.car.finish! > chase.drivers.a.car.finish!);
  assert.deepEqual(engine.settle(chase), { scores: { a: 2, b: 1 }, winners: ['a'] });
  assert.deepEqual(engine.advance(chase, chase.deadline), { changed: false, state: chase });
  const waiting = run(null);
  assert.equal(engine.settle(waiting), null);
  assert.ok(waiting.drivers.a.car.finish);
  assert.ok('error' in engine.remove(waiting,'a',waiting.deadline-1));
  const expired = accepted(engine.advance(waiting, waiting.deadline));
  assert.deepEqual(engine.settle(expired), { scores: { a: 2, b: 0 }, winners: ['a'] });
  const leaving = accepted(engine.remove(waiting, 'a', waiting.deadline));
  assert.deepEqual(engine.settle(leaving), engine.settle(expired));
});

test('a synchronous crossing is a dead heat, with no post-finish ticks even when packets go beyond the line', () => {
  let race = ready();
  for (const d of Object.values(race.drivers)) Object.assign(d.car,{distance:TRACK-1,speed:65});
  race = accepted(move(race,'b','0'.repeat(12),17000));
  race = accepted(move(race,'a','0'.repeat(10),17000));
  assert.deepEqual(engine.settle(race), { scores:{a:2,b:2}, winners:['a','b'] });
  assert.equal(race.drivers.b.ticks,1);
  assert.equal(received(race.drivers.a),1);
  assert.equal(race.drivers.a.car.finish,15);
});

test('drafting adds speed and charge, rear contact slows the follower, and a clean overtake is possible', () => {
  const front = {...car(),distance:40,speed:65};
  const follow = {...car(),distance:28,speed:65,charge:0};
  const alone = {...follow};
  assert.equal(encounter(follow,front),'draft');
  for (let t=0;t<15;t++) {
    drivePair(follow,front,0,0,t);
    drive(alone,0,t);
  }
  assert.ok(follow.speed > alone.speed && follow.charge > alone.charge);
  front.speed = 30;
  front.distance = follow.distance+5;
  drivePair(front,follow,0,0,15);
  assert.equal(encounter(front,follow),'contact');
  assert.ok(front.distance-follow.distance >= 4.549);
  assert.ok(follow.speed < front.speed);
  follow.x = .42;
  for (let t=16;t<45;t++) drivePair(front,follow,BRAKE,0,t);
  assert.ok(follow.distance > front.distance);
});

test('separate grid slots, physical side contact and barriers keep both cars in bounds', () => {
  const a = gridCar(0), b = gridCar(1);
  assert.equal(encounter(a,b),'alongside');
  assert.ok((b.x-a.x)*ROAD > 4);
  let hits = 0;
  for (let i=0;i<180;i++) {
    drivePair(a,b,RIGHT,i<110?LEFT:RIGHT,i);
    if (encounter(a,b)==='contact') hits++;
    if (Math.abs(a.distance-b.distance)<4.55) assert.ok((b.x-a.x)*ROAD >= 2.119);
    assert.ok(Math.max(Math.abs(a.x),Math.abs(b.x)) <= 1.32);
  }
  assert.ok(hits > 0);
});

test('old short-course rooms finish using their original handling and length', () => {
  let race = ready();
  delete race.circuit;
  for (const d of Object.values(race.drivers)) d.car=car();
  for (let second=1;second<=63;second++) {
    for (const id of ['a','b']) race=accepted(move(race,id,'0'.repeat(HZ),16000+second*1000));
  }
  assert.deepEqual(engine.parse(race),race);
  assert.equal(race.drivers.a.car.finish,62813);
  assert.equal(race.drivers.a.car.distance,2400);
  assert.equal(race.ended,true);
});

test('stale broadcasts, wrong seats, malformed controls and hints from other races are ignored', () => {
  const valid={start:16000,seat:1,from:100,keys:'2008'};
  assert.deepEqual(controlsPacket(valid,16000,0,110),{from:100,keys:'2008'});
  for (const bad of [{seat:0},{start:15999},{from:0},{from:151},{keys:'20x'},{keys:'0'.repeat(16)}])
    assert.equal(controlsPacket({...valid,...bad},16000,0,110),null);
});

test('pad awards wait for the resolved crossing, and older v3 rooms race without awards', () => {
  const {at,x}=pads[0];
  const front={...car(),distance:at+4.45,x};
  const rear={...car(),distance:at-.3,x,speed:60};
  drivePair(front,rear,BRAKE,0,0);
  assert.ok(rear.distance<at);
  assert.equal(rear.pads,0);
  for (const version of [3,4] as const) {
    let race=ready();
    race.circuit=version;
    Object.assign(race.drivers.a.car,{x,distance:at-1,speed:60});
    if (version===3) {
      for (const d of Object.values(race.drivers)) for (const k of ['pads','chain','longest','rush'] as const) delete d.car[k];
    }
    assert.ok(engine.parse(race));
    race=accepted(move(race,'b','0'.repeat(9),17000));
    race=accepted(move(race,'a','0'.repeat(9),17000));
    assert.equal(race.drivers.a.car.pads, version===4 ? 1 : undefined);
    assert.ok(engine.parse(JSON.parse(JSON.stringify(race))));
  }
});

test('an unconfirmed crossing stays provisional after a reload and a missing rival stops being predicted at speed', () => {
  const state=ready();
  const net:Network={userId:'a',rival:'b',leaving:false,busy:true,seconds:0,error:null,view:state,send:async()=>false};
  const me=car(),peer=car(6);
  Object.assign(state.drivers.b.car,{distance:TRACK-1,speed:65});
  const client=networkRace(me,peer);
  net.view=engine.view(state,'a',state.startAt!+500) as RacingView;
  client(net,0,()=>0);
  assert.equal(peer.finish,null);
  Object.assign(state.drivers.b.car,{distance:500,speed:60});
  const rejoin=networkRace(me,peer);
  net.view=engine.view(state,'a',state.startAt!+8100) as RacingView;
  assert.equal(rejoin(net,0,()=>0).peerMissing,true);
  assert.equal(peer.speed,0);
  assert.ok(peer.distance<600);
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
  for (; now < state.deadline && !state.drivers.a.car.finish; now += 50) {
    if (now === 28_000) tick = networkRace(me, rival);
    net.view = engine.view(state, 'a', now) as RacingView;
    tick(net, now, () => 0);
    assert.equal(state.drivers.b.car.id, 0);
    await Promise.resolve();
  }
  assert.ok(state.drivers.a.car.finish);
  assert.equal(state.drivers.a.car.finish,me.finish);
  assert.equal(state.drivers.a.car.distance,TRACK);
  assert.equal(state.drivers.b.car.distance, 0);
});

test('slow frames coast without inventing braking or extending a previous tap', async () => {
  const control = gridCar(1);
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
  for (; now < state.deadline && !state.drivers.b.car.finish; now += 1940) {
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
  const expected = gridCar(1);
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

test('rival moves between one-second checkpoints, even with delayed steering and dropped hints', () => {
  const me=car(), peer=car(6);
  const client=networkRace(me,peer);
  let state=ready();
  const net: Network={
    userId:'a',rival:'b',leaving:false,busy:true,seconds:0,error:null,view:state,send:async()=>false,
  };
  const controls = Array.from({length:12*HZ},(_,i) =>
    (i>=80 && i<99 ? BRAKE : i>=143 && i<150 ? LEFT : i>=193 && i<198 ? RIGHT : 0).toString(16)).join('');
  const hz=60;
  let moving=0, maxStep=0, maxSide=0;
  for (let i=0;i<=12*hz;i++) {
    const now=state.startAt!+i*1000/hz;
    if (i>0 && i%hz===0) {
      const first=(i/hz-1)*HZ;
      state=accepted(move(state,'a','0'.repeat(HZ),now));
      state=accepted(move(state,'b',controls.slice(first,first+HZ),now));
      net.view=engine.view(state,'a',now) as RacingView;
    }
    // 100 ms of latency, one in three hints lost and a 2 s blackout.
    const tail=Math.floor(i/2)-3;
    if (tail>=12 && i%8===0 && i%24 && (i<7*hz || i>=9*hz)) {
      client.receive({seat:1,start:state.startAt,from:tail-12,keys:controls.slice(tail-12,tail)});
    }
    const before={...peer};
    client(net,now,()=>0);
    if (i>hz) {
      const step=peer.distance-before.distance;
      maxStep=Math.max(maxStep,Math.abs(step));
      maxSide=Math.max(maxSide,Math.abs(peer.x-before.x)*ROAD);
      if (step>0) moving++;
    }
  }
  assert.ok(moving>10*hz, 'The rival froze between checkpoints');
  assert.ok(maxStep<2 && maxSide<.36, 'The rival snapped to a new position');
  assert.ok(Math.abs(peer.distance-state.drivers.b.car.distance)<2);
  console.log('Rival motion at 60 Hz', { moving, maxStep, maxSide });
});
