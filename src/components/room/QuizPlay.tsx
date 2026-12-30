'use client';
import { useMemo, useState } from 'react';
import QuizTicket from './QuizTicket';
import type { RoomBundle } from './RoomClient';
import { useRoundAction, useRoundDeadline } from './useRoundAction';
import { shuffle, isTurnBased } from '@/lib/game-utils';

export default function QuizPlay({ room, game, players, answers, prompt, userId, refresh, clockOffset }: RoomBundle) {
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
    { room, refresh, clockOffset }, revealed ? null : room.round_state?.deadline, 'advance',
  );
  const canAnswer = !revealed && !myAnswer && (!turnBased || isMyTurn) && secondsLeft !== 0;
  const awaitingReveal = !revealed && (turnBased ? !!turnAnswer : waitingFor === 0);

  const selected = turnBased ? turnAnswer : myAnswer;
  const actor = turnBased && !isMyTurn ? turnPlayer?.display_name ?? 'They' : 'You';
  if (!prompt) return <div role="status" className="glass p-6 text-white/60">Loading question…</div>;

  return (
    <div className="flex flex-col gap-3">
      <div className="quiz-ticket">
        <div className="ticket-head">
          <QuizTicket slug={game.slug} />
          {!revealed && secondsLeft !== null && (
            <div className="ticket-timer" data-urgent={secondsLeft <= 5} role="timer">
              <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="10" cy="10" r="8"/><path d="M10 5v5l4 2"/>
              </svg>
              {secondsLeft}s
            </div>
          )}
        </div>
        {content.emoji && <div className="max-w-full text-4xl leading-tight sm:text-6xl">{content.emoji}</div>}
        {(!content.emoji || !/^guess the movie[.!?]?$/i.test(content.question?.trim() ?? '')) &&
          <div className="quiz-question">{content.question}</div>}
        {game.config?.showHint && content.hint && !revealed && (
          <>
            <button className="quiz-hint" aria-expanded={showHint} onClick={() => setShowHint(!showHint)}>
              {showHint ? 'Hide hint' : 'Show hint 💡'}
            </button>
            {showHint && <p className="text-sm">{content.hint}</p>}
          </>
        )}
      </div>

      <div className={game.slug === 'mental-math-duel' ? 'grid grid-cols-2 gap-2.5' :
        options.length === 4 && options.every(option => option.length <= (['movie-trivia', 'mystery-card'].includes(game.slug) ? 28 : 16)) ? 'short-answers grid gap-2' : 'grid gap-2.5'}>
        {options.map((option, i) => {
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
              className={`option-btn quiz-option ${game.slug === 'mental-math-duel' ? '!text-center tabular-nums' : ''} ${cls}`}
              disabled={!canAnswer || busy}
              aria-pressed={picked}
              onClick={() => send('answer', { answer: option })}
            >
              {game.slug !== 'mental-math-duel' && <span className="quiz-letter" aria-hidden="true">{String.fromCharCode(65 + i)}</span>}
              <span>{option}</span>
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
