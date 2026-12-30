import './dom-environment';
import './css-modules';
import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Bank from '../src/components/bank/Bank';
import { bankEngine as game } from '../src/lib/bank/engine';
import type { BankView } from '../src/lib/bank/types';

test('Bank Shot playback fences delayed polls, never resubmits a replay and shows the final shot before results', async (t) => {
  Object.assign(window, { matchMedia: () => ({ matches: false }) });
  Object.assign(globalThis, { requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} });
  t.after(cleanup);
  const initial = game.create({
    players: [
      { id: 'a', name: 'Ade' },
      { id: 'b', name: 'Bola' },
    ],
    difficulty: 'mixed',
    mode: 'classic',
    setup: {},
    seed: 1,
    seconds: null,
    rounds: 6,
    now: 0,
  });
  if ('error' in initial) assert.fail(initial.error);
  let server: BankView = initial;
  let posted = 0,
    completed = 0;
  function advance(id: string, move: unknown) {
    const result = game.act(server, id, move, 0);
    if ('error' in result) assert.fail(result.error);
    server = result.state;
  }
  t.mock.method(globalThis, 'fetch', async (url: string, request: RequestInit) => {
    assert.equal(url, '/api/rooms/ABC123/live');
    posted++;
    advance('a', JSON.parse(String(request.body)).move);
    return Response.json({ view: server });
  });
  const board = (view: BankView) =>
    createElement(Bank, {
      code: 'ABC123',
      view,
      userId: 'a',
      refresh: () => {},
      onComplete: () => {
        completed++;
      },
    });
  const ui = render(board(initial));
  const button = (name: string) => ui.getByRole('button', { name });
  const phase = () => ui.container.querySelector('section')!.dataset.bankPhase;
  assert.equal(phase(), 'aim');
  fireEvent.change(ui.getByLabelText('Power'), { target: { value: '49' } });
  await act(async () => {
    fireEvent.click(button('Shoot'));
  });
  assert.equal(server.shots[0].points, 5);
  assert.equal(phase(), 'replay');
  fireEvent.click(button('Skip replay'));
  ui.rerender(board(initial));
  assert.equal(phase(), 'waiting');
  assert.equal(ui.queryByRole('button', { name: 'Shoot' }), null);
  for (let turn = 1; turn < 6; turn++) {
    advance(turn % 2 ? 'b' : 'a', { type: 'shoot', turn, angle: 5, power: 47 });
    ui.rerender(board(server));
    assert.equal(phase(), 'replay');
    assert.equal(completed, 0);
    fireEvent.click(button('Skip replay'));
    if (turn === 1) {
      assert.equal(phase(), 'aim');
      fireEvent.change(ui.getByLabelText('Angle'), { target: { value: '22' } });
      fireEvent.click(button('Replay'));
      assert.equal(phase(), 'replay');
      fireEvent.click(button('Skip replay'));
      assert.equal((ui.getByLabelText('Angle') as HTMLInputElement).value, '22');
    }
  }
  assert.equal(posted, 1);
  assert.equal(completed, 1);
  assert.equal(phase(), 'done');
});
