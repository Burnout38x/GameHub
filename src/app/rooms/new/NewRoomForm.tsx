'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { Game } from '@/lib/types';
import { spotlightEligible } from '@/lib/game-utils';
import { TRUTH_OR_DARE_VIBES } from '@/lib/truth-or-dare';
import { BATTLE_DIFFICULTY_LABELS } from '@/lib/fortress/rooms';
import { isLiveType, isUntimedPairGame } from '@/lib/live/types';
import LiveRoomOptions, { defaultLiveOptions, liveRequest, type LiveOptions } from '@/components/live/LiveRoomOptions';

export type RoomOption = Pick<Game, 'id' | 'slug' | 'name' | 'description' | 'emoji' | 'type'> & { pickTruthOrDare: boolean; adultsOnly: boolean };

export default function NewRoomForm({ games, initialSlug, loadError }: {
  games: RoomOption[]; initialSlug: string; loadError: boolean;
}) {
  const router = useRouter();
  const [loading, startTransition] = useTransition();
  const [gameSlug, setGameSlug] = useState(initialSlug);
  const [difficultyChoice, setDifficultyChoice] = useState<{ slug: string; value: string } | null>(null);
  const [battleMode, setBattleMode] = useState<'duel' | 'coop'>('duel');
  const [rounds, setRounds] = useState('10');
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
  const roundOptions = isMarket || isBattle ? ['1'] : isMemory
    ? ['6', '8', '10', '12', '15', '20']
    : isPredict
      ? ['6', '10', '14', '20']
      : isCode || isRule
        ? ['1', '3', '5']
        : isChain
          ? ['12', '20', '30']
          : ['5', '10', '15', '20', '30', '40'];

  const selectedRounds = roundOptions.includes(rounds) ? rounds : roundOptions[0];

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
          totalRounds: Number(selectedRounds),
          mode: isBattle ? battleMode : effectiveMode,
          isPublic,
          answerSeconds:
            (game.type === 'quiz' || game.type === 'chain') && timer !== 'off' ? Number(timer) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create room');
      router.push(`/room/${data.code}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create room. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-6 w-full max-w-md">
      <form onSubmit={submit} className="glass p-5 sm:p-7" aria-busy={busy || loading}>
        <h1 className="mt-2 text-3xl font-black tracking-tight">Create a Room</h1>
        <p className="mt-1 text-sm text-white/60">
          Choose a game. Your invite code appears in the lobby.
        </p>

        {loading && <p className="mt-5 text-sm text-white/70" role="status">Loading games…</p>}
        {loadError && <div className="mt-5" role="alert">
          <p className="text-sm text-red-300">We couldn’t load the games. Please try again.</p>
          <button type="button" className="btn-secondary mt-3" disabled={loading} onClick={() => startTransition(() => router.refresh())}>Try again</button>
        </div>}
        {!loading && !loadError && games.length === 0 && <p className="mt-5 text-sm text-white/70" role="status">No games are available right now. Please check back soon.</p>}
        <fieldset disabled={busy || loading || !!loadError || games.length === 0}>
        <legend className="sr-only">Room settings</legend>
        <label className="field-label" htmlFor="game">Game</label>
        <select id="game" className="input" value={gameSlug} onChange={(e) => { setGameSlug(e.target.value); setTimerChoice(null); }}>
          {games.map((g) => (
            <option key={g.id} value={g.slug}>
              {g.emoji} {g.name}
            </option>
          ))}
        </select>
        {game && <p className="mt-2 text-sm text-white/65">{game.description}</p>}
        <details key={gameSlug} open={isUntimedPairGame(liveType) || undefined} className="category-menu mt-5"><summary>Game settings</summary>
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
        {game && !isPredict && !isBattle && !liveType && <p className="mt-2 text-xs text-indigo-200">{isMarket ? "2–4 rivals. Build district sets and claim shared contracts. Highest prosperity after ten equal turns wins; ties share the victory." : isRule || isChain ? "For 2–10 players. Invite someone to play before starting." : "Play solo or invite up to 9 more players."}</p>}
        {isPredict && (
          <p className="mt-2 text-xs font-bold text-indigo-200">
            💞 For exactly 2 players — question count is evened out so you both get equal turns.
          </p>
        )}

        {canSpotlight && (
          <>
            <label className="field-label" htmlFor="mode">Mode</label>
            <select id="mode" className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="classic">🤝 Classic — everyone answers at once</option>
              <option value="spotlight">🎯 Spotlight — one player answers at a time</option>
            </select>
            {mode === 'spotlight' && (
              <p className="mt-2 text-xs text-white/50">
                Question count is rounded at start so everyone gets equal turns.
              </p>
            )}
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
        {game?.type !== 'guess' && game?.type !== 'memory' && !isPredict && !isCode && !isRule && !isChain && !isMarket && !isBattle && !isTruthOrDare && !liveType && (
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

        {!isBattle && !liveType && <>
        <label className="field-label" htmlFor="rounds">
          {isTruthOrDare ? 'Number of turns' : isMarket ? 'Market days (one turn each per day)' : isMemory
            ? 'Number of pairs'
            : isCode
              ? 'Codes to crack'
              : isRule
                ? 'Rules to discover'
                : isChain
                  ? 'Number of turns'
                  : game?.type === 'guess'
                    ? 'Number of rounds'
                    : 'Number of questions'}
        </label>
        <select id="rounds" className="input" value={selectedRounds} onChange={(e) => setRounds(e.target.value)}>
          {roundOptions.map((r) => (
            <option key={r} value={r}>
              {r} {isMemory ? `pairs (${Number(r) * 2} cards)` : ''}
            </option>
          ))}
        </select>
        </>}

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
              <p className="mt-2 text-xs text-white/50">
                Answers lock when the timer ends — enforced by the server for everyone.
              </p>
            )}
          </>
        )}

        </details>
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
        <button className="btn mt-6" disabled={busy || loading || !!loadError || !game}>
          {busy ? 'Creating…' : 'Create room →'}
        </button>
      </form>
    </div>
  );
}
