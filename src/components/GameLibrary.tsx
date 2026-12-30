'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { PRACTICE_GAMES, gameCover, GAME_CATEGORIES, gameCategory, gameCategoryLabel, matchesGame, type GameMode, type LibraryFilters } from '@/lib/game-library';
import { minimumRoomPlayers, roomCapacity } from '@/lib/game-utils';

type OnlineGame = { id: string; slug: string; name: string; description: string; emoji: string; type: string };
type LocalGame = { slug: string; name: string; description: string; emoji: string; meta: string };
type Launch = { mode: Exclude<GameMode, 'all'>; href: string; label: string; accessibleName?: string; meta?: string };
type Entry = { local?: LocalGame } & Pick<OnlineGame, 'slug' | 'name' | 'description' | 'emoji'> & { type?: string; launches: Launch[] };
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
      const max = roomCapacity(game.type, game.slug);
      const min = minimumRoomPlayers(game.type, game.slug);
      launches.push({ mode: 'online', href: `/rooms/new?game=${game.slug}`, label: 'Create room', accessibleName: `Create ${game.name} room`, meta: `${min === max ? min : min + '–' + max} players` });
    }
    const practice = PRACTICE_GAMES.some(item => item.slug === game.slug);
    if (practice) launches.push({
      mode: 'solo', href: `/play/${game.slug}`, label: 'Play solo',
      accessibleName: `Play ${game.name} solo`, meta: game.slug === 'tidebound' ? 'Vs computer' : '1 player',
    });
    else if (soloLabels[game.slug] || game.type === 'solo') launches.push({ mode: 'solo', href: `/play/${game.slug}`, label: soloLabels[game.slug] ?? 'Play solo' });
    games.set(game.slug, { ...game, launches });
  }
  for (const game of local) {
    const entry = games.get(game.slug) ?? { ...game, launches: [] as Launch[] };
    const racing = game.slug === 'eko-circuit';
    const byLink = game.slug === 'lagoon-launch' || racing;
    entry.launches.push({
      mode: 'local', href: `/games/local/${game.slug}${byLink ? '?mode=local' : ''}`, label: 'Pass & play',
      accessibleName: `Play ${game.name} on one device${byLink ? ' or by link' : ''}`, meta: byLink ? '2 players · one device or a challenge link' : game.meta,
    });
    if (byLink) entry.launches.push({ mode: 'solo', href: `/games/local/${game.slug}?mode=solo`, label: 'Play solo', accessibleName: racing ? 'Race five rivals in Eko Circuit' : 'Play Lagoon Launch solo' });
    games.set(game.slug, { ...entry, local: game });
  }
  return [...games.values()];
}

