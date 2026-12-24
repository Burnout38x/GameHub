import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchVelocity, simulateShot } from '../src/lib/fortress/physics';
import { BEACON_BONUS, createLagoon, isCourse, isThrow, lagoonVelocity, throwBall, type Throw } from '../src/lib/lagoon/engine';

const courses = ['jetty', 'arches', 'spire'] as const;
const balls = ['stone', 'iron', 'bomb'] as const;
const aim: Throw = { angle: 35, power: 0.45, ammo: 'stone' };
const miss: Throw = { angle: 85, power: 0, ammo: 'stone' };

test('Lagoon accepts only known courses and playable angles, power and ammunition', () => {
  for (const course of courses) assert.equal(isCourse(course), true);
  for (const value of ['Jetty', 'bridge', null, 0, {}]) assert.equal(isCourse(value), false);
  assert.throws(() => createLagoon('bridge' as never), /course/);
  for (const ammo of balls) {
    assert.ok(isThrow({ angle: 5, power: 0, ammo }));
    assert.ok(isThrow({ angle: 85, power: 1, ammo }));
  }
  const match = createLagoon('jetty');
  for (const bad of [null, undefined, [], {}, { ...aim, ammo: 'cluster' }, { ...aim, ammo: 'toString' },
    ...[4, 86, Infinity, NaN, '35'].map(angle => ({ ...aim, angle })),
    ...[-0.01, 1.01, Infinity, NaN, '0.4'].map(power => ({ ...aim, power }))]) {
    assert.equal(isThrow(bad), false);
    assert.throws(() => throwBall(match, bad as Throw), /valid/);
  }
});

test('Each Lagoon course has three stable beacons and identical independent player worlds', () => {
  const layouts = new Set<string>();
  for (const course of courses) {
    const { worlds: [world, other] } = createLagoon(course);
    assert.deepEqual(world, other);
    assert.notEqual(world.bodies[0], other.bodies[0]);
    assert.notEqual(world.terrain, other.terrain);
    assert.ok(world.terrain.every((n, index) => index % 2 === 0 || n === 4));
    assert.equal(new Set(world.bodies.map(b => b.id)).size, world.bodies.length);
    assert.equal(world.bodies.filter(b => b.kind === 'royal').length, 3);
    const materials = world.bodies.filter(b => b.kind === 'block').map(b => b.material);
    assert.deepEqual(new Set(materials), new Set(['wood', 'glass', 'stone']));
    layouts.add(JSON.stringify(world.bodies));
    const settled = simulateShot(world, null, 0, { record: false, maxSeconds: 8 }).world;
    assert.equal(settled.bodies.length, world.bodies.length);
    for (const [index, body] of settled.bodies.entries()) {
      const start = world.bodies[index];
      assert.ok(Math.hypot(body.x - start.x, body.y - start.y) < 0.03);
    }
    assert.equal(throwBall(createLagoon(course), miss).points, 0, 'a clean miss earns nothing');
  }
  assert.equal(layouts.size, courses.length);
});

test('Lagoon guidance and replay use the same launch velocity, damage and beacon bonus', () => {
  for (const ammo of balls) {
    const input = { ...aim, ammo };
    assert.deepEqual(lagoonVelocity(input), launchVelocity(0, aim.angle, aim.power * 0.55));
    for (const course of courses) {
      const start = createLagoon(course);
      const baseline = structuredClone(start);
      const { match, replay, points } = throwBall(start, input);
      assert.deepEqual(start, baseline);
      assert.deepEqual(match.worlds[1], start.worlds[1]);
      assert.ok(replay.frames.length > 1);
      assert.deepEqual(replay.events[0], { f: 0, t: 'launch', x: 36, y: 9.8 });
      const kos = replay.events.filter(event => event.t === 'ko');
      assert.ok(kos.length >= 1, 'default aim hits a beacon');
      assert.equal(kos.length, 3 - match.worlds[0].bodies.filter(b => b.kind === 'royal').length);
      assert.equal(new Set(kos.map(e => e.id)).size, kos.length);
      assert.ok(kos.every(e => e.f < replay.frames.length));
      const physical = simulateShot(start.worlds[0], { ...input, power: input.power * 0.55, side: 0 }, 0, { record: false });
      assert.equal(points, physical.damage[1] + BEACON_BONUS * kos.length);
      assert.deepEqual(match.scores, [points, 0]);
    }
  }
});

test('A cleared pier returns only before its owner throws again and keeps used balls spent', () => {
  const start = createLagoon('jetty');
  const clear: Throw = { ammo: 'iron', angle: 22, power: 0.65 };
  const first = throwBall(start, clear);
  assert.equal(first.match.worlds[0].bodies.some(b => b.kind === 'royal'), false);
  const second = throwBall(first.match, miss);
  assert.deepEqual(second.match.worlds[0], start.worlds[0]);
  assert.equal(second.match.scores[0], first.points);
  assert.throws(() => throwBall(second.match, clear), /already used/);
  assert.doesNotThrow(() => throwBall(second.match, aim));
});

test('Lagoon alternates for exactly six throws, accepts different ball orders and rejects extra shots', () => {
  let match = createLagoon('arches');
  const order = ['stone', 'bomb', 'iron', 'stone', 'bomb', 'iron'] as const;
  for (const [turn, ammo] of order.entries()) {
    assert.equal(match.ended, false);
    assert.equal(match.turn, turn);
    assert.equal(match.seat, turn % 2);
    assert.equal(match.winner, null);
    match = throwBall(match, { ...(match.seat === 0 ? miss : aim), ammo }).match;
  }
  assert.deepEqual(match.used, [['stone', 'iron', 'bomb'], ['bomb', 'stone', 'iron']]);
  assert.equal(match.turn, 6);
  assert.equal(match.ended, true);
  assert.equal(match.scores[0], 0);
  assert.ok(match.scores[1] > 0);
  assert.equal(match.winner, 1);
  assert.throws(() => throwBall(match, aim), /over/);
});

test('Identical Lagoon throws share a draw, including after a serialized restore', () => {
  let match = createLagoon('spire');
  for (const ammo of balls) {
    match = throwBall(match, { ...aim, ammo }).match;
    const firstLanding = match.worlds[0];
    match = throwBall(JSON.parse(JSON.stringify(match)), { ...aim, ammo }).match;
    assert.deepEqual(firstLanding, match.worlds[1]);
    assert.equal(match.scores[0], match.scores[1]);
  }
  assert.ok(match.ended);
  assert.ok(match.scores[0] > 0);
  assert.equal(match.winner, null);
});
