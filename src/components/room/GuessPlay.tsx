'use client';
import { useState } from 'react';
import type { RoomBundle } from './RoomClient';
import { guessRange, numberPoints } from '@/lib/round-rules';
import { useRoundAction } from './useRoundAction';

export default function GuessPlay({ room, players, userId, refresh }: RoomBundle) {
  const { busy, error, send, setError } = useRoundAction({ room, refresh });
  const [value, setValue] = useState('');

  const state = room.round_state as {
    min: number;
    max: number;
    guesses: { by: string; name: string; value: number; dir: string }[];
    guessRound: number;
    lastWin?: { name: string; secret: number; points: number };
  };
  const isMyTurn = room.turn_player_id === userId;
  const turnPlayer = players.find((p) => p.profile_id === room.turn_player_id);

  const { low: lo, high: hi } = guessRange(state);
  const recent = state.guesses.at(-1);
  const points = numberPoints(state.guesses.length + 1);
  const span = Math.max(1, state.max - state.min + 1);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isMyTurn || busy) return;
    if (await send('guess', { value: Number(value) })) setValue('');
  }

  return (
    <div className="flex flex-col gap-3">
      {state.lastWin && (
        <div className="glass-sm p-3 text-center text-sm text-emerald-300">
          🎉 {state.lastWin.name} found {state.lastWin.secret} and scored +{state.lastWin.points}!
        </div>
      )}

      <div className="number-board glass flex flex-col items-center gap-4 p-5 text-center">
        <div role="status" className="w-full">
          <h2 className="text-sm font-semibold text-white/70">{lo === hi ? 'Only one number left' : 'Possible numbers'}</h2>
          <p className="mt-2 text-4xl font-black tabular-nums" style={{ color: 'var(--accent-cool)' }}>
            {lo === hi ? lo : `${lo} – ${hi}`}
          </p>
          <div className="range-ruler" aria-hidden="true">
            <i style={{ left: `${(lo-state.min)*100/span}%`, width: `${(hi-lo+1)*100/span}%` }} />
          </div>
          <div className="range-scale"><span>{state.min}</span><strong>{hi-lo+1} left</strong><span>{state.max}</span></div>
          {recent && recent.dir !== 'correct' && <div className="range-feedback">
            {recent.name} tried {recent.value} · {recent.dir === 'higher' ? 'Go higher ↑' : 'Go lower ↓'}
          </div>}
          <p className="mt-2 text-sm text-white/70">Guess {state.guesses.length + 1} is worth {points} {points === 1 ? 'point' : 'points'}.</p>
        </div>

        {isMyTurn ? (
          <form onSubmit={submit} className="flex w-full max-w-xs flex-wrap gap-2">
            <label htmlFor="number-guess" className="w-full text-left text-sm font-semibold">Your guess</label>
            <input
              id="number-guess"
              inputMode="numeric"
              disabled={busy}
              aria-invalid={!!error}
              aria-describedby={error ? "guess-error" : undefined}
              type="number"
              min={lo}
              max={hi}
              required
              className="input min-w-24 flex-1 text-center text-xl font-black"
              value={value}
              onChange={(e) => { setValue(e.target.value); setError(''); }}
              placeholder={lo === hi ? String(lo) : '?'}
            />
            <button className="btn !w-auto px-6" disabled={busy || !value}>
              Guess
            </button>
          </form>
        ) : (
          <div className="pill">⏳ {turnPlayer?.display_name ?? '…'} is guessing…</div>
        )}
        {error && <p id="guess-error" role="alert" className="text-sm font-bold text-red-300">{error}</p>}
      </div>

      {state.guesses.length > 0 && (
        <div className="glass-sm p-4">
          <div className="text-xs font-black uppercase tracking-wide text-white/65">This round</div>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {[...state.guesses].reverse().map((g, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 text-white/70">
                  {g.name} guessed <strong className="text-white">{g.value}</strong>
                </span>
                <span className={g.dir === 'correct' ? 'font-black text-emerald-300' : 'text-white/65'}>
                  {g.dir === 'correct' ? '✔ correct!' : g.dir === 'higher' ? '↑ higher' : '↓ lower'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
