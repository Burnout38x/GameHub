import './dom-environment';
import './css-modules';
import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Bank, { BankResults } from '../src/components/bank/Bank';
import BankSolo from '../src/components/bank/BankSolo';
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

test('a delayed ten-player update plays all missed shots before results, which include the full archive', (t) => {
  Object.assign(window, { matchMedia: () => ({ matches: false }) });
  Object.assign(globalThis, { requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} });
  t.after(cleanup);
  const initial = game.create({
    players: Array.from({ length: 10 }, (_, i) => ({ id: 'p' + i, name: 'Player ' + i })),
    difficulty: 'mixed', mode: 'classic', setup: {}, seed: 1, seconds: null, rounds: 14, now: 0,
  });
  if ('error' in initial) assert.fail(initial.error);
  let state: BankView = initial;
  let finished = 0;
  const play = () => {
    const turn = state.shots.length;
    const next = game.act(state, 'p' + (turn % 10), { type: 'shoot', turn, angle: 0, power: 49 }, turn);
    if ('error' in next) assert.fail(next.error);
    state = next.state;
  };
  const board = () => createElement(Bank, {
    code: 'TEN000', view: state, userId: 'p8', refresh: () => {}, onComplete: () => { finished++; },
  });
  for (let i = 0; i < 68; i++) play();
  const ui = render(board());
  const skip = () => fireEvent.click(ui.getByRole('button', { name: 'Skip replay' }));
  skip();
  assert.ok(ui.getByRole('button', { name: 'Shoot' }));
  assert.equal(ui.container.querySelectorAll('ol li').length, 10);
  play();
  play();
  ui.rerender(board());
  assert.ok(ui.getByText(/Shot 69\/70/));
  skip();
  assert.ok(ui.getByText(/Shot 70\/70/));
  assert.equal(finished, 0);
  skip();
  assert.equal(finished, 1);
  ui.rerender(createElement(BankResults, { view: state }));
  assert.equal(ui.getByRole('table').querySelectorAll('tbody tr').length, 10);
  assert.equal(ui.getAllByRole('option').length, 70);
  fireEvent.change(ui.getByLabelText('Choose a shot'), { target: { value: '9' } });
  fireEvent.click(ui.getByRole('button', { name: 'Replay shot' }));
  assert.ok(ui.getByText('Player 9 shoots'));
  skip();
  assert.equal((ui.getByLabelText('Choose a shot') as HTMLSelectElement).value, '9');
});

test('solo practice uses the real tables locally and can replay, rematch or change settings', (t) => {
  Object.assign(window, { matchMedia: () => ({ matches: false }) });
  Object.assign(globalThis, { requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} });
  t.after(cleanup);
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected online request'));
  const ui = render(createElement(BankSolo));
  const click = (name: string) => fireEvent.click(ui.getByRole('button', { name }));
  click('5 tables');
  click('Start practice');
  fireEvent.change(ui.getByLabelText('Power'), { target: { value: '49' } });
  for (let i = 1; i <= 5; i++) {
    click('Shoot');
    assert.ok(ui.getByText(new RegExp('Shot ' + i + '/5')));
    assert.equal(ui.queryByRole('table'), null);
    click('Skip replay');
  }
  const results = ui.getByRole('table');
  assert.equal(results.querySelectorAll('tbody tr').length, 5);
  assert.equal(results.querySelector('tbody td')?.textContent, '5');
  const best = results.querySelector('tfoot td')?.textContent;
  assert.equal(localStorage.getItem('gamehub:bank-shot-bay:best:5'), best);
  click('Replay shot');
  assert.ok(ui.getByText(/Shot 5\/5/));
  click('Skip replay');
  click('Play again');
  assert.ok(ui.getByText(/Shot 1\/5/));
  click('Exit practice');
  assert.ok(ui.getByText('Best score · ' + best));
  assert.equal(ui.getByRole('button', { name: '5 tables' }).getAttribute('aria-pressed'), 'true');
  assert.equal(fetch.mock.callCount(), 0);
});
