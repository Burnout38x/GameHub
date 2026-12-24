import './dom-environment';
import './css-modules';
import React from 'react';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '@testing-library/react';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { createOnlineSiege, publicSiege } from '../src/lib/fortress/online';
import type { MatchResult } from '../src/lib/fortress/match';
import BattlePlay, { BattleResultBanner } from '../src/components/room/BattlePlay';
import EndScreen from '../src/components/room/EndScreen';
import type { RoomBundle } from '../src/components/room/RoomClient';

afterEach(cleanup);

function show(mode: 'duel' | 'coop', result: MatchResult, credits: string[], scores: [number, number]) {
  const siege = createOnlineSiege(mode, 1, ['a', 'b'], 123, 0);
  const props = {
    room: { mode, status: 'finished', winner_ids: credits, round_state: publicSiege({ ...siege, result }) },
    game: { type: 'battle', name: 'Fortress Feud' },
    players: [
      { id: 'b', profile_id: 'b', display_name: 'Jade', score: scores[1] },
      { id: 'a', profile_id: 'a', display_name: 'Sola', score: scores[0] },
    ],
    userId: 'a', answers: [], prompt: null, refresh: () => {},
  } as unknown as RoomBundle;
  return render(<AppRouterContext.Provider value={{} as AppRouterInstance}>
    <BattleResultBanner room={props.room} players={props.players} />
    <EndScreen {...props} />
  </AppRouterContext.Provider>);
}

test('equal fortress strength is a co-op draw, even without leaderboard winners', () => {
  const view = show('coop', { winner: null, reason: 'shots', score: [200, 200] }, [], [67, 67]);
  assert.ok(view.getByRole('heading', { name: /ends in a draw/ }));
  assert.ok(view.getByText(/equal strength/));
  assert.doesNotMatch(view.container.textContent!, /Machine wins|stronger fortress wins|🥇/);
});

test('losing both sets of royals is a draw even if walls differ', () => {
  const view = show('duel', { winner: null, reason: 'royals', score: [12, 6] }, [], [4, 2]);
  assert.ok(view.getByRole('heading', { name: /draw/ }));
  assert.ok(view.getByText(/Both fortresses lost/));
});

test('co-op winners are teammates and the credit labels distinguish the two scores', () => {
  const view = show('coop', { winner: 0, reason: 'shots', score: [240, 180] }, ['a', 'b'], [130, 130]);
  assert.ok(view.getByRole('heading', { name: 'Team victory!' }));
  assert.ok(view.getByText(/Fortress strength/));
  assert.ok(view.getByRole('heading', { name: 'Leaderboard points' }));
  assert.equal(view.getAllByText('Win credited').length, 2);
  assert.doesNotMatch(view.container.textContent!, /tie|Joint winner|🤝/);
});

test('co-op defeat names the Machine even though neither human earns a win', () => {
  const view = show('coop', { winner: 1, reason: 'shots', score: [180, 240] }, [], [60, 60]);
  assert.ok(view.getByRole('heading', { name: 'The Machine wins' }));
  assert.doesNotMatch(view.container.textContent!, /Win credited|🥇/);
});

test('an early duel victory uses siege seats while withholding an unearned win bonus', () => {
  const view = show('duel', { winner: 0, reason: 'royals', score: [300, 0] }, [], [100, 0]);
  assert.ok(view.getByRole('heading', { name: 'Sola wins!' }));
  assert.ok(view.getByText(/Both players must fire/));
  assert.doesNotMatch(view.container.textContent!, /No winner|Win credited/);
});

test('a forfeit awards the actual winner even if their leaderboard score is lower', () => {
  const view = show('duel', { winner: 1, reason: 'forfeit', score: [300, 30] }, ['b'], [100, 60]);
  assert.ok(view.getByRole('heading', { name: 'Jade wins!' }));
  assert.match(view.getByText('Win credited').closest('li')!.textContent!, /Jade/);
  assert.doesNotMatch(view.container.textContent!, /🥇/);
});

test('a fast battle poll cannot show provisional zeroes before the room credits arrive', async t => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  t.after(() => { Reflect.deleteProperty(document, 'visibilityState'); });
  const initial = publicSiege(createOnlineSiege('duel', 1, ['a', 'b'], 123, Date.now()));
  initial.built[0] = true;
  const finished = { ...initial, version: 2, result: { winner: 0, reason: 'shots', score: [240, 120] } };
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    siege: finished, status: 'finished', serverNow: Date.now(),
  }));
  const props = {
    room: { code: 'BATTLE', mode: 'duel', status: 'playing', winner_ids: [], round_state: initial },
    game: { type: 'battle', name: 'Fortress Feud' },
    players: [{ id: 'a', profile_id: 'a', display_name: 'Sola', score: 0 }, { id: 'b', profile_id: 'b', display_name: 'Jade', score: 0 }],
    userId: 'a', answers: [], prompt: null, refresh: () => {},
  } as unknown as RoomBundle;
  const renderBattle = () => <AppRouterContext.Provider value={{} as AppRouterInstance}><BattlePlay {...props} /></AppRouterContext.Provider>;
  const view = render(renderBattle());
  await view.findByText(/Updating final scores/);
  assert.equal(view.queryByText('Leaderboard points'), null);
  props.room = { ...props.room, status: 'finished', winner_ids: ['a'], round_state: finished };
  props.players = props.players.map(p => ({ ...p, score: p.id === 'a' ? 130 : 40 }));
  view.rerender(renderBattle());
  assert.ok(view.getByRole('heading', { name: 'Sola wins!' }));
  assert.ok(view.getByText('130'));
});
