'use client';
import { useEffect, useState } from 'react';
import type { RoomBundle } from './RoomClient';
import { useRoundAction } from './useRoundAction';

export default function MemoryPlay({ room, players, userId, refresh }: RoomBundle) {
  const { busy, error, send } = useRoundAction({ room, refresh });
  const [settledPair, setSettledPair] = useState<string | null>(null);

  const state = room.round_state as {
    theme: string;
    cards: { emoji: string; name: string; matched: boolean }[];
    flipped: number[];
    lastPair: { a: number; b: number; matched: boolean } | null;
    moves: number;
  };
  const isMyTurn = room.turn_player_id === userId;
  const turnPlayer = players.find((p) => p.profile_id === room.turn_player_id);

  // Derive visibility from the current pair; only the expiry changes local state.
  // Equivalent polling snapshots keep the same identity and never restart the peek.
  const pairKey = state?.lastPair && !state.lastPair.matched
    ? `${state.moves}:${state.lastPair.a}:${state.lastPair.b}` : null;
  const peek = pairKey && pairKey !== settledPair ? state.lastPair : null;
  useEffect(() => {
    if (!pairKey) return;
    const timer = setTimeout(() => setSettledPair(pairKey), 1100);
    return () => clearTimeout(timer);
  }, [pairKey]);

  if (!state?.cards) return <div className="glass p-6 text-white/60">Setting up the board…</div>;

  const cols = state.cards.length <= 24 ? 'grid-cols-4' : 'grid-cols-5';

  const fromFlip = state.moves * 2 + state.flipped.length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="pill">
          {isMyTurn ? (state.flipped.length ? 'Find its match' : 'Choose a card') : `${turnPlayer?.display_name ?? '…'}'s turn`}
        </div>
        <div className="pill">🃏 {state.theme} · {state.moves} {state.moves === 1 ? 'move' : 'moves'}</div>
      </div>

      <div className={`mx-auto grid w-full max-w-md gap-1.5 sm:gap-2 ${cols}`}>
        {state.cards.map((card, i) => {
          const faceUp = card.matched || state.flipped.includes(i) || peek?.a === i || peek?.b === i;
          return (
            <button
              key={i}
              onClick={() => send('memory', { index: i, fromFlip })}
              aria-label={faceUp ? `${card.name ?? card.emoji}${card.matched ? ", matched" : ""}` : `Face-down card ${i + 1}`}
              disabled={!isMyTurn || faceUp || busy || !!peek || state.flipped.length >= 2}
              className={`aspect-square min-w-0 rounded-xl border text-2xl transition-colors sm:text-4xl ${
                card.matched
                  ? 'border-emerald-400/60 bg-emerald-400/[0.15]'
                  : faceUp
                    ? 'border-white/[0.2] bg-white/[0.14]'
                    : 'border-white/[0.13] bg-gradient-to-br from-indigo-300/25 to-pink-300/15 hover:from-indigo-300/35'
              } ${!isMyTurn && !faceUp ? 'cursor-not-allowed opacity-80' : ''}`}
            >
              {faceUp ? card.emoji : '❓'}
            </button>
          );
        })}
      </div>

      {error && <p role="alert" className="text-sm font-bold text-red-300">{error}</p>}
      {state.lastPair && (
        <div className="glass-sm p-3 text-center text-sm text-white/70">
          {state.lastPair.matched ? 'Match found! +1 point and another turn.' : players.length === 1 ? 'No match. Try another pair.' : 'No match. Turn passes.'}
        </div>
      )}
    </div>
  );
}
