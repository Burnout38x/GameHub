import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateShot } from '@/lib/fortress/physics';
import type { BodyState } from '@/lib/fortress/world';
import { createLagoon, throwBall, type Throw } from '@/lib/lagoon/engine';
import { SCENES, validSeries } from '@/lib/lagoon/series';
import { decodeChallenge, encodeChallenge, replayChallenge, type Challenge } from '@/lib/lagoon/challenge';

const tours = [[0,10,14,15,19,23], [3,11,12,16,20,21], [6,9,13,17,18,22]];
const birds = ['stone','iron','bomb'] as const;
const miss: Throw = { ammo: 'stone', angle: 85, power: 0 };
const heavy: Throw = { ammo: 'iron', angle: 22, power: .65 };
const ordinary: Throw = { ammo: 'stone', angle: 35, power: .45 };

function half(b: BodyState, axis: 'w' | 'h') {
  return b.kind === 'royal' ? b.r : b[axis] / 2;
}

test('All 15 forts get denser, stand on their own and award zero for a clean miss', () => {
  const unique = new Set<string>();
  const counts: number[][] = [[],[],[],[],[],[]];
  for (const series of tours) {
    let match = createLagoon(SCENES[series[0]].course, false, series);
    match.solo = true;
    for (const [i, id] of series.entries()) {
      const { name } = SCENES[id];
      const world = match.worlds[0];
      assert.deepEqual(match.worlds[1], world, name);
      const { bodies } = world;
      const pigs = bodies.filter(b => b.kind === 'royal');
      const blocks = bodies.filter(b => b.kind === 'block');
      counts[i].push(blocks.length);
      assert.equal(pigs.length, [3,4,4,5,5,6][i], name);
      const result = throwBall(match, { ...miss, ammo: birds[i%3] });
      assert.equal(result.points, 0, name);
      assert.equal(result.landed.bodies.length, bodies.length, name);
      match = result.match;
      if (!i) continue;
      unique.add(JSON.stringify(bodies));
      assert.deepEqual(new Set(blocks.map(b => b.material)), new Set(['glass','wood','stone']), name);
      const sheltered = pigs.filter(p => blocks.some(b => b.piece === 'beam' && b.y > p.y && Math.abs(b.x - p.x) < b.w/2));
      assert.ok(sheltered.length >= 2, name);
      const settled = simulateShot(world, null, 0, { record: false, maxSeconds: 8 }).world;
      assert.equal(settled.bodies.length, bodies.length, name);
      for (const [j,b] of bodies.entries()) {
        const rest = settled.bodies[j];
        assert.ok(Math.hypot(rest.x-b.x, rest.y-b.y) < .03, name + ' drifted');
        for (const a of bodies.slice(0,j)) {
          assert.ok(Math.abs(a.x-b.x) >= half(a,'w') + half(b,'w') ||
            Math.abs(a.y-b.y) >= half(a,'h') + half(b,'h'), name + ' overlaps');
        }
      }
    }
    assert.ok(match.ended);
  }
  assert.equal(unique.size, 15);
  for (let i=1; i<counts.length; i++) assert.ok(Math.min(...counts[i]) > Math.max(...counts[i-1]));
});

test('The default shot and a low heavy strike can damage every fort without clearing it', () => {
  for (const series of tours) {
    let match = createLagoon(SCENES[series[0]].course, false, series);
    for (const [i,id] of series.entries()) {
      if (i) {
        // Isolate the board from bird availability on the previous scenes.
        const fresh = { ...match, used: [[],[]] as typeof match.used };
        for (const aim of [ordinary, heavy]) {
          const { landed, points } = throwBall(fresh, aim);
          assert.ok(points > 0, SCENES[id].name);
          assert.ok(landed.bodies.some(b => b.kind === 'royal'), SCENES[id].name);
        }
      }
      for (let seat=0; seat<2; seat++) match = throwBall(match, { ...miss, ammo: birds[i%3] }).match;
    }
  }
});

test('v5 shares reproduce new forts and scores without changing old single courses or v4 tours', () => {
  const games: Challenge[] = [
    { course: 'arches', fortified: true, throws: [ordinary, heavy, heavy] },
    { course: 'spire', fortified: true, breeze: true, throws: [heavy, ordinary] },
    { course: 'jetty', series: [0,10,23], throws: [miss, miss, heavy, heavy, { ...ordinary, ammo:'bomb', abilityFrame:20 }] },
    { course: 'jetty', series: tours[0], breeze: true, throws: [] },
  ];
  for (const game of games) {
    const link = encodeChallenge(game);
    assert.match(link, /^#v5-[bc]-/);
    const decoded = decodeChallenge(link);
    assert.deepEqual(decoded, game);
    assert.deepEqual(replayChallenge(decoded!), replayChallenge(game));
  }
  const pigs = (link: string) => replayChallenge(decodeChallenge(link)!).match.worlds[0].bodies.filter(b => b.kind==='royal').length;
  assert.equal(pigs('#v1-s'),3);
  assert.equal(pigs('#v5-c-s'),6);
  assert.equal(pigs('#v5-c-a'),4);
  assert.equal(encodeChallenge(decodeChallenge('#v4-c-036')!), '#v4-c-036');
  for (const code of ['j','036','09n','0an0','0ao','0a6','0Ae','0aefj6','0aefjn-']) {
    assert.equal(decodeChallenge('#v5-c-'+code), null, code);
  }
  for (const bad of [[0,10,6],[0,13,23],[9,10,23],[0,10,14,15,4,23]]) assert.ok(!validSeries(bad));
});

test('A tailwind cannot roll a grounded bird across the pier to score', () => {
  const { match } = replayChallenge({
    course: 'arches', series: [5,9,23], breeze: true,
    throws: ['iron','iron','bomb','bomb'].map(ammo => ({ ...miss, ammo } as Throw)),
  });
  const { points, replay } = throwBall(match, miss);
  assert.equal(points, 0);
  assert.ok(replay.frames.length < replay.fps * 7);
});

test('Both single-course forts can be cleared with one legal flock in calm conditions', () => {
  const solutions: Record<'arches' | 'spire', Throw[]> = {
    arches: [
      { ammo: 'iron', angle: 10, power: .75 },
      { ammo: 'stone', angle: 14, power: .95 },
      { ammo: 'bomb', angle: 42, power: .65 },
    ],
    spire: [
      { ammo: 'iron', angle: 9, power: .80 },
      { ammo: 'stone', angle: 33, power: .65 },
      { ammo: 'bomb', angle: 67, power: .69, abilityFrame: 123 },
    ],
  };
  for (const course of ['arches', 'spire'] as const) {
    let match = createLagoon(course, false, undefined, true);
    match.solo = true;
    for (const move of solutions[course]) {
      const result = throwBall(match, move);
      assert.equal(result.replay.abilityFrame, move.abilityFrame);
      assert.equal(result.landed.bodies.some(b => b.kind === 'royal'), !result.match.ended);
      match = result.match;
    }
    assert.equal(match.ended, true);
    assert.deepEqual(match.used[0], ['iron','stone','bomb']);
    if (course === 'spire') assert.deepEqual(match.pointsByTurn, [793,454,623]);
  }
});
