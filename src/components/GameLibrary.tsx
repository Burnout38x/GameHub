'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { GAME_CATEGORIES, gameCategory, matchesGame, type GameMode, type LibraryFilters } from '@/lib/game-library';
import { minimumRoomPlayers, roomCapacity } from '@/lib/game-utils';

type OnlineGame = { id: string; slug: string; name: string; description: string; emoji: string; type: string };
type LocalGame = { slug: string; name: string; description: string; emoji: string; meta: string };
type Launch = { mode: Exclude<GameMode, 'all'>; href: string; label: string; accessibleName?: string; meta?: string };
type Entry = Pick<OnlineGame, 'slug' | 'name' | 'description' | 'emoji'> & { type?: string; launches: Launch[] };
const defaults: LibraryFilters = { search: '', mode: 'all', category: 'all', audience: 'all' };
const modes = [['all', 'All ways to play'], ['online', 'Online rooms'], ['local', 'Pass & play'], ['solo', 'Solo adventures']] as const;
const shortModeLabels: Record<GameMode, string> = { all: 'All', online: 'Online', local: 'Pass & play', solo: 'Solo' };
const soloLabels: Record<string, string> = { 'pocket-paradise': 'Build your paradise →', 'fortress-feud': 'Solo battle', whot: 'Play solo' };
const categories = [...GAME_CATEGORIES, { id: 'other', label: 'More games' }] as const;

function catalog(online: OnlineGame[], local: LocalGame[]) {
  const games = new Map<string, Entry>();
  for (const game of online) {
    const launches: Launch[] = [];
    if (game.type !== 'solo') {
      const max = roomCapacity(game.type);
      const min = minimumRoomPlayers(game.type);
      launches.push({ mode: 'online', href: `/rooms/new?game=${game.slug}`, label: 'Create room', accessibleName: `Create ${game.name} room`, meta: `${min === max ? min : min + '–' + max} players` });
    }
    if (soloLabels[game.slug] || game.type === 'solo') launches.push({ mode: 'solo', href: `/play/${game.slug}`, label: soloLabels[game.slug] ?? 'Play solo' });
    games.set(game.slug, { ...game, launches });
  }
  for (const game of local) {
    const entry = games.get(game.slug) ?? { ...game, launches: [] as Launch[] };
    entry.launches.push({ mode: 'local', href: `/games/local/${game.slug}`, label: 'Pass & play', accessibleName: `Play ${game.name} on one device`, meta: game.meta });
    games.set(game.slug, entry);
  }
  return [...games.values()];
}

const coverSlugs = new Set([
  'postcards-for-two', 'which-of-us', 'brain-bowl', 'code-crackers', 'doctor-dash', 'emoji-movie', 'fortress-feud',
  'know-your-partner', 'market-day', 'memory-match', 'mental-math-duel',
  'movie-trivia', 'mystery-card', 'never-have-i-ever', 'number-guess',
  'pocket-paradise', 'reverse-definition', 'riddle-rush', 'rule-discoverer',
  'truth-or-dare', 'two-minute-challenge', 'what-would-you-do', 'who-remembers',
  'whot', 'word-chain', 'would-you-rather',
]);

function LibraryCard({ game, mode }: { game: Entry; mode: GameMode }) {
  const [expanded, setExpanded] = useState(false);
  const actions = game.launches.filter(action => mode === 'all' || action.mode === mode);
  const cover = coverSlugs.has(game.slug) ? `/covers/${game.slug}.webp` : '/brand/game-night.webp';
  const summary = game.description.match(/^.*?[.!?](?:\s|$)/u)?.[0].trim() || game.description;
  const detailsId = useId();

  return (
    <article className="library-card">
      <div className="library-cover">
        <Image src={cover} alt="" fill sizes="(min-width: 1024px) 316px, (min-width: 640px) 45vw, 95vw" />
        <button
          type="button"
          className="library-info"
          aria-label={`${expanded ? 'Hide' : 'Show'} details for ${game.name}`}
          aria-controls={detailsId}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        ><span aria-hidden="true">{expanded ? '×' : 'i'}</span></button>
      </div>
      <div className="library-body">
        <h3>{game.name}</h3>
        <p className="library-summary">{expanded ? game.description : summary}</p>
        <div id={detailsId} hidden={!expanded} className="library-details">
          {expanded && actions.map(action => <p key={action.mode}><strong>{action.label.replace(/ →$/, '')}</strong> · {action.meta ?? '1 player'}</p>)}
        </div>
        <div className="library-actions">
          {actions.map(action => (
            <Link key={action.mode} href={action.href} aria-label={action.accessibleName ?? action.label}>
              <span>{action.label.replace(/ →$/, '')}</span>
              <small>{action.meta?.split(' · ')[0].replace(/^Exactly /, '') ?? '1 player'}</small>
            </Link>
          ))}
        </div>
      </div>
    </article>
  );
}

