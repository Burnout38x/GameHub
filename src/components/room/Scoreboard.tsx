'use client';
import { useState } from 'react';
import { peerJudged } from '@/lib/two-minute';
import type { RoomBundle } from './RoomClient';
import { isTurnBased } from '@/lib/game-utils';

export default function Scoreboard({ room, game, players, userId, answers }: RoomBundle) {
  const [expanded,setExpanded] = useState(false);
  const state = room.round_state;
  const peerVote = peerJudged(game.slug);
  const revealed = room.round_phase === 'revealed';
  const turnBased = isTurnBased(game.slug, game.type, room.mode);
  const waitingForBoth = game.type === 'predict' && state?.stage === 'collect';
  const challenge = game.type === 'chain' ? state?.challenge : null;
  const activeId = game.type === 'predict' && state?.stage === 'guess'
    ? players.find(p => p.profile_id !== room.turn_player_id)?.profile_id
    : room.turn_player_id;
  const largeGroup = players.length > 4;
  const turnToShow = turnBased && !waitingForBoth && !challenge && activeId !== userId &&
    players.some(p => p.profile_id === activeId) ? activeId : null;
  const rival = turnToShow ?? players.filter(p => p.profile_id !== userId).sort((a,b) => b.score - a.score)[0]?.profile_id;
  const visible = !largeGroup || expanded ? players : players.filter(p => p.profile_id === userId || p.profile_id === rival);
  const completed = game.type === 'memory' ? state?.matched ?? 0
    : game.type === 'chain' ? state?.turnIndex ?? 0
      : room.current_round + Number(revealed);
  const progress = Math.min(100, Math.round(100 * completed / Math.max(1, room.total_rounds)));
  const unit = game.type === 'chain' ? 'Turn' : game.type === 'code' ? 'Code' : game.type === 'rule' ? 'Rule' : 'Round';
  return (
    <section className="round-score" aria-label="Game scores and progress">
      <div className="round-score-line">
        {largeGroup ? (
          <button className="score-expand" aria-controls="room-scores" aria-expanded={expanded}
            onClick={() => setExpanded(value => !value)}>
            {expanded ? 'Show fewer scores' : `Show all ${players.length} scores`} <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
          </button>
        ) : <h2 className="min-w-0 font-bold">Scores</h2>}
        <span className="text-sm font-semibold text-white/70">{game.type === 'memory'
          ? `${completed} / ${room.total_rounds} pairs`
          : `${unit} ${Math.min(room.current_round + 1, room.total_rounds)} of ${room.total_rounds}`}</span>
      </div>
      <div className="round-seats" id="room-scores">
        {visible.map(p => {
          const mine = p.profile_id === userId;
          const answered = answers.some(a => a.profile_id === p.profile_id);
          const isTurn = !revealed && turnBased && !waitingForBoth && !challenge && activeId === p.profile_id;
          const status = isTurn ? (mine ? 'Your turn' : 'Current turn')
            : !revealed && peerVote ? (answered ? 'Voted' : 'Judge')
            : !revealed && (waitingForBoth || !turnBased) && answered ? 'Locked in'
              : challenge?.votes?.[p.profile_id] ? 'Voted' : null;
          return (
            <div key={p.id} className="round-seat" data-turn={isTurn}
              style={isTurn ? { borderColor: 'var(--accent-cool)' } : undefined}>
              <span className="min-w-0 flex-1 text-sm font-semibold">{p.display_name}{mine ? ' (you)' : ''}</span>
              <strong key={p.score} className="score-change text-xl tabular-nums">{p.score}<span className="sr-only"> points</span></strong>
              {status && <p className="w-full text-xs font-semibold" style={{ color: 'var(--accent-cool)' }}>{status}</p>}
            </div>
          );
        })}
      </div>
      <div role="progressbar" style={room.total_rounds > 1 && room.total_rounds <= 25 ? { maskImage: `repeating-linear-gradient(90deg,#000 0 calc(${100/room.total_rounds}% - 3px),transparent 0 ${100/room.total_rounds}%)` } : undefined} aria-label="Game progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
        <div className="progress-fill h-full w-full origin-left rounded-full" style={{ transform: `scaleX(${progress / 100})`, background: 'var(--accent-cool)' }} />
      </div>
    </section>
  );
}
