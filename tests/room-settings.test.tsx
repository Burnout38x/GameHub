import './dom-environment';
import './css-modules';
import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DilemmaPlay from '../src/components/live/DilemmaPlay';
import { dilemmaEngine, type DilemmaState } from '../src/lib/dilemma/engine';
import type { DilemmaView } from '../src/lib/dilemma/view';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import NewRoomForm, { type RoomOption } from '../src/app/rooms/new/NewRoomForm';
import { roomPace, playerRange, roomLength } from '../src/lib/room-settings';
import { minimumRoomPlayers, roomCapacity } from '../src/lib/game-utils';
import { ENGINES } from '../src/lib/live/registry';
import { Podium } from '../src/components/live/parts';
import Lobby from '../src/components/room/Lobby';
import type { RoomBundle } from '../src/components/room/RoomClient';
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
  game('rule', 'rule-discoverer'), game('prompt', 'two-minute-challenge'),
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

test('Word Chain explains full cycles and previews the adjusted turns as the roster changes', () => {
  const setup = form('word-chain');
  assert.ok(setup.getByText(/12 turns become 15 for five players/));
  setup.unmount();
  const bundle = {
    room: { status: 'lobby', total_rounds: 12, host_id: '0', mode: 'classic' },
    game: { ...game('chain', 'word-chain'), config: {} },
    players: Array.from({ length: 5 }, (_, i) => ({ id: String(i), profile_id: String(i), display_name: 'Player ' + i })),
    userId: 'observer',
  } as unknown as RoomBundle;
  const view = render(<Lobby {...bundle} code="TEST22" inRoom={false} />);
  assert.ok(view.getByText('15 turns'));
  assert.ok(view.getByText(/3 turns each with 5 players/));
  view.rerender(<Lobby {...bundle} players={bundle.players.slice(0, 4)} code="TEST22" inRoom={false} />);
  assert.ok(view.getByText('12 turns'));
  assert.ok(view.getByText('3 turns each with 4 players.'));
});

test('Rule Discoverer rounds up for equal openers and recalculates when the roster changes', () => {
  const setup = form('rule-discoverer');
  assert.ok(setup.getByText(/three rules become four/));
  setup.unmount();
  const bundle = {
    room: { status: 'lobby', total_rounds: 3, host_id: '0', mode: 'classic' },
    game: { ...game('rule', 'rule-discoverer'), config: {} },
    players: Array.from({ length: 3 }, (_, i) => ({ id: String(i), profile_id: String(i), display_name: 'Player ' + i })),
    userId: 'observer',
  } as unknown as RoomBundle;
  const view = render(<Lobby {...bundle} players={bundle.players.slice(0, 2)} code="TEST22" inRoom={false} />);
  assert.ok(view.getByText('4 rules'));
  assert.ok(view.getByText(/Each player opens 2 rules/));
  view.rerender(<Lobby {...bundle} code="TEST22" inRoom={false} />);
  assert.ok(view.getByText('3 rules'));
  assert.ok(view.getByText('Each player opens 1 rule.'));
});

test('Two-minute challenges tell the host that other players decide and solo starts are unavailable', () => {
  const setup = form('two-minute-challenge');
  assert.ok(setup.getByText(/Only the other players can approve or deny/));
  assert.equal(playerRange(game('prompt', 'two-minute-challenge')), '2–10 players');
  assert.equal(minimumRoomPlayers('prompt', 'truth-or-dare'), 1);
});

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

test('Read the Room setup and lobby explain pair and group predictions only for that mode', () => {
  const setup = form('what-would-you-do');
  assert.ok(setup.getByText(/With two players, predict each other’s choice.*group’s favourite/));
  setup.choose('mode', 'spotlight');
  assert.equal(setup.queryByText(/With two players/), null);
  setup.unmount();
  const room = { mode: 'classic', total_rounds: 6, round_state: { setup: {} }, difficulty: 'mixed', is_public: false, answer_seconds: null } as const;
  const lobby = render(<LiveLobbyInfo type="dilemma" room={room} />);
  assert.ok(lobby.getByText(/With two players, predict each other’s choice/));
  assert.ok(lobby.getByText(/At least two players must answer/));
});

test('the pair reveal identifies the other player’s answer and separates it from my guess', () => {
  const players = [{ id: 'ada', name: 'Ada' }, { id: 'bayo', name: 'Bayo' }];
  let state = dilemmaEngine.create({ players, setup: { topic: 'love' }, difficulty: 'mixed', mode: 'classic', rounds: 6, seconds: 45, seed: 9, now: 0 }) as DilemmaState;
  const root = document.createElement('div');
  const show = (userId: string) => {
    const initial = dilemmaEngine.view(state, userId, 0) as DilemmaView;
    root.innerHTML = renderToStaticMarkup(<DilemmaPlay initial={initial} userId={userId} code="TEST22" onFinished={() => {}} />);
    return root.querySelectorAll('[role="listitem"]');
  };
  show('ada');
  assert.match(root.textContent!, /What will Bayo pick/);
  const first = dilemmaEngine.act(state, 'ada', { type: 'pick', round: 0, choice: 0, guess: 0 }, 0);
  assert.ok('state' in first);
  const timeout = dilemmaEngine.advance(first.state, first.state.deadline);
  assert.ok('state' in timeout);
  state = timeout.state;
  show('ada');
  assert.match(root.textContent!, /No score/);
  assert.doesNotMatch(root.textContent!, /✓/);
  const both = dilemmaEngine.act(first.state, 'bayo', { type: 'pick', round: 0, choice: 1, guess: 0 }, 0);
  assert.ok('state' in both);
  state = both.state;
  const ada = show('ada');
  assert.match(ada[0].textContent!, /Your guess/);
  assert.doesNotMatch(ada[0].textContent!, /✓/);
  assert.match(ada[1].textContent!, /✓/);
  assert.match(root.textContent!, /Missed prediction.*Bayo chose/);
  const bayo = show('bayo');
  assert.match(bayo[0].textContent!, /✓.*Your guess/);
  assert.doesNotMatch(bayo[1].textContent!, /✓/);
  assert.match(root.textContent!, /\+100.*Ada chose/);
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
