'use client';
import type { RoomBundle } from './RoomClient';
import { isTurnBased } from '@/lib/game-utils';

export default function Scoreboard({ room, game, players, userId, answers }: RoomBundle) {
  const state = room.round_state;
  const revealed = room.round_phase === 'revealed';
  const turnBased = isTurnBased(game.slug, game.type, room.mode);
  const waitingForBoth = game.type === 'predict' && state?.stage === 'collect';
  const challenge = game.type === 'chain' ? state?.challenge : null;
  const activeId = game.type === 'predict' && state?.stage === 'guess'
    ? players.find(p => p.profile_id !== room.turn_player_id)?.profile_id
    : room.turn_player_id;
  const completed = game.type === 'memory' ? state?.matched ?? 0
    : game.type === 'chain' ? state?.turnIndex ?? 0
      : room.current_round + Number(revealed);
  const progress = Math.min(100, Math.round(100 * completed / room.total_rounds));
  const unit = game.type === 'chain' ? 'Turn' : game.type === 'code' ? 'Code' : game.type === 'rule' ? 'Rule' : 'Round';
  return (
    <section className="glass p-3 sm:p-4" aria-label="Game scores and progress">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 font-bold"><span aria-hidden="true">{game.emoji}</span> Scores</h2>
        <span className="text-sm font-semibold text-white/70">{game.type === 'memory'
          ? `${completed} / ${room.total_rounds} pairs`
          : `${unit} ${Math.min(room.current_round + 1, room.total_rounds)} of ${room.total_rounds}`}</span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-2">
        {players.map(p => {
          const mine = p.profile_id === userId;
          const answered = answers.some(a => a.profile_id === p.profile_id);
          const isTurn = !revealed && turnBased && !waitingForBoth && !challenge && activeId === p.profile_id;
          const status = isTurn ? (mine ? 'Your turn' : 'Current turn')
            : !revealed && (waitingForBoth || !turnBased) && answered ? 'Locked in'
              : challenge?.votes?.[p.profile_id] ? 'Voted' : null;
          return (
            <div key={p.id} className="glass-sm flex min-w-0 flex-wrap items-center gap-x-2 px-3 py-2"
              style={isTurn ? { borderColor: 'var(--accent-cool)' } : undefined}>
              <span className="min-w-0 flex-1 text-sm font-semibold">{p.display_name}{mine ? ' (you)' : ''}</span>
              <strong key={p.score} className="score-change text-xl tabular-nums">{p.score}<span className="sr-only"> points</span></strong>
              {status && <p className="w-full text-xs font-semibold" style={{ color: 'var(--accent-cool)' }}>{status}</p>}
            </div>
          );
        })}
      </div>
      <div role="progressbar" aria-label="Game progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="progress-fill h-full w-full origin-left rounded-full" style={{ transform: `scaleX(${progress / 100})`, background: 'var(--accent-cool)' }} />
      </div>
    </section>
  );
}
