'use client';
import { useMemo, useState } from 'react';
import type { RoomBundle } from './RoomClient';
import { useRoundAction, useRoundDeadline } from './useRoundAction';
import { shuffle, isTurnBased } from '@/lib/game-utils';

export default function QuizPlay({ room, game, players, answers, prompt, userId, refresh }: RoomBundle) {
  const { busy, error, send } = useRoundAction({ room, refresh });
  const [showHint, setShowHint] = useState(false);

  const content = prompt?.content ?? {};
  // Stable shuffle per prompt so options don't jump around on refetches.
  const options: string[] = useMemo(
    () => shuffle(content.options ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prompt?.id]
  );

  const myAnswer = answers.find((a) => a.profile_id === userId);
  const revealed = room.round_phase === 'revealed';
  const waitingFor = players.length - answers.length;

  const turnBased = isTurnBased(game.slug, game.type, room.mode);
  const isMyTurn = room.turn_player_id === userId;
  const turnPlayer = players.find((p) => p.profile_id === room.turn_player_id);
  const turnAnswer = answers.find((a) => a.profile_id === room.turn_player_id);

  const { seconds: secondsLeft, retrying } = useRoundDeadline(
    { room, refresh }, revealed ? null : room.round_state?.deadline, 'advance',
  );
  const canAnswer = !revealed && !myAnswer && (!turnBased || isMyTurn) && secondsLeft !== 0;
  const awaitingReveal = !revealed && (turnBased ? !!turnAnswer : waitingFor === 0);

  const selected = turnBased ? turnAnswer : myAnswer;
  const actor = turnBased && !isMyTurn ? turnPlayer?.display_name ?? 'They' : 'You';
  if (!prompt) return <div role="status" className="glass p-6 text-white/60">Loading question…</div>;

  return (
    <div className="flex flex-col gap-3">
      {!revealed && (turnBased || secondsLeft !== null) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {turnBased && (
            <div className="pill">
              {isMyTurn ? '🎯 Your turn!' : `${turnPlayer?.display_name ?? '…'}'s turn`}
            </div>
          )}
          {!turnBased && <span className="text-sm text-white/70">{answers.length} of {players.length} answered</span>}
          {secondsLeft !== null && (
            <div className={`pill ${secondsLeft <= 5 ? '!border-red-400/60 !text-red-300' : ''}`}>
              ⏱ {secondsLeft}s
            </div>
          )}
        </div>
      )}
      <div className="glass flex min-h-32 flex-col items-center justify-center gap-3 p-5 text-center sm:min-h-44">
        {game.slug === 'mystery-card' && <span className="eyebrow">What am I?</span>}
        {game.slug === 'reverse-definition' && <span className="eyebrow">Find the word</span>}
        {content.emoji && <div className="max-w-full text-4xl leading-tight sm:text-6xl">{content.emoji}</div>}
        <div className={game.slug === 'mental-math-duel' ? 'text-3xl font-bold tabular-nums' : 'text-xl font-bold leading-snug tracking-tight sm:text-2xl'}>
          {content.question}
        </div>
        {game.config?.showHint && content.hint && !revealed && (
          <>
            <button className="min-h-11 text-sm font-bold text-amber-200" aria-expanded={showHint} onClick={() => setShowHint(!showHint)}>
              {showHint ? 'Hide hint' : 'Show hint 💡'}
            </button>
            {showHint && <p className="text-sm text-white/75">{content.hint}</p>}
          </>
        )}
      </div>

      <div className={game.slug === 'mental-math-duel' ? 'grid grid-cols-2 gap-2.5' : 'grid gap-2.5'}>
        {options.map((option) => {
          const picked = selected?.answer?.value === option;
          const cls = revealed
            ? option === content.answer
              ? 'option-correct'
              : picked
                ? 'option-wrong'
                : ''
            : picked
              ? 'border-indigo-300/70 bg-indigo-400/[0.15]'
              : '';
          return (
            <button
              key={option}
              className={`option-btn ${game.slug === 'mental-math-duel' ? '!text-center tabular-nums' : ''} ${cls}`}
              disabled={!canAnswer || busy}
              aria-pressed={picked}
              onClick={() => send('answer', { answer: option })}
            >
              {option}
              {revealed && option === content.answer && <span className="float-right text-emerald-300">✓ Correct</span>}
              {revealed && picked && option !== content.answer && <span className="float-right text-red-300">✕ Picked</span>}
            </button>
          );
        })}
      </div>

      {retrying && <p role="status" className="text-sm text-amber-200">Connection interrupted. Retrying the round timer…</p>}
      {error && <p role="alert" className="text-sm font-bold text-red-300">{error}</p>}

      {awaitingReveal && (
        <button className="btn-secondary" disabled={busy} onClick={() => send('advance', { retryReveal: true })}>
          Reveal answers
        </button>
      )}
      {!revealed && !awaitingReveal && !turnBased && myAnswer && (
        <div className="glass-sm p-4 text-sm text-white/70">
          Answer locked in ✔ Waiting for {waitingFor} more player{waitingFor === 1 ? '' : 's'}…
        </div>
      )}

      {!revealed && !awaitingReveal && turnBased && !isMyTurn && (
        <div className="glass-sm p-4 text-sm text-white/70">
          Waiting for {turnPlayer?.display_name ?? '…'} to answer…
        </div>
      )}

      {revealed && (
        <div role="status" className="glass-sm p-4 text-sm leading-relaxed text-white/85">
          <strong>
            {!selected
              ? `${room.answer_seconds ? 'Time’s up.' : 'No answer recorded.'} The answer was ${content.answer}.`
              : selected.is_correct
                ? `${actor} got it right! +1 point`
                : `${actor} picked “${selected.answer.value}”. The answer was ${content.answer}.`}
          </strong>
          {game.config?.showFact && content.fact && (
            <p className="mt-1 text-white/70">💡 {content.fact}</p>
          )}
          {!turnBased && (
            <div className="mt-2 text-xs text-white/65">
              {answers.filter((a) => a.is_correct).length} of {players.length} got it right
            </div>
          )}
        </div>
      )}

      {revealed && (
        <button className="btn" disabled={busy} onClick={() => send('advance')}>
          {room.current_round + 1 >= room.total_rounds ? 'Finish game 🏁' : 'Next question →'}
        </button>
      )}
    </div>
  );
}
