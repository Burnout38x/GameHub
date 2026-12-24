import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chainTurnCount } from '@/lib/game-utils';
import { ENGINES } from '@/lib/live/registry';
import type { LiveBase, LiveType } from '@/lib/live/types';
import { finalCardResolved, resolvedLiveResult } from '@/lib/server/exit-results';

const players = [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Bola' }];

function start(type: LiveType, setup = {}) {
  const engine = ENGINES[type];
  const state = engine.create({
    players, setup: engine.parseSetup(setup), mode: 'classic', rounds: 6, seconds: 20,
    difficulty: 'mixed', seed: 42, now: 0,
  });
  assert.ok(!('error' in state));
  return state;
}

function resolve<T extends LiveBase>(state: T) {
  return resolvedLiveResult({ engine: ENGINES[state.kind], state });
}

test('The last revealed card settles with the original roster, including rooms without opening scores', () => {
  const room = { status: 'playing', round_phase: 'revealed', current_round: 4, total_rounds: 5 } as const;
  for (const type of ['quiz', 'prompt', 'predict'] as const) {
    assert.equal(finalCardResolved(type, room), true);
    assert.equal(finalCardResolved(type, { ...room, round_phase: 'answering' }), false);
    assert.equal(finalCardResolved(type, { ...room, current_round: 3 }), false);
    assert.equal(finalCardResolved(type, { ...room, status: 'finished' }), false);
  }
  for (const type of ['chain', 'memory', 'rule', 'code', 'guess', 'battle', 'market'] as const)
    assert.equal(finalCardResolved(type, room), false);
});

test('A last Brain Bowl reveal keeps the actual winner before the display interval expires', () => {
  const state = start('bowl');
  const reveal = {
    ...state, phase: 'reveal', index: ENGINES.bowl.rounds(state) - 1,
    standings: [{ id: 'a', points: 200, correct: 2 }, { id: 'b', points: 100, correct: 1 }],
  };
  assert.equal(resolve({ ...reveal, phase: 'question' }), null);
  assert.equal(resolve({ ...reveal, index: 0 }), null);
  const result = resolve(reveal);
  assert.ok(result?.ended);
  assert.equal(result.version, state.version + 1);
  assert.deepEqual(result.players, players);
  assert.deepEqual(ENGINES.bowl.settle(result), { winners: ['a'], scores: { a: 2, b: 1 } });
});

test('Whot leaves preserve a completed series including early clinches, never an unfinished hand', () => {
  const state = start('whot');
  const between = { ...state, hands: 3, handNo: 2, phase: 'between', wins: { a: 2, b: 0 } };
  assert.equal(resolve({ ...between, phase: 'play' }), null);
  assert.equal(resolve({ ...between, wins: { a: 1, b: 1 } }), null);
  const early = resolve(between);
  assert.ok(early?.ended);
  assert.deepEqual(ENGINES.whot.settle(early), { scores: { a: 2, b: 0 }, winners: ['a'] });
  const last = resolve({ ...between, handNo: 3, wins: { a: 1, b: 2 } });
  assert.ok(last?.ended);
  assert.deepEqual(ENGINES.whot.settle(last)?.winners, ['b']);
});

test('Only the last competitive Which of Us reveal resolves on exit, with no change to cooperative exits', () => {
  const state = start('duet', { mode: 'predict' });
  const reveal = { ...state, phase: 'reveal', index: 5, summary: { hits: [1, 4], answered: 6 } };
  assert.equal(resolve({ ...reveal, phase: 'pick' }), null);
  assert.equal(resolve({ ...reveal, index: 4 }), null);
  assert.equal(resolve({ ...reveal, mode: 'sync' }), null);
  assert.equal(resolve(start('postcard')), null);
  const result = resolve(reveal);
  assert.ok(result?.ended);
  assert.equal(result.version, state.version + 1);
  assert.deepEqual(ENGINES.duet.settle(result), { scores: { a: 1, b: 4 }, winners: ['b'] });
});

test('Word Chain starts with equal turns at every supported table size and fits the existing cap', () => {
  assert.equal(chainTurnCount(12, 1), 12);
  assert.equal(chainTurnCount(12, 5), 15);
  assert.equal(chainTurnCount(1, 3), 3);
  assert.equal(chainTurnCount(60, 7), 56);
  for (let seats = 2; seats <= 10; seats++) {
    for (let requested = 1; requested <= 60; requested++) {
      const turns = chainTurnCount(requested, seats);
      assert.equal(turns % seats, 0);
      assert.ok(turns <= 60 && turns >= seats);
      assert.ok(Math.abs(turns - requested) < seats);
      if (requested <= 30) assert.ok(turns >= requested);
      assert.equal(chainTurnCount(turns, seats), turns, 'same-size rematches preserve their length');
    }
  }
});
