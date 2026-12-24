import './dom-environment';
import './css-modules';
import React from 'react';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { whotEngine } from '../src/lib/whot/engine';
import type { WhotView } from '../src/lib/whot/view';
import { createMarketDay, MARKET_ROUNDS } from '../src/lib/market-day';
import WhotTable from '../src/components/whot/WhotTable';
import Lobby from '../src/components/room/Lobby';
import MarketPlay from '../src/components/room/MarketPlay';
import type { RoomBundle } from '../src/components/room/RoomClient';

afterEach(cleanup);
const players = [{ id: 'a', name: 'Sola' }, { id: 'b', name: 'Jade' }];

test('Whot keeps keyboard focus in the call dialog, returning to the card or hand on expiry', () => {
  const initial = whotEngine.create({ players, setup: {}, difficulty: 'mixed', mode: 'classic', rounds: 3, seconds: 30, seed: 48, now: 0 });
  if ('error' in initial) throw Error(initial.error);
  const table = whotEngine.view(initial, 'a', 0) as WhotView;
  table.seats[0].cards = [49, 0, 3, 5, 14];
  const show = (now: number) => <WhotTable table={table} now={now} busy={false} muted
    onToggleMute={() => {}} play={() => {}} onPlay={() => assert.fail('Should not play a card')} onDraw={() => {}} />;
  const page = render(show(1));
  const card = page.getByRole('button', { name: /Whot 20/ });
  fireEvent.click(card);
  const dialog = within(page.getByRole('dialog'));
  const first = dialog.getByRole('button', { name: 'Circle' });
  const last = dialog.getByRole('button', { name: /Keep my Whot/ });
  assert.equal(document.activeElement, first);
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
  assert.equal(document.activeElement, last);
  fireEvent.keyDown(last, { key: 'Tab' });
  assert.equal(document.activeElement, first);
  fireEvent.keyDown(first, { key: 'Escape' });
  assert.equal(document.activeElement, card);
  fireEvent.click(card);
  page.rerender(show(table.deadline));
  assert.equal(page.queryByRole('dialog'), null);
  assert.equal(document.activeElement, page.getByRole('group', { name: /Your hand/ }));
});

test('Market Day keeps ranked totals visible, with the finished board and ledger collapsed before the rematch', t => {
  t.after(() => { Reflect.deleteProperty(window, 'matchMedia'); });
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true }) });
  const state = createMarketDay(['a', 'b']);
  state.players[1].reputation = 1;
  state.round = MARKET_ROUNDS;
  state.phase = 'finished';
  const props = {
    room: { round_state: state }, userId: 'a',
    players: players.map(p => ({ profile_id: p.id, display_name: p.name })),
  } as unknown as RoomBundle;
  const page = render(<MarketPlay {...props} />);
  const result = within(page.getByRole('region', { name: 'Final market outcome' }));
  assert.ok(result.getByRole('heading', { name: 'Jade wins!' }));
  assert.match(result.getByRole('list').textContent!, /Jade5Sola \(you\)4/);
  assert.ok(result.getByText(/Your rank 2 of 2/));
  assert.ok(result.getByText(/1 point ahead/));
  assert.equal(page.queryByRole('region', { name: 'Turn actions' }), null);
  const summary = page.getByText(/Review the final board/);
  const details = summary.closest('details')!;
  assert.equal(details.open, false);
  fireEvent.click(summary);
  assert.ok(within(details).getByRole('region', { name: 'Market board' }));
  assert.ok(within(details).getByRole('region', { name: 'Prosperity breakdown' }));
  assert.ok(within(details).getByText('Market journal'));
});

test('Fortress lobby describes the shared design and the correct exit consequence for each mode', () => {
  const lobby = (mode: 'coop' | 'duel') => {
    const props = {
      room: { mode, difficulty: 'mixed', status: 'lobby' },
      game: { type: 'battle', name: 'Fortress Feud', slug: 'fortress-feud' },
      players: [], userId: 'a',
    } as unknown as RoomBundle;
    return <Lobby {...props} code="BATTLE" inRoom={false} />;
  };
  const page = render(lobby('coop'));
  assert.ok(page.getByText(/first design either teammate locks in/));
  assert.ok(page.getByText(/both teammates without a result/));
  assert.equal(page.queryByText(/counts as a loss/), null);
  page.rerender(lobby('duel'));
  assert.ok(page.getByText(/after both sides have fired counts as a loss/));
  assert.equal(page.queryByText(/both teammates without a result/), null);
});
