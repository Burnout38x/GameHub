'use client';
import { useEffect, useState } from 'react';
import type { RoomBundle } from './RoomClient';
import { useRoundAction } from './useRoundAction';
import { isTurnBased } from '@/lib/game-utils';
import { cardText, hasPicked, pickPoints, TRUTH_OR_DARE_VIBES, type DareKind } from '@/lib/truth-or-dare';

function formatTime(s: number) {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function PromptPlay({ room, game, players, answers, prompt, userId, refresh }: RoomBundle) {
  const { busy, error, send } = useRoundAction({ room, refresh });

  const cfg = game.config ?? {};
  const content = prompt?.content ?? {};
  const turnBased = isTurnBased(game.slug, game.type, room.mode);
  const isMyTurn = room.turn_player_id === userId;
  const turnPlayer = players.find((p) => p.profile_id === room.turn_player_id);
  const myAnswer = answers.find((a) => a.profile_id === userId);
  const revealed = room.round_phase === 'revealed';
  const picking = !!cfg.pickTruthOrDare;
  const picked = !picking || hasPicked(room.round_state, room.current_round);
  const pickedKind: DareKind | null = picking && picked ? room.round_state.pick.kind : null;
  const vibe = TRUTH_OR_DARE_VIBES[room.difficulty] ?? TRUTH_OR_DARE_VIBES.easy;
  const canAnswer = picked && !revealed && !myAnswer && (!turnBased || isMyTurn);
  const choices: string[] = cfg.optionsFromContent ? (content.choices ?? []) : (cfg.choices ?? []);

  // The active player controls one shared deadline, preserved across reloads.
  const timerLength = Number(cfg.timerSeconds) || 0;
  const deadline = room.round_state?.challengeDeadline as string | null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline || revealed) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [deadline, revealed]);
  const timeLeft = deadline ? Math.min(timerLength, Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000))) : timerLength;
  const running = !!deadline && timeLeft > 0;
  const waitingToStart = timerLength > 0 && !deadline;

  const awaitingReveal = !revealed && (turnBased ? answers.some(a => a.profile_id === room.turn_player_id) : answers.length === players.length);

  if (picking && !picked) {
    return (
      <div className="flex flex-col gap-3">
        <div className="pill mx-auto">{isMyTurn ? '🎯 Your turn!' : `${turnPlayer?.display_name ?? '…'}'s turn`}</div>
        <section className="glass flex flex-col items-center gap-4 p-6 text-center sm:p-8" aria-labelledby="pick-title">
          <span className="pill">{vibe.short}</span>
          {vibe.adults && <p className="text-sm text-white/65">18+ · Agree on boundaries. Only involve willing adults; you can always skip.</p>}
          <h2 id="pick-title" className="text-2xl font-black tracking-tight">{isMyTurn ? 'Truth or dare?' : `${turnPlayer?.display_name ?? 'The other player'} is choosing…`}</h2>
          <p className="text-sm text-white/65">A truth earns 1 point and a dare earns 2. You can skip either card.</p>
          {isMyTurn && <div className="grid w-full max-w-md grid-cols-2 gap-3">
            <button className="option-btn !min-h-28 text-center" disabled={busy} onClick={() => send('pick', { kind: 'truth' })}><span aria-hidden="true" className="block text-4xl">😇</span><strong className="mt-2 block text-lg">Truth</strong><span className="text-xs text-white/60">+1 point</span></button>
            <button className="option-btn !min-h-28 border-pink-400/50 text-center" disabled={busy} onClick={() => send('pick', { kind: 'dare' })}><span aria-hidden="true" className="block text-4xl">😈</span><strong className="mt-2 block text-lg">Dare</strong><span className="text-xs text-white/60">+2 points</span></button>
          </div>}
        </section>
        {error && <p role="alert" className="text-sm font-bold text-red-300">{error}</p>}
      </div>
    );
  }

  if (!prompt) return <div className="glass p-6 text-white/60">Loading prompt…</div>;

  const isWyr = !!cfg.optionsFromContent;

  return (
    <div className="flex flex-col gap-3">
      {turnBased && !revealed && (
        <div className="pill mx-auto">
          {isMyTurn ? '🎯 Your turn!' : `${turnPlayer?.display_name ?? '…'}'s turn`}
        </div>
      )}

      <div className="glass flex min-h-40 flex-col items-center justify-center gap-4 p-5 sm:p-7 text-center">
        {pickedKind ? <div className="flex flex-wrap justify-center gap-2"><span className="pill">{pickedKind === 'dare' ? '😈 Dare' : '😇 Truth'} · +{pickPoints(pickedKind)}</span>{content.heat && <span className="pill">{content.heat}</span>}</div> : content.category && <div className="pill">{content.category}</div>}
        {(cfg.adultsOnly || (picking && content.deck === 'after-dark')) && <p className="text-sm text-white/65">18+ · Agree on boundaries. Only involve willing adults; you can always skip.</p>}
        {picking && room.round_state?.pick?.fallback && <p className="text-sm text-amber-200">That deck ran out, so here is a {pickedKind} instead.</p>}
        <div className="text-2xl font-black leading-snug tracking-tight">{picking ? cardText(content.text) : content.text}</div>
        {isWyr && !revealed && <p className="text-sm text-white/70">If everyone chooses the same answer, you each earn 1 point.</p>}
        {cfg.countLabel && !revealed && <p className="text-sm text-white/70">Each “{cfg.countLabel}” adds 1 to your count.</p>}
        {timerLength > 0 && !revealed && (
          <div
            className={`text-5xl font-black tracking-tight ${
              timeLeft === 0 ? 'text-red-400' : timeLeft <= 10 ? 'text-orange-300' : 'text-emerald-300'
            }`}
          >
            {formatTime(timeLeft)}
          </div>
        )}
        {waitingToStart && canAnswer && <p className="text-sm text-white/70">Start the timer to play for 1 point or skip this challenge.</p>}
        {timerLength > 0 && timeLeft === 0 && !revealed && <p role="status" className="font-bold">Time’s up! {isMyTurn ? 'Mark how you did.' : 'Waiting for the result.'}</p>}
        {timerLength > 0 && !revealed && isMyTurn && (
          <div className="flex w-full max-w-xs gap-2">
            <button className="btn-secondary !py-2.5 text-sm" onClick={() => send('timer', { action: 'start' })} disabled={busy || running || timeLeft === 0}>
              ▶ Start
            </button>
            <button
              className="btn-secondary !py-2.5 text-sm"
              disabled={busy || !deadline}
              onClick={() => send('timer', { action: 'reset' })}
            >
              ↺ Reset
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {choices.map((choice) => {
          const mine = myAnswer?.answer?.value === choice;
          const locked = waitingToStart && choice === cfg.scoreChoice;
          return (
            <button
              key={choice}
              className={`option-btn text-center ${locked ? 'opacity-50 !border-dashed' : ''} ${mine ? 'border-pink-400/70 bg-pink-400/[0.15]' : ''}`}
              disabled={!canAnswer || busy || locked}
              aria-pressed={mine}
              onClick={() => send('answer', { answer: choice })}
            >
              {locked && <span aria-hidden="true">🔒 </span>}
              {waitingToStart && !locked ? 'Skip challenge' : choice}
            </button>
          );
        })}
      </div>

      {error && <p role="alert" className="text-sm font-bold text-red-300">{error}</p>}

      {awaitingReveal && (
        <button className="btn-secondary" disabled={busy} onClick={() => send('advance', { retryReveal: true })}>
          Reveal answers
        </button>
      )}
      {!revealed && !awaitingReveal && !turnBased && myAnswer && (
        <div className="glass-sm p-4 text-sm text-white/70">
          Locked in ✔ Waiting for {players.length - answers.length} more…
        </div>
      )}
      {!revealed && !awaitingReveal && turnBased && !isMyTurn && (
        <div className="glass-sm p-4 text-sm text-white/70">
          Waiting for {turnPlayer?.display_name ?? 'the other player'} to answer…
        </div>
      )}

      {revealed && (
        <div role="status" className="glass-sm p-4 text-sm leading-relaxed text-white/85">
          {isWyr && players.length > 1 ? (
            (room.round_state?.consensus ?? (answers.length === players.length && new Set(answers.map((a) => a.answer?.value)).size === 1)) ? (
              <strong>Everyone picked “{answers[0]?.answer?.value}”. +1 point each!</strong>
            ) : (
              <>
                <strong>Split decision!</strong>
                <ul className="mt-1 text-white/70">
                  {answers.map((a) => {
                    const p = players.find((pl) => pl.profile_id === a.profile_id);
                    return (
                      <li key={a.id}>
                        {p?.display_name}: {a.answer?.value}
                      </li>
                    );
                  })}
                </ul>
              </>
            )
          ) : (
            !answers.length ? <p>The player left after answering.</p> : answers.map((a) => {
              const p = players.find((pl) => pl.profile_id === a.profile_id);
              return (
                <p key={a.id}>
                  <strong>{p?.display_name}</strong>{' '}
                  {waitingToStart && a.answer?.value !== cfg.scoreChoice
                    ? 'skipped this challenge.'
                    : <>chose <strong>{a.answer?.value}</strong></>}
                  {a.points > 0 ? ` (+${a.points} ${a.points === 1 ? 'point' : 'points'})` : ''}
                </p>
              );
            })
          )}
        </div>
      )}

      {revealed && (
        <button className="btn" disabled={busy} onClick={() => send('advance')}>
          {room.current_round + 1 >= room.total_rounds ? 'Finish game 🏁' : 'Next →'}
        </button>
      )}
    </div>
  );
}
