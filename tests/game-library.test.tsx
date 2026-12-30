import './dom-environment';
import React from 'react';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, fireEvent, cleanup } from '@testing-library/react';
import GameLibrary from '../src/components/GameLibrary';
import { LOCAL_GAMES } from '../src/lib/local-games/catalog';
import { gameCategory, matchesGame, type LibraryFilters } from '../src/lib/game-library';

const defaults: LibraryFilters = { search: '', category: 'all', audience: 'all', mode: 'all' };
const online = [
  { id: '1', slug: 'mental-math-duel', name: 'Mental Math', description: 'Fast arithmetic puzzles.', emoji: '⚡', type: 'quiz' },
  { id: '2', slug: 'know-your-partner', name: 'Know Your Partner', description: 'Predict your partner’s choices.', emoji: '💞', type: 'predict' },
  { id: '3', slug: 'truth-or-dare', name: 'Truth or Dare', description: 'Answer or do a dare.', emoji: '😈', type: 'prompt' },
];

test('every seeded online and local game has an explicit play category', () => {
  const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const seeds = schema.slice(schema.indexOf('insert into public.games'));
  const slugs = [...seeds.matchAll(/^\s*\('([^']+)'/gm)].map(match => match[1]);
  assert.equal(slugs.length, 18);
  for (const slug of [...slugs, ...LOCAL_GAMES.map(game => game.slug)]) {
    assert.ok(gameCategory({ slug, name: '', description: '' }), `Missing category for ${slug}`);
  }
  assert.equal(gameCategory(online[0]), 'logic', 'Arithmetic is not categorized as trivia just because it uses the quiz engine');
  assert.equal(gameCategory(online[2]), 'party');
});

test('audience picks exclude relationship and dare prompts from family puzzles and unknown content', () => {
  const family = { ...defaults, audience: 'family' as const };
  assert.ok(matchesGame(online[0], family, 'online'));
  assert.equal(matchesGame(online[1], family, 'online'), false);
  assert.equal(matchesGame(online[2], family, 'online'), false);
  assert.equal(matchesGame({ slug: 'new-game', name: 'New', description: '', type: 'quiz' }, family, 'online'), false);
  assert.equal(matchesGame(online[1], { ...defaults, audience: 'groups' }, 'online'), false);
});

test('search, category, audience and play mode combine without changing the source catalogs', () => {
  const filters: LibraryFilters = { search: '  MATH arithmetic ', category: 'logic', audience: 'family', mode: 'online' };
  assert.ok(matchesGame(online[0], filters, 'online'));
  assert.equal(matchesGame(online[0], filters, 'local'), false);
  assert.equal(matchesGame(online[0], { ...filters, category: 'trivia' }, 'online'), false);
  assert.equal(matchesGame(online[0], { ...filters, search: 'missing' }, 'online'), false);
  assert.equal(online.length, 3);
});

test('library filters show accurate per-mode counts, preserve launch links, and recover from empty results', t => {
  const view = render(<GameLibrary online={online} local={LOCAL_GAMES} />);
  t.after(cleanup);
  assert.equal(view.getAllByRole('searchbox').length, 1);
  assert.equal(view.queryByRole('combobox'), null);
  fireEvent.change(view.getByLabelText('Find a game'), { target: { value: 'logic' } });
  assert.match(view.getByRole('status').textContent ?? '', /3 games/);
  assert.ok(view.getByRole('button', { name: 'Online rooms 1' }));
  assert.ok(view.getByRole('button', { name: 'Pass & play 3' }));
  fireEvent.click(view.getByRole('button', { name: 'Pass & play 3' }));
  assert.equal(view.queryByRole('heading', { name: /Meet in a game room/ }), null);
  assert.equal(view.getByRole('link', { name: 'Play Code Crackers on one device' }).getAttribute('href'), '/games/local/code-crackers');
  fireEvent.change(view.getByLabelText('Find a game'), { target: { value: 'not a real game' } });
  assert.ok(view.getByRole('heading', { name: 'No games found' }));
  fireEvent.click(view.getByRole('button', { name: 'Show all games' }));
  assert.equal((view.getByLabelText('Find a game') as HTMLInputElement).value, '');
  assert.equal(view.getByRole('button', { name: 'All ways to play 14' }).getAttribute('aria-pressed'), 'true');
  assert.equal(view.getByRole('link', { name: 'Create Mental Math room' }).getAttribute('href'), '/rooms/new?game=mental-math-duel');
});

test('navigation search initializes both catalogs and can be cleared without losing games', t => {
  const view = render(<GameLibrary online={online} local={LOCAL_GAMES} initialSearch="mental math" />);
  t.after(cleanup);
  assert.equal((view.getByLabelText('Find a game') as HTMLInputElement).value, 'mental math');
  assert.ok(view.getByRole('link', { name: 'Create Mental Math room' }));
  assert.ok(view.getByRole('link', { name: 'Play Mental Math Duel on one device' }));
  assert.equal(view.queryByRole('link', { name: 'Create Truth or Dare room' }), null);
  fireEvent.click(view.getByRole('button', { name: 'Reset filters' }));
  assert.ok(view.getByRole('link', { name: 'Create Truth or Dare room' }));
});

test('category buttons keep All games and combine with search and play mode', t => {
  const view = render(<GameLibrary online={online} local={LOCAL_GAMES} />);
  t.after(cleanup);
  fireEvent.click(view.getByText('Categories · All games'));
  const categoryButtons = view.getByRole('group', { name: 'Game categories' });
  assert.equal(categoryButtons.querySelectorAll('button').length, 11);
  fireEvent.click(view.getByRole('button', { name: /Couples & connection/ }));
  assert.ok(view.getByRole('link', { name: 'Create Know Your Partner room' }));
  assert.equal(view.queryByRole('link', { name: 'Create Mental Math room' }), null);
  fireEvent.change(view.getByRole('searchbox'), { target: { value: 'mental math' } });
  assert.ok(view.getByRole('heading', { name: 'No games found' }));
  fireEvent.click(view.getByRole('button', { name: /^All games/ }));
  assert.equal((view.getByRole('searchbox') as HTMLInputElement).value, 'mental math');
  assert.ok(view.getByRole('link', { name: 'Create Mental Math room' }));
  fireEvent.click(view.getByRole('button', { name: /Pass & play/ }));
  fireEvent.click(view.getByRole('button', { name: /Logic & numbers/ }));
  assert.ok(view.getByRole('link', { name: 'Play Mental Math Duel on one device' }));
  assert.equal(view.queryByRole('link', { name: 'Create Mental Math room' }), null);
  fireEvent.click(view.getByRole('button', { name: 'Reset filters' }));
  assert.equal(view.getByRole('button', { name: /^All games/ }).getAttribute('aria-pressed'), 'true');
});

test('new strategy games retain distinct solo and online launch flows', () => {
  const games = [
    { id: 'p', slug: 'pocket-paradise', name: 'Pocket Paradise', description: 'Build twenty plots.', emoji: '🏡', type: 'solo' },
    { id: 'm', slug: 'market-day', name: 'Market Day', description: 'Trade and grow stalls.', emoji: '🏘️', type: 'market' },
  ];
  const view = render(<GameLibrary online={games} local={[]} />);
  fireEvent.click(view.getByText('Categories · All games'));
  fireEvent.click(view.getByRole('button', { name: /Board games/ }));
  assert.equal(view.getByRole('link', { name: 'Build your paradise →' }).getAttribute('href'), '/play/pocket-paradise');
  assert.equal(view.getByRole('link', { name: 'Create Market Day room' }).getAttribute('href'), '/rooms/new?game=market-day');
  assert.ok(view.getByText('2–4 players'));
  fireEvent.click(view.getByRole('button', { name: /Solo adventures/ }));
  assert.equal(view.queryByRole('link', { name: 'Create Market Day room' }), null);
  fireEvent.change(view.getByRole('searchbox'), { target: { value: 'missing' } });
  assert.ok(view.getByText('No games found'));
  fireEvent.click(view.getByRole('button', { name: 'Show all games' }));
  assert.ok(view.getByRole('link', { name: 'Create Market Day room' }));
  cleanup();
});

test('a catalog outage preserves all ten solo routes without offering offline rooms', async t => {
  const { SOLO_FALLBACK } = await import('../src/lib/game-library');
  const view = render(<GameLibrary online={SOLO_FALLBACK} local={LOCAL_GAMES} />);
  t.after(cleanup);
  assert.equal(view.queryByRole('link', { name: /Create .* room/ }), null);
  fireEvent.click(view.getByRole('button', { name: 'Solo adventures 10' }));
  assert.equal(window.location.hash, '#solo');
  assert.equal(view.getByRole('link', { name: 'Race five rivals in Eko Circuit' }).getAttribute('href'), '/games/local/eko-circuit?mode=solo');
  for (const { slug } of SOLO_FALLBACK) assert.ok(view.container.querySelector(`a[href="/play/${slug}"]`));
  fireEvent.click(view.getByRole('button', { name: 'Reset filters' }));
  assert.equal(window.location.hash, '');
  assert.ok(view.getByRole('button', { name: 'All ways to play 21' }));
});

test('the feature leaves space for a mode, search or category selection', t => {
  window.history.replaceState(null, '', '/games');
  const whot = { id: 'w', slug: 'whot', name: 'Whot!', description: 'Match cards.', emoji: '🃏', type: 'whot' };
  const view = render(<GameLibrary online={[whot]} local={LOCAL_GAMES} />);
  t.after(cleanup);
  const feature = () => view.queryByText('Featured card game');
  assert.ok(feature());
  assert.equal(view.container.querySelectorAll('a[href="/play/whot"]').length, 1);
  fireEvent.click(view.getByRole('button', { name: /Pass & play/ }));
  assert.equal(feature(), null);
  assert.equal(window.location.hash, '#local');
  fireEvent.click(view.getByRole('button', { name: 'Reset filters' }));
  assert.ok(feature());
  assert.equal(view.container.querySelectorAll('a[href="/play/whot"]').length, 1);
  fireEvent.change(view.getByRole('searchbox'), { target: { value: 'whot' } });
  assert.equal(feature(), null);
  assert.equal(window.location.search, '?q=whot');
  fireEvent.click(view.getByRole('button', { name: 'Reset filters' }));
  assert.equal(window.location.search, '');
});

test('the solo selection shares one grid with per-game categories and no empty categories', async t => {
  window.history.replaceState(null, '', '/games');
  const { SOLO_FALLBACK } = await import('../src/lib/game-library');
  const view = render(<GameLibrary online={SOLO_FALLBACK} local={LOCAL_GAMES} />);
  t.after(cleanup);
  fireEvent.click(view.getByRole('button', { name: 'Solo adventures 10' }));
  const shelf = view.getByRole('region', { name: 'Solo adventures' });
  assert.equal(shelf.querySelectorAll('.library-grid').length, 1);
  assert.equal(shelf.querySelectorAll('article').length, 10);
  const labels = [...shelf.querySelectorAll('.library-category')].map(label => label.textContent);
  assert.deepEqual(labels.sort(), ['Action & strategy', 'Action & strategy', 'Action & strategy', 'Action & strategy', 'Board games', 'Board games', 'Card games', 'Logic & numbers', 'Logic & numbers', 'Words & riddles']);
  fireEvent.click(view.getByText('Categories · All games'));
  const categoryChoices = view.getByRole('group', { name: 'Game categories' });
  assert.equal(categoryChoices.querySelectorAll('button').length, 6);
  fireEvent.click(view.getByRole('button', { name: /^Card games/ }));
  assert.equal(view.getAllByRole('article').length, 1);
  assert.equal(view.getByRole('link', { name: 'Play solo' }).getAttribute('href'), '/play/whot');
  fireEvent.change(view.getByRole('searchbox'), { target: { value: 'pocket' } });
  assert.ok(view.getByRole('heading', { name: 'No games found' }));
  assert.equal(view.getByRole('button', { name: /^Card games/ }).getAttribute('aria-pressed'), 'true');
  fireEvent.click(view.getByRole('button', { name: /^All games/ }));
  assert.ok(view.getByRole('region', { name: 'Search results' }));
  assert.equal(view.getByRole('link', { name: 'Build your paradise →' }).getAttribute('href'), '/play/pocket-paradise');
  fireEvent.click(view.getByRole('button', { name: 'Reset filters' }));
  assert.ok(view.getAllByRole('article').length > 4);
});

test('a local-only search hit does not advertise that mechanic in online rooms', t => {
  window.history.replaceState(null, '', '/games');
  const bowl = { id: 'b', slug: 'brain-bowl', name: 'Brain Bowl', description: 'Trivia tournament.', emoji: '🏆', type: 'bowl' };
  const view = render(<GameLibrary online={[bowl]} local={LOCAL_GAMES} initialSearch="buzzer duel" />);
  t.after(cleanup);
  assert.ok(view.getByRole('link', { name: 'Play Brain Bowl: Buzzer Duel on one device' }));
  assert.ok(view.getByRole('button', { name: 'Online rooms 0' }));
  assert.equal(view.queryByRole('link', { name: 'Create Brain Bowl room' }), null);
  fireEvent.click(view.getByRole('button', { name: 'Reset filters' }));
  assert.equal(view.getByRole('link', { name: 'Play Lagoon Launch on one device or by link' }).getAttribute('href'), '/games/local/lagoon-launch?mode=local');
});
