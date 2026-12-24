import './dom-environment';
import './css-modules';
import React, { act } from 'react';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import NewRoomForm, { type RoomOption } from '../src/app/rooms/new/NewRoomForm';
import { roomPace, playerRange, roomLength } from '../src/lib/room-settings';
import { minimumRoomPlayers, roomCapacity } from '../src/lib/game-utils';
import { ENGINES } from '../src/lib/live/registry';
import { Podium } from '../src/components/live/parts';
import LiveLobbyInfo from '../src/components/live/LiveLobbyInfo';
import { returnPath } from '../src/lib/return-path';
import { SECTIONS } from '../src/lib/bowl/types';
import { poolFor } from '../src/lib/bowl/bank';
import { defaultLiveOptions, liveRequest } from '../src/components/live/LiveRoomOptions';

afterEach(cleanup);

function game(type: RoomOption['type'], slug: string): RoomOption {
  return { id: slug, name: slug, slug, type, description: '', emoji: '', pickTruthOrDare: slug === 'truth-or-dare', adultsOnly: false };
}
const games = [
  game('quiz', 'mystery-card'), game('quiz', 'emoji-movie'), game('prompt', 'truth-or-dare'),
  game('market', 'market-day'), game('prompt', 'would-you-rather'), game('chain', 'word-chain'),
  { ...game('memory', 'memory-match'), themes: [{ name: 'Animals', pairs: 20 }, { name: 'Short', pairs: 6 }] },
  game('bowl', 'brain-bowl'), game('dilemma', 'what-would-you-do'), game('whot', 'whot'),
];
function form(slug: string) {
  const router = { push() {} } as unknown as AppRouterInstance;
  const view = render(<AppRouterContext.Provider value={router}>
    <NewRoomForm games={games} initialSlug={slug} loadError={false} />
  </AppRouterContext.Provider>);
  const field = (id: string) => view.container.querySelector<HTMLSelectElement>('#' + id)!;
  const choose = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
  return { ...view, field, choose };
}

test('switching games resets incompatible timers, modes, decks and live settings', () => {
  const { field, choose } = form('mystery-card');
  assert.equal(field('timer').value, '15');
  choose('mode', 'spotlight');
  choose('timer', '20');
  choose('rounds', '30');
  choose('game', 'emoji-movie');
  assert.equal(field('mode').value, 'classic');
  assert.equal(field('timer').value, 'off');
  assert.equal(field('rounds').value, '10');
  choose('game', 'truth-or-dare');
  assert.equal(field('difficulty').value, 'easy');
  choose('difficulty', 'hard');
  choose('game', 'word-chain');
  assert.equal(field('timer').value, '12');
  choose('game', 'truth-or-dare');
  assert.equal(field('difficulty').value, 'easy');
  choose('game', 'brain-bowl');
  choose('rounds', '20');
  choose('timer', '30');
  choose('game', 'what-would-you-do');
  assert.equal(field('timer').value, '45');
  assert.equal(field('rounds').value, '10');
  choose('game', 'whot');
  assert.equal(field('rounds').value, '3');
});

test('memory boards only offer sizes that fit the chosen theme and submit it', async t => {
  const { field, choose, getByRole } = form('memory-match');
  let body;
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    body = JSON.parse(String(init.body));
    return Response.json({ code: 'ABC123' });
  });
  choose('rounds', '20');
  choose('board-theme', 'Short');
  assert.deepEqual(Array.from(field('rounds').options, item => item.value), ['4', '6']);
  choose('rounds', '6');
  await act(async () => fireEvent.click(getByRole('button', { name: /Create room/ })));
  assert.deepEqual(body, { gameId: 'memory-match', mode: 'classic', totalRounds: 6, setup: { theme: 'Short' }, difficulty: 'mixed', isPublic: false, answerSeconds: null });
});

test('fixed games and participation rules agree with what a host sees', () => {
  const { queryByLabelText, getByText } = form('market-day');
  assert.ok(getByText(/10 market days/));
  assert.equal(queryByLabelText(/Number of/), null);
  assert.equal(roomPace('market', 1, null).total_rounds, 10);
  assert.equal(roomLength(games[3], 10), '10 days');
  assert.equal(playerRange(games[4]), '2–10 players');
  assert.equal(roomLength(game('code', 'code-crackers'), 1), '1 code');
  for (const engine of Object.values(ENGINES)) {
    assert.equal(minimumRoomPlayers(engine.type), engine.minPlayers);
    assert.equal(roomCapacity(engine.type), engine.maxPlayers);
    const request = liveRequest(engine.type, defaultLiveOptions());
    assert.deepEqual(roomPace(engine.type, request.totalRounds, request.answerSeconds), { total_rounds: request.totalRounds, answer_seconds: request.answerSeconds });
  }
});

test('a section-specific Brain Bowl match never promises more questions than its level contains', () => {
  for (const { id } of SECTIONS) {
    for (const difficulty of ['easy', 'hard', 'mixed'] as const) {
      const request = liveRequest('bowl', { ...defaultLiveOptions(), section: id, difficulty, rounds: '30' });
      assert.ok(request.totalRounds <= poolFor(id, difficulty).length);
      if (difficulty === 'mixed') assert.equal(request.totalRounds, 30);
    }
  }
});

test('the results podium has one place per finisher, with units for ties', () => {
  const rows = [{ id: 'a', name: 'Tola', points: 1 }, { id: 'b', name: 'Ife', points: 0 }];
  const result = render(<Podium rows={rows} unit="hands" />);
  assert.equal(result.getAllByRole('listitem').length, 2);
  assert.ok(result.getByText('0 hands'));
  assert.ok(result.getByText('1 hand'));
  result.rerender(<Podium rows={rows.map(row => ({ ...row, points: 100 }))} unit="pts" />);
  assert.equal(result.getAllByText('100 pts').length, 2);
  assert.equal(result.getAllByText('1').length, 2);
});

test('the lobby explains only the selected game mode', () => {
  const room = { mode: 'spotlight', total_rounds: 6, round_state: { setup: {} }, difficulty: 'mixed', is_public: false, answer_seconds: null } as const;
  const lobby = render(<LiveLobbyInfo type="dilemma" room={room} />);
  assert.ok(lobby.getByText(/50 points for each correct prediction/));
  assert.equal(lobby.queryByText(/room’s favourite/), null);
  lobby.rerender(<LiveLobbyInfo type="duet" room={room} />);
  assert.ok(lobby.getByText(/how often you agree/));
  assert.equal(lobby.queryByText(/each correct prediction earns/), null);
});

test('guests keep room invites and game selection through login and registration', () => {
  for (const route of ['/room/ABC123', '/rooms/new?game=whot', '/games#local']) assert.equal(returnPath(route), route);
  for (const other of [null, '//example.com', 'https://example.com', '/register', '/login?next=/login', '/..//example.com']) {
    assert.equal(returnPath(other), '/games');
  }
});