export default function GameLibrary({ online, local, initialSearch = '' }: { online: OnlineGame[]; local: LocalGame[]; initialSearch?: string }) {
  const [filters, setFilters] = useState({ ...defaults, search: initialSearch });
  useEffect(() => {
    function readMode() {
      const mode = window.location.hash.slice(1);
      if (mode === 'local' || mode === 'online' || mode === 'solo') setFilters(previous => ({ ...previous, mode }));
    }
    readMode();
    window.addEventListener('hashchange', readMode);
    return () => window.removeEventListener('hashchange', readMode);
  }, []);
  const categoryMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const media = window.matchMedia?.('(min-width: 860px)');
    if (!media) return;
    const sync = () => { if (categoryMenu.current) categoryMenu.current.open = media.matches; };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const games = useMemo(() => catalog(online, local), [online, local]);
  const { search, audience, mode, category } = filters;
  const matching = useMemo(() => games.filter(game =>
    game.launches.length > 0 && matchesGame(game, { search, audience, category: 'all', mode: 'all' }, game.launches[0].mode)
  ), [games, search, audience]);
  const forMode = matching.filter(game => mode === 'all' || game.launches.some(action => action.mode === mode));
  const forCategory = matching.filter(game => category === 'all' || gameCategory(game) === category);
  const visible = forMode.filter(game => category === 'all' || gameCategory(game) === category);
  const reset = () => setFilters(defaults);
  return <div className="collection-layout">
    <aside className="collection-index">
      <details ref={categoryMenu} className="index-menu">
        <summary><span className="index-desktop-label">Categories</span><span className="index-mobile-label">Categories · {GAME_CATEGORIES.find(item => item.id === filters.category)?.label ?? 'All games'}</span></summary>
        <div role="group" aria-label="Game categories" className="index-list">
          {([{ id: 'all', label: 'All games' }, ...GAME_CATEGORIES] as const).map(item =>
            <button key={item.id} aria-pressed={filters.category === item.id} onClick={() => setFilters({ ...filters, category: item.id })}>
              {item.label}<small>{forMode.filter(game => item.id === 'all' || gameCategory(game) === item.id).length}</small>
            </button>)}
        </div>
      </details>
    </aside>
    <div className="collection-shelves">
    <div className="collection-controls">
      <div role="search">
        <label className="sr-only" htmlFor="game-search">Find a game</label>
        <input id="game-search" className="input" type="search" placeholder="Search games" maxLength={100} value={filters.search} onChange={event => setFilters({ ...filters, search: event.target.value })} />
      </div>
      <div role="group" aria-label="Ways to play" className="mode-switch">{modes.map(([mode,label]) =>
        <button key={mode} aria-pressed={filters.mode === mode} onClick={() => setFilters({ ...filters, mode })}><span className="mode-full">{label}</span><span aria-hidden="true" className="mode-short">{shortModeLabels[mode]}</span> <small>{forCategory.filter(game => mode === 'all' || game.launches.some(action => action.mode === mode)).length}</small></button>)}</div>
    </div>
    <div className="flex items-center justify-between"><p role="status" className="text-sm text-white/65">{visible.length} {visible.length === 1 ? 'game' : 'games'}</p>
      {(filters.search || filters.category !== 'all' || filters.mode !== 'all') && <button className="nav-link" onClick={reset}>Reset filters</button>}</div>
    {!visible.length && <section className="glass p-8"><h2>No games found</h2><button className="nav-link" onClick={reset}>Show all games</button></section>}
    {categories.map(category => {
      const entries = visible.filter(game => (gameCategory(game) ?? 'other') === category.id);
      if (!entries.length) return null;
      return <section key={category.id} aria-labelledby={`shelf-${category.id}`}>
        <h2 id={`shelf-${category.id}`} className="shelf-title">{category.label}</h2>
        <div className="library-grid">{entries.map(game =>
          <LibraryCard key={game.slug} game={game} mode={filters.mode} />
        )}</div>
      </section>;
    })}
    </div>
  </div>;
}