function LibraryCard({ game, mode, showCategory }: { game: Entry; mode: GameMode; showCategory?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const actions = game.launches.filter(action => mode === 'all' || action.mode === mode);
  const cover = gameCover(game.slug);
  const { name, description } = mode === 'local' && game.local ? game.local : game;
  const summary = description.match(/^.*?[.!?](?:\s|$)/u)?.[0].trim() || description;
  const detailsId = useId();

  return (
    <article className="library-card">
      <div className="library-cover">
        <Image src={cover} alt="" fill sizes="(min-width: 1024px) 316px, (min-width: 640px) 45vw, 95vw" />
        <button
          type="button"
          className="library-info"
          aria-label={`${expanded ? 'Hide' : 'Show'} details for ${name}`}
          aria-controls={detailsId}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        ><span aria-hidden="true">{expanded ? '×' : 'i'}</span></button>
      </div>
      <div className="library-body">
        {showCategory && <p className="library-category">{gameCategoryLabel(game)}</p>}
        <h3>{name}</h3>
        <p className="library-summary">{expanded ? description : summary}</p>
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
      setFilters(previous => ({ ...previous, mode: mode === 'local' || mode === 'online' || mode === 'solo' ? mode : 'all' }));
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
  const matching = useMemo(() => games.flatMap(game => {
    const launches = game.launches.filter(action => {
      const copy = action.mode === 'local' && game.local ? game.local : game;
      return matchesGame(copy, { search, audience, category: 'all', mode: 'all' }, action.mode);
    });
    if (!launches.length) return [];
    const localOnly = launches.every(action => action.mode === 'local');
    return [{ ...game, ...(localOnly && game.local), launches }];
  }), [games, search, audience]);
  const forMode = matching.filter(game => mode === 'all' || game.launches.some(action => action.mode === mode));
  const forCategory = matching.filter(game => category === 'all' || gameCategory(game) === category);
  const visible = forMode.filter(game => category === 'all' || gameCategory(game) === category);
  const featureWhot = mode === 'all' && category === 'all' && !search.trim() && online.some(game => game.slug === 'whot' && game.type !== 'solo');
  const filtered = mode !== 'all' || !!search.trim();
  const compact = filtered && category === 'all' && visible.length > 0 && (mode === 'solo' || visible.length <= 5);
  const categoryChoices = ([{ id: 'all', label: 'All games' }, ...GAME_CATEGORIES] as const)
    .map(item => ({ ...item, count: item.id === 'all' ? forMode.length : forMode.filter(game => gameCategory(game) === item.id).length }))
    .filter(item => !filtered || item.count > 0 || item.id === 'all' || item.id === category);
  function changeSearch(search: string) {
    const url = new URL(window.location.href);
    if (search.trim()) url.searchParams.set('q', search);
    else url.searchParams.delete('q');
    window.history.replaceState(window.history.state, '', url);
    setFilters({ ...filters, search });
  }
  function changeMode(next: GameMode, resetAll = false) {
    const url = new URL(window.location.href);
    url.hash = next === 'all' ? '' : next;
    if (resetAll) url.searchParams.delete('q');
    window.history.replaceState(window.history.state, '', url);
    setFilters(resetAll ? defaults : { ...filters, mode: next });
  }
  const reset = () => changeMode('all', true);
  return <>
    {featureWhot && (
        <section className="whot-feature" aria-labelledby="whot-feature-title">
          <Image src="/brand/whot-feature.webp" alt="" fill preload sizes="(min-width: 1200px) 1160px, 100vw" />
          <div className="whot-copy">
            <p>Featured card game</p>
            <h2 id="whot-feature-title">Whot!</h2>
            <div className="whot-rule">Match the shape or number. Be the first to empty your hand.</div>
            <div className="whot-links">
              <Link href="/play/whot">Play solo <span aria-hidden="true">→</span></Link>
              <Link href="/rooms/new?game=whot">Start a room</Link>
            </div>
          </div>
        </section>
    )}
    <div className="collection-layout">
    <aside className="collection-index">
      <details ref={categoryMenu} className="index-menu">
        <summary><span className="index-desktop-label">Categories</span><span className="index-mobile-label">Categories · {GAME_CATEGORIES.find(item => item.id === filters.category)?.label ?? 'All games'}</span></summary>
        <div role="group" aria-label="Game categories" className="index-list">
          {categoryChoices.map(item =>
            <button key={item.id} aria-pressed={filters.category === item.id} onClick={() => {
              setFilters({ ...filters, category: item.id });
              if (categoryMenu.current && window.matchMedia?.('(max-width: 859px)').matches) categoryMenu.current.open = false;
            }}>
              {item.label}<small>{item.count}</small>
            </button>)}
        </div>
      </details>
    </aside>
    <div className="collection-shelves">
    <div className="collection-controls">
      <div role="search">
        <label className="sr-only" htmlFor="game-search">Find a game</label>
        <input id="game-search" className="input" type="search" placeholder="Search games" maxLength={100} value={filters.search} onChange={event => changeSearch(event.target.value)} />
      </div>
      <div role="group" aria-label="Ways to play" className="mode-switch">{modes.map(([mode,label]) =>
        <button key={mode} aria-pressed={filters.mode === mode} onClick={() => changeMode(mode)}><span className="mode-full">{label}</span><span aria-hidden="true" className="mode-short">{shortModeLabels[mode]}</span> <small>{forCategory.filter(game => mode === 'all' || game.launches.some(action => action.mode === mode)).length}</small></button>)}</div>
    </div>
    <div className="flex items-center justify-between"><p role="status" className="text-sm text-white/65">{visible.length} {visible.length === 1 ? 'game' : 'games'}</p>
      {(filters.search || filters.category !== 'all' || filters.mode !== 'all') && <button className="nav-link" onClick={reset}>Reset filters</button>}</div>
    {!visible.length && <section className="glass p-8"><h2>No games found</h2><button className="nav-link" onClick={reset}>Show all games</button></section>}
    {compact ? <section aria-labelledby="shelf-results">
      <h2 id="shelf-results" className="shelf-title">{search.trim() ? 'Search results' : modes.find(([id]) => id === mode)?.[1]}</h2>
      <div className="library-grid">{visible.map(game =>
        <LibraryCard key={game.slug} game={game} mode={mode} showCategory />
      )}</div>
    </section> : categories.map(category => {
      const entries = visible.filter(game => !(featureWhot && game.slug === 'whot') && (gameCategory(game) ?? 'other') === category.id);
      if (!entries.length) return null;
      return <section key={category.id} aria-labelledby={`shelf-${category.id}`}>
        <h2 id={`shelf-${category.id}`} className="shelf-title">{category.label}</h2>
        <div className="library-grid">{entries.map(game =>
          <LibraryCard key={game.slug} game={game} mode={filters.mode} />
        )}</div>
      </section>;
    })}
    </div>
    </div>
  </>;
}
