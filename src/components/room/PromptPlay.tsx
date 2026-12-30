'use client';
import type { RoomBundle } from './RoomClient';
import { useRoundAction, useRoomTime } from './useRoundAction';
import { majority, peerJudged, TRUTH_OR_DARE, type ChallengeDecision } from '@/lib/two-minute';
import { isTurnBased } from '@/lib/game-utils';
import { cardText, hasPicked, pickPoints, TRUTH_OR_DARE_VIBES, type DareKind } from '@/lib/truth-or-dare';

function formatTime(s: number) {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function PromptPlay({ room, game, players, answers, prompt, userId, refresh, clockOffset }: RoomBundle) {
  const { busy, error, send } = useRoundAction({ room, refresh });

  const cfg = game.config ?? {};
  const content = prompt?.content ?? {};
  const turnBased = isTurnBased(game.slug, game.type, room.mode);
  const isMyTurn = room.turn_player_id === userId;
  const turnPlayer = players.find((p) => p.profile_id === room.turn_player_id);
  const myAnswer = answers.find((a) => a.profile_id === userId);
  const revealed = room.round_phase === 'revealed';
  const picking = game.slug === TRUTH_OR_DARE || !!cfg.pickTruthOrDare;
  const picked = !picking || hasPicked(room.round_state, room.current_round);
  const pickedKind: DareKind | null = picking && picked ? room.round_state.pick.kind : null;
  const vibe = TRUTH_OR_DARE_VIBES[room.difficulty] ?? TRUTH_OR_DARE_VIBES.easy;
  const canAnswer = picked && !revealed && !myAnswer && (!turnBased || isMyTurn);
  const choices: string[] = cfg.optionsFromContent ? (content.choices ?? []) : (cfg.choices ?? []);

  // The active player controls one shared deadline, preserved across reloads.
  const timerLength = Number(cfg.timerSeconds) || 0;
  const deadline = room.round_state?.challengeDeadline as string | null;
  const now = useRoomTime(revealed ? null : deadline, clockOffset);
  const timeLeft = deadline ? Math.min(timerLength, Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000))) : timerLength;
  const running = !!deadline && timeLeft > 0;
  const waitingToStart = timerLength > 0 && !deadline;

  const awaitingReveal = !revealed && (turnBased ? answers.some(a => a.profile_id === room.turn_player_id) : answers.length === players.length);

  if (picking && !picked) {
    return (
      <div className="flex flex-col gap-3">
        <section className="glass truth-chooser flex flex-col items-center gap-4 p-6 text-center sm:p-8" aria-labelledby="pick-title">
          <span className="pill">{vibe.short}</span>
          {vibe.adults && <p className="text-sm text-white/65">18+ · Agree on boundaries first. Only involve willing adults. You can always skip.</p>}
          <h2 id="pick-title" className="text-2xl font-black tracking-tight">{isMyTurn ? 'Truth or dare?' : `${turnPlayer?.display_name ?? 'The other player'} is choosing…`}</h2>
          <p className="text-sm text-white/65">Only the other players vote. Majority approval earns 1 point for a truth or 2 for a dare. Either card can be skipped.</p>
          {isMyTurn && <div className="grid w-full max-w-md grid-cols-2 gap-3">
            <button className="option-btn !min-h-28 text-center" disabled={busy} onClick={() => send('pick', { kind: 'truth' })}><span aria-hidden="true" className="block text-4xl">😇</span><strong className="mt-2 block text-lg">Truth</strong><span className="text-xs text-white/85">+1 point</span></button>
            <button className="option-btn !min-h-28 border-pink-400/50 text-center" disabled={busy} onClick={() => send('pick', { kind: 'dare' })}><span aria-hidden="true" className="block text-4xl">😈</span><strong className="mt-2 block text-lg">Dare</strong><span className="text-xs text-white/85">+2 points</span></button>
          </div>}
        </section>
        {error && <p role="alert" className="text-sm font-bold text-red-300">{error}</p>}
      </div>
    );
  }

  if (!prompt) return <div className="glass p-6 text-white/60">Loading prompt…</div>;

  const clock = timerLength > 0 && !revealed && (
    <div className="party-clock" role="timer" aria-label={`${timeLeft} seconds left`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="46" strokeOpacity=".18" />
        <circle cx="50" cy="50" r="46" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - 100 * timeLeft / timerLength} />
      </svg>
      {formatTime(timeLeft)}
    </div>
  );

  if (peerJudged(game.slug)) {
    const actorId = room.turn_player_id;
    const actor = turnPlayer?.display_name ?? 'The performer';
    const judges = players.length - 1;
    const active = picking || !!deadline;
    const points = pickedKind ? pickPoints(pickedKind) : 1;
    const question = pickedKind === 'truth' ? 'answer the question' : pickedKind === 'dare' ? 'do the dare' : 'finish in time';
    const verdict: ChallengeDecision | undefined = room.round_state.challengeVerdict;
    const vote = (answer: 'Skip' | 'Approve' | 'Deny') => send('answer', { answer, actorId });
    const ready = room.round_state.challengeReady;
    const canJudge = !revealed && !ready && active && !myAnswer && !isMyTurn;
    return (
      <div className="flex flex-col gap-3 text-center [overflow-wrap:anywhere]">
        <section className="glass party-card flex flex-col items-center gap-3 p-5 sm:p-7" aria-label="Challenge">
          <div className="judge-role">
            <span>{revealed ? 'Result' : isMyTurn ? 'Your turn' : 'You’re a judge'}</span>
            <span>{pickedKind ? (pickedKind === 'dare' ? '😈 Dare · +2' : '😇 Truth · +1') : '2 minutes · +1'}</span>
          </div>
          {picking && content.deck === 'after-dark' && <p className="text-sm">18+ · Only involve willing adults. You can skip this card.</p>}
          {picking && room.round_state.pick.fallback && <p className="text-sm">That deck ran out, so here is a {pickedKind} instead.</p>}
          <h2 className="party-question">{picking ? cardText(content.text) : content.text}</h2>
          {clock}
          {revealed ? (
            <div role="status">
              <strong className="text-xl text-[#ffdda8]">{verdict?.result ?? 'Challenge over'}</strong>
              {verdict && <p className="mt-1">{actor} · {verdict.result === 'Approved' ? (points === 2 ? '+2 points' : '+1 point') : 'No point'}</p>}
              {verdict && verdict.result !== 'Skipped' && <p className="mt-1 text-sm">{verdict.approvals} approved · {verdict.denials} denied</p>}
            </div>
          ) : ready ? (
            <p role="status">Decision recorded</p>
          ) : !active ? (
            <p className="text-sm">{isMyTurn ? judges === 1 ? 'Start when you’re ready. Only the other player can judge your act.' : 'Start when you’re ready. Only the other players can judge your act.' : `Watch ${actor} once the timer starts.`}</p>
          ) : (
            <div role="status">
              {!picking && timeLeft === 0 && <p className="mb-1 font-bold">Time’s up!</p>}
              <p className="font-bold">{isMyTurn
                ? judges === 1 ? `${players.find(p=>p.profile_id!==userId)?.display_name} decides. You cannot judge yourself.` : 'The other players decide. You cannot judge yourself.'
                : myAnswer ? `You voted to ${myAnswer.answer.value.toLowerCase()}.` : `Did ${actor} ${question}?`}</p>
              {judges > 1 && <p className="mt-1 text-sm">{answers.length} of {judges} voted · {majority(judges)} approvals needed{judges % 2 === 0 && '. A tie earns no point.'}</p>}
            </div>
          )}
        </section>
        {revealed ? (
          <button className="btn" disabled={busy} onClick={() => send('advance')}>
            {room.current_round + 1 >= room.total_rounds ? 'Finish game 🏁' : 'Next →'}
          </button>
        ) : ready ? (
          <button className="btn-secondary" disabled={busy} onClick={() => send('advance', { retryReveal: true })}>Show result</button>
        ) : canJudge ? (
          <div className="grid grid-cols-2 gap-2">
            <button className="btn !bg-[#98ebc6] !text-[#10332d]" disabled={busy} onClick={() => vote('Approve')}><span aria-hidden="true">✓</span> Approve</button>
            <button className="btn !bg-[#ffb8ac] !text-[#501e27]" disabled={busy} onClick={() => vote('Deny')}><span aria-hidden="true">✕</span> Deny</button>
          </div>
        ) : isMyTurn && picking ? (
          <button className="btn-secondary" disabled={busy} onClick={() => vote('Skip')}>Skip card · 0 points</button>
        ) : isMyTurn && !deadline && (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button className="btn !bg-[#ffdda8] !text-[#312330]" disabled={busy} onClick={() => send('timer', { action: 'start' })}>▶ Start</button>
            <button className="btn-secondary" disabled={busy} onClick={() => vote('Skip')}>Skip challenge</button>
          </div>
        )}
        {error && <p role="alert" className="text-sm font-bold text-red-300">{error}</p>}
      </div>
    );
  }

  const isWyr = !!cfg.optionsFromContent;

  return (
    <div className="flex flex-col gap-3">
      <div className="glass party-card flex min-h-40 flex-col items-center justify-center gap-4 p-5 sm:p-7 text-center">
        {content.category && <div className="pill">{content.category}</div>}
        {(cfg.adultsOnly || (picking && content.deck === 'after-dark')) && <p className="text-sm text-white/65">18+ · Agree on boundaries first. Only involve willing adults. You can always skip.</p>}
        <div className="party-question">{picking ? cardText(content.text) : content.text}</div>
        {isWyr && !revealed && <p className="text-sm text-white/70">If everyone chooses the same answer, you each earn 1 point.</p>}
        {cfg.countLabel && !revealed && <p className="text-sm text-white/70">Each “{cfg.countLabel}” adds one to your count. Everyone will see your answer.</p>}
        {clock}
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

      <div className="party-choices grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {choices.map((choice, index) => {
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
              {isWyr && <span className="either" aria-hidden="true">{index === 0 ? 'A' : 'B'}</span>}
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
                <div className="split-result">{choices.map((option, i) => {
                  const count = answers.filter(a => a.answer?.value === option).length;
                  return <span key={option}>{i === 0 ? 'A' : 'B'} · {count} of {answers.length}
                    <meter min={0} max={Math.max(1, answers.length)} value={count} aria-label={option} />
                  </span>;
                })}</div>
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
