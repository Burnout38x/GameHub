import test from 'node:test';
import assert from 'node:assert/strict';
import { whotSeriesOver } from '../src/lib/whot/view';
import { whotEngine, type WhotState } from '../src/lib/whot/engine';

test('Whot stops only after the last hand or when no rival can draw level', () => {
  assert.equal(whotSeriesOver([2, 1], 2, 3), false, 'a shared tender keeps the series alive');
  assert.equal(whotSeriesOver([2, 2, 0], 2, 3), false);
  assert.equal(whotSeriesOver([1, 2, 3], 4, 5), false);
  assert.equal(whotSeriesOver([2, 2], 3, 3), true);
  assert.equal(whotSeriesOver([2, 0], 2, 3), true);
  assert.equal(whotSeriesOver([1, 3, 0], 4, 5), true);
});

test('Online Whot deals the deciding hand after a shared tender and a solo win', () => {
  const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
  const state = whotEngine.create({ players, setup: {}, difficulty: 'mixed', mode: 'classic', rounds: 3, seconds: 30, seed: 11, now: 0 }) as WhotState;
  const update = whotEngine.advance({ ...state, phase: 'between', handNo: 2, wins: { a: 2, b: 1 } }, state.deadline);
  assert.ok(!('error' in update));
  assert.equal(update.state.handNo, 3);
  assert.equal(update.state.ended, false);
});
