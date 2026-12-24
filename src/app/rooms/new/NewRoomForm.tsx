'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { Game } from '@/lib/types';
import Image from 'next/image';
import Link from 'next/link';
import { gameCover } from '@/lib/game-library';
import { playerRange, roomInstructions, roundUnit } from '@/lib/room-settings';
import { spotlightEligible, isTurnBased } from '@/lib/game-utils';
import { TRUTH_OR_DARE_VIBES } from '@/lib/truth-or-dare';
import { BATTLE_DIFFICULTY_LABELS } from '@/lib/fortress/rooms';
import { isLiveType } from '@/lib/live/types';
import LiveRoomOptions, { defaultLiveOptions, liveRequest, type LiveOptions } from '@/components/live/LiveRoomOptions';

export type RoomOption = Pick<Game, 'id' | 'slug' | 'name' | 'description' | 'emoji' | 'type'> & { themes?: { name: string; pairs: number }[]; pickTruthOrDare: boolean; adultsOnly: boolean };

export default function NewRoomForm({ games, initialSlug, loadError }: {
  games: RoomOption[]; initialSlug: string; loadError: boolean;
}) {
  const router = useRouter();
  const [loading, startTransition] = useTransition();
  const [gameSlug, setGameSlug] = useState(initialSlug);
  const [difficultyChoice, setDifficultyChoice] = useState<{ slug: string; value: string } | null>(null);
  const [battleMode, setBattleMode] = useState<'duel' | 'coop'>('duel');
  const [rounds, setRounds] = useState('10');
  const [theme, setTheme] = useState('');
  const [mode, setMode] = useState('classic');
  const [isPublic, setIsPublic] = useState(false);
  const [timerChoice, setTimerChoice] = useState<{ slug: string; value: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [liveOptions, setLiveOptions] = useState<LiveOptions>(defaultLiveOptions);

  const game = games.find((g) => g.slug === gameSlug);
  const defaultTimer = ['mystery-card', 'reverse-definition', 'mental-math-duel'].includes(gameSlug)
    ? '15' : gameSlug === 'word-chain' ? '12' : 'off';
  const timer = timerChoice?.slug === gameSlug ? timerChoice.value : defaultTimer;
  const isMarket = game?.type === 'market';
  const isMemory = game?.type === 'memory';
  const isPredict = game?.type === 'predict';
  const isCode = game?.type === 'code';
  const isRule = game?.type === 'rule';
  const isChain = game?.type === 'chain';
  const isBattle = game?.type === 'battle';
  const isTruthOrDare = !!game?.pickTruthOrDare;
  const liveType = isLiveType(game?.type) ? game.type : null;
  // Truth or Dare defaults to the everyone-friendly deck; adult decks are an explicit choice.
  const difficulty = difficultyChoice?.slug === gameSlug ? difficultyChoice.value : isTruthOrDare ? 'easy' : 'mixed';
  const setDifficulty = (value: string) => setDifficultyChoice({ slug: gameSlug, value });
  const canSpotlight = game && !liveType ? spotlightEligible(game.slug, game.type) : false;
  const effectiveMode = canSpotlight ? mode : 'classic';
  const themes = game?.themes ?? [];
  const pairLimit = themes.find(item => item.name === theme)?.pairs ?? (themes.length ? Math.max(...themes.map(item => item.pairs)) : 20);
  const roundOptions = isMarket ? ['10'] : isBattle ? ['1'] : isMemory
    ? [4, 6, 8, 10, 12, 15, 20].filter(n => n <= pairLimit).map(String)
    : isPredict
      ? ['6', '10', '14', '20']
      : isCode || isRule
        ? ['1', '3', '5']
        : isChain
          ? ['12', '20', '30']
          : game?.type === 'guess' ? ['1', '3', '5', '10']
          : ['5', '10', '15', '20', '30', '40'];

  const selectedRounds = roundOptions.includes(rounds) ? rounds : roundOptions[0];

  function chooseGame(slug: string) {
    setGameSlug(slug);
    setDifficultyChoice(null);
    setTimerChoice(null);
    setRounds('10');
    setTheme('');
    setMode('classic');
    setBattleMode('duel');
    setLiveOptions(defaultLiveOptions());
    setError('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!game || busy || loading) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(liveType ? { gameId: game.id, isPublic, ...liveRequest(liveType, liveOptions) } : {
          gameId: game.id,
          difficulty,
          ...(isMemory && theme ? { setup: { theme } } : {}),
          totalRounds: Number(selectedRounds),
          mode: isBattle ? battleMode : effectiveMode,
          isPublic,
          answerSeconds:
            (game.type === 'quiz' || game.type === 'chain') && timer !== 'off' ? Number(timer) : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.code) throw new Error(data.error || 'Could not create room');
      router.push(`/room/${data.code}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create room. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div className="room-setup">
      <div className="setup-intro">
        <div className="setup-game">
          {game && <Image unoptimized src={gameCover(game.slug)} width={476} height={266} alt="" />}
          <div>
            <p className="eyebrow">Online room{game && ` · ${playerRange(game)}`}</p>
            <h1 className="room-display">{game?.name ?? 'Create a Room'}</h1>
          </div>
        </div>
        {game && <p className="setup-guide">{roomInstructions(game)}</p>}
        <Link href="/games#online" className="setup-back">← Back to games</Link>
      </div>
      <form onSubmit={submit} className="glass min-w-0 p-4 sm:p-6" aria-busy={busy || loading}>
        <h2 className="text-xl font-bold">Create a Room</h2>
        <p className="mt-1 text-sm text-white/75">You’ll get an invite code in the lobby.</p>

        {loading && <p className="mt-5 text-sm text-white/70" role="status">Loading games…</p>}
        {loadError && <div className="mt-5" role="alert">
          <p className="text-sm text-red-300">We couldn’t load the games. Please try again.</p>
          <button type="button" className="btn-secondary mt-3" disabled={loading} onClick={() => startTransition(() => router.refresh())}>Try again</button>
        </div>}
        {!loading && !loadError && games.length === 0 && <p className="mt-5 text-sm text-white/70" role="status">No games are available right now. Please check back soon.</p>}
        <fieldset disabled={busy || loading || !!loadError || games.length === 0}>
        <legend className="sr-only">Room settings</legend>
        <label className="field-label" htmlFor="game">Game</label>
        <select id="game" className="input" value={gameSlug} onChange={(e) => chooseGame(e.target.value)}>
          {!game && <option value="" disabled>Choose a game</option>}
          {games.map((g) => (
            <option key={g.id} value={g.slug}>
              {g.emoji} {g.name}
            </option>
          ))}
        </select>
        {!game && !loadError && !!games.length && <p role="alert" className="mt-3 text-sm text-amber-200">That game is unavailable. Choose another to continue.</p>}
        {game && <div key={gameSlug} className="setup-options">
          <h3 className="font-bold">Game settings</h3>
        {isBattle && <>
          <label className="field-label" htmlFor="battle-mode">Battle mode</label>
          <select id="battle-mode" className="input" value={battleMode} onChange={(e) => setBattleMode(e.target.value === 'coop' ? 'coop' : 'duel')}>
            <option value="duel">⚔️ Duel — you vs a friend</option>
            <option value="coop">🤝 Co-op — you and a friend vs the Machine</option>
          </select>
          <p className="mt-2 text-xs text-indigo-200">Exactly 2 players. Build a fortress, then trade shots — knock out every enemy royal, or have the stronger fortress when the ammo runs out.</p>
          {battleMode === 'coop' && <>
            <label className="field-label" htmlFor="difficulty">Machine difficulty</label>
            <select id="difficulty" className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              {(['easy', 'mixed', 'hard'] as const).map(level => <option key={level} value={level}>{BATTLE_DIFFICULTY_LABELS[level]}</option>)}
            </select>
          </>}
        </>}
        {liveType && <LiveRoomOptions type={liveType} value={liveOptions} onChange={setLiveOptions} />}
        {isMarket && <p className="mt-2 text-sm text-white/80">10 market days · One turn per player each day</p>}
        {isPredict && <p className="mt-2 text-sm text-white/80">{game.slug === 'who-remembers' ? 'Both players answer each question. Take turns reviewing differences.' : 'Swap roles each round so both players get equal turns.'}</p>}
        {isMemory && themes.length > 0 && <>
          <label htmlFor="board-theme" className="field-label">Card theme</label>
          <select id="board-theme" className="input" value={theme} onChange={e => setTheme(e.target.value)}>
            <option value="">Surprise me</option>
            {themes.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
        </>}
        {canSpotlight && (
          <>
            <label className="field-label" htmlFor="mode">Mode</label>
            <select id="mode" className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="classic">🤝 Classic — everyone answers at once</option>
              <option value="spotlight">🎯 Spotlight — one player answers at a time</option>
            </select>

          </>
        )}

        {isTruthOrDare && (
          <>
            <label className="field-label" htmlFor="difficulty">Vibe</label>
            <select id="difficulty" className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              {(['easy', 'hard', 'mixed'] as const).map(level => <option key={level} value={level}>{TRUTH_OR_DARE_VIBES[level].label}</option>)}
            </select>
            {difficulty !== 'easy' && <p className="mt-2 text-xs text-white/60">Adults only. Agree on boundaries first — anyone can skip any card.</p>}
          </>
        )}
        {(game.type === 'quiz' || game.type === 'prompt') && !isTruthOrDare && (
          <>
            <label className="field-label" htmlFor="difficulty">Difficulty</label>
            <select id="difficulty" className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="easy">{game?.adultsOnly ? '😌 Flirty' : '😌 Easy'}</option>
              <option value="hard">{game?.adultsOnly ? '🔥 Bold' : '🔥 Hard'}</option>
              <option value="mixed">🎲 Mixed (everything)</option>
            </select>
          </>
        )}

        {isCode && (
          <>
            <label className="field-label" htmlFor="difficulty">Code length</label>
            <select id="difficulty" className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="easy">🔢 4 digits (easier)</option>
              <option value="mixed">🔢 5 digits</option>
              <option value="hard">🔢 6 digits (harder)</option>
            </select>
          </>
        )}

        {!isMarket && !isBattle && !liveType && <>
        <label className="field-label" htmlFor="rounds">
          {isCode ? 'Codes to crack' : isRule ? 'Rules to discover' : `Number of ${roundUnit(game)}s`}
        </label>
        <select id="rounds" className="input" value={selectedRounds} onChange={(e) => setRounds(e.target.value)}>
          {roundOptions.map((r) => (
            <option key={r} value={r}>
              {r} {isMemory ? `pairs (${Number(r) * 2} cards)` : ''}
            </option>
          ))}
        </select>
        </>}

        {isChain && <p className="mt-2 text-sm text-white/75">
          The turn count rounds up so everyone gets equal turns. For example, 12 turns become 15 for five players.
        </p>}
        {(game?.type === 'quiz' || isChain) && (
          <>
            <label className="field-label" htmlFor="timer">{isChain ? 'Timer per turn' : 'Timer per question'}</label>
            <select id="timer" className="input" value={timer} onChange={(e) => setTimerChoice({ slug: gameSlug, value: e.target.value })}>
              <option value="off">🧘 No timer — casual pace</option>
              <option value="10">⏱ 10 seconds</option>
              <option value="12">⏱ 12 seconds</option>
              <option value="15">⏱ 15 seconds</option>
              <option value="20">⏱ 20 seconds</option>
              <option value="30">⏱ 30 seconds</option>
            </select>
            {timer !== 'off' && (
              <p className="mt-2 text-xs text-white/70">
                {isChain ? 'A timeout passes the turn and costs one point.' : effectiveMode === 'spotlight' ? 'The active player’s answer locks when time runs out.' : 'Answers lock when the timer ends for everyone.'}
              </p>
            )}
          </>
        )}

        {(game.type === 'prompt' || game.type === 'quiz') && (
          <p className="mt-3 text-sm text-white/75">
            Play up to the selected count, depending on the cards available.
            {isTurnBased(game.slug, game.type, effectiveMode) && ' The count adjusts for equal turns.'}
          </p>
        )}
        </div>}
        <label className="field-label" htmlFor="visibility">Visibility</label>
        <select
          id="visibility"
          className="input"
          value={isPublic ? 'public' : 'private'}
          onChange={(e) => setIsPublic(e.target.value === 'public')}
        >
          <option value="private">🔒 Private — join by code only</option>
          <option value="public">🌍 Public — listed in the room browser</option>
        </select>

        </fieldset>
        {error && <p role="alert" className="mt-3 text-sm font-bold text-red-300">{error}</p>}
        <button className="btn mt-5" disabled={busy || loading || !!loadError || !game}>
          {busy ? 'Creating…' : 'Create room →'}
        </button>
      </form>
      <Link href="/games#online" className="setup-back setup-back-mobile">← Back to games</Link>
    </div>
  );
}
