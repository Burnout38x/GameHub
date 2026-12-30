'use client';
import { useState } from 'react';
import type { RoomBundle } from './RoomClient';
import { guessRange, numberPoints } from '@/lib/round-rules';
import { useRoundAction } from './useRoundAction';

export type GuessState = {
  min: number;
  max: number;
  guesses: { by: string; name: string; value: number | string; dir: string }[];
  guessRound: number;
  turnCount?: number;
  clues?: string[];
  mask?: string;
  lastWin?: { name: string; secret: number | string; points: number };
};

export default function GuessPlay({ room, game, players, userId, refresh }: RoomBundle) {
  const { busy, error, setError, send } = useRoundAction({ room, refresh });
  const state = room.round_state as GuessState;
  return (
    <GuessBoard
      state={state}
      busy={busy}
      error={error}
      setError={setError}
      animal={game.slug === 'animal-guess'}
      hard={room.difficulty === 'hard'}
      isMyTurn={room.turn_player_id === userId}
      turnName={players.find((p) => p.profile_id === room.turn_player_id)?.display_name}
      guess={(value) => send('guess', { value, turn: state.turnCount ?? state.guesses.length })}
    />
  );
}

export function GuessBoard({
  state,
  busy,
  error,
  setError,
  animal,
  hard,
  isMyTurn,
  turnName,
  guess,
  solo = false,
}: {
  state: GuessState;
  busy: boolean;
  error: string;
  setError: (error: string) => void;
  animal: boolean;
  hard: boolean;
  isMyTurn: boolean;
  turnName?: string;
  guess: (value: string | number) => Promise<boolean> | boolean;
  solo?: boolean;
}) {
  const [value, setValue] = useState('');
  const { low: lo, high: hi } = animal
    ? { low: 0, high: 0 }
    : guessRange({ ...state, guesses: state.guesses.map((g) => ({ value: Number(g.value), dir: g.dir })) });
  const recent = state.guesses.at(-1);
  const points = numberPoints(state.guesses.length + 1);
  const span = Math.max(1, state.max - state.min + 1);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isMyTurn || busy) return;
    if (await guess(animal ? value.trim() : Number(value))) setValue('');
  }

  return (
    <div className="flex flex-col gap-3">
      {state.lastWin && (
        <div className="glass-sm p-3 text-center text-sm text-emerald-300">
          🎉 {state.lastWin.name} found {state.lastWin.secret} and scored +{state.lastWin.points}!
        </div>
      )}

      <div className="number-board glass flex flex-col items-center gap-4 p-5 text-center">
        {hard && !solo && <span className="pill">Hard · Only you see your guesses{!animal && ' and hints'}</span>}
        <div role="status" className="w-full">
          {animal ? (
            <>
              <div
                className="relative overflow-hidden rounded-2xl bg-emerald-950 p-5 text-left"
                style={{
                  color: '#f5fffa',
                  background: 'radial-gradient(ellipse at top right, #247b65, #103832 60%, #132a32)',
                }}
              >
                <svg
                  aria-hidden="true"
                  className="absolute -right-2 -top-3 w-24 rotate-12 text-[#ccfff1]/15"
                  viewBox="0 0 100 100"
                  fill="currentColor"
                >
                  <circle cx="14" cy="40" r="10" />
                  <ellipse cx="37" cy="21" rx="10" ry="15" />
                  <ellipse cx="64" cy="21" rx="10" ry="15" />
                  <circle cx="87" cy="40" r="10" />
                  <path d="M52 40C33 40 5 77 25 85Q33 90 50 83Q67 90 75 85C95 77 72 40 52 40Z" />
                </svg>
                <p className="text-xs font-black uppercase tracking-widest text-[#aaead6]">
                  Field notes · {state.clues?.length} of 4
                </p>
                <h2 className="my-2 text-2xl font-black">Who am I?</h2>
                <ol className="relative grid gap-2">
                  {state.clues?.map((line, i) => (
                    <li key={i} className="flex gap-3 border-t border-white/15 pt-2 text-sm leading-relaxed">
                      <b className="shrink-0 whitespace-nowrap text-[#6ee7b7]">0{i + 1}</b>
                      {line}
                    </li>
                  ))}
                </ol>
                {state.mask && (
                  <p className="mt-4 break-all text-center font-mono text-xl font-black tracking-widest text-[#ffe8a1]">
                    {state.mask}
                  </p>
                )}
              </div>
              <p className="mt-3 text-xs text-white/70">
                {solo
                  ? 'Each miss reveals another clue, then a letter.'
                  : 'More clues, then letters, after each pass around the room.'}
              </p>
            </>
          ) : (
            <>
              <h2 className="text-sm font-semibold text-white/70">
                {lo === hi ? 'Only one number left' : 'Possible numbers'}
              </h2>
              <p className="mt-2 text-4xl font-black tabular-nums" style={{ color: 'var(--accent-cool)' }}>
                {lo === hi ? lo : `${lo} – ${hi}`}
              </p>
              <div className="range-ruler" aria-hidden="true">
                <i
                  style={{ left: `${((lo - state.min) * 100) / span}%`, width: `${((hi - lo + 1) * 100) / span}%` }}
                />
              </div>
              <div className="range-scale">
                <span>{state.min}</span>
                <strong>{hi - lo + 1} left</strong>
                <span>{state.max}</span>
              </div>
              {recent && recent.dir !== 'correct' && (
                <div className="range-feedback">
                  {recent.name} tried {recent.value} · {recent.dir === 'higher' ? 'Go higher ↑' : 'Go lower ↓'}
                </div>
              )}
            </>
          )}
          <p className="mt-2 text-sm text-white/70">
            Guess {state.guesses.length + 1} is worth {points} {points === 1 ? 'point' : 'points'}.
          </p>
        </div>

        {isMyTurn ? (
          <form onSubmit={submit} className="flex w-full max-w-xs flex-wrap gap-2">
            <label htmlFor="number-guess" className="w-full text-left text-sm font-semibold">
              {animal ? 'Animal name' : 'Your guess'}
            </label>
            <input
              id="number-guess"
              inputMode={animal ? 'text' : 'numeric'}
              autoComplete="off"
              maxLength={animal ? 45 : undefined}
              disabled={busy}
              aria-invalid={!!error}
              aria-describedby={error ? 'guess-error' : undefined}
              type={animal ? 'text' : 'number'}
              min={animal ? undefined : lo}
              max={animal ? undefined : hi}
              required
              className="input min-w-24 flex-1 text-center text-xl font-black"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError('');
              }}
              placeholder={animal ? 'Name…' : lo === hi ? String(lo) : '?'}
            />
            <button className="btn !w-auto px-6" disabled={busy || !value.trim()}>
              Guess
            </button>
          </form>
        ) : (
          <div className="pill">⏳ {turnName ?? '…'} is guessing…</div>
        )}
        {error && (
          <p id="guess-error" role="alert" className="text-sm font-bold text-red-300">
            {error}
          </p>
        )}
      </div>

      {state.guesses.length > 0 && (
        <div className="glass-sm p-4">
          <div className="text-xs font-black uppercase tracking-wide text-white/65">
            {hard || solo ? 'Your guesses' : 'This round'}
          </div>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {[...state.guesses].reverse().map((g, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words text-white/70">
                  {g.name} guessed <strong className="text-white">{g.value}</strong>
                </span>
                <span className={g.dir === 'correct' ? 'font-black text-emerald-300' : 'text-white/65'}>
                  {g.dir === 'correct'
                    ? '✔ correct!'
                    : animal
                      ? '✕ miss'
                      : g.dir === 'higher'
                        ? '↑ higher'
                        : '↓ lower'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
