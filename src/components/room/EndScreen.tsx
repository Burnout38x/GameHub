'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import FinalRound from './FinalRound';
import type { RoomBundle } from './RoomClient';
import type { MatchResult } from '@/lib/fortress/match';

// A battlefield win can be uncredited, and both players can earn a co-op win.
function battleOutcome(room: RoomBundle['room'], players: RoomBundle['players']) {
  const result = room.round_state?.result as MatchResult | undefined;
  if (!result) return { title: 'Battle complete', icon: '🏁' };
  if (result.winner === null) return { title: 'The battle ends in a draw', icon: '🤝' };
  if (room.mode === 'coop') return result.winner === 0
    ? { title: 'Team victory!', icon: '🏆' }
    : { title: 'The Machine wins', icon: '🤖' };
  const id = room.round_state.players?.[result.winner];
  const name = players.find(player => player.profile_id === id)?.display_name ?? (result.winner === 0 ? 'Host' : 'Challenger');
  return { title: `${name} wins!`, icon: '🏆' };
}

export default function EndScreen({ room, game, players, userId, controlsOnly = false, podium }: RoomBundle & { controlsOnly?: boolean; podium?: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const sorted = [...players].sort((a, b) => b.score - a.score);
  const shared = game.slug === 'would-you-rather' || game.slug === 'who-remembers';
  // Older standard rooms stored winner IDs even when every score was zero.
  // Live games and Fortress can award a win independently of leaderboard points.
  const scoreless = !podium && game.type !== 'battle' && sorted[0]?.score === 0;
  const winners = shared || scoreless ? [] : players.filter((p) => room.winner_ids.includes(p.profile_id));
  const iWon = winners.some(p => p.profile_id === userId);
  const solo = players.length === 1;
  const myScore = players.find(player => player.profile_id === userId)?.score ?? 0;
  const isHost = room.host_id === userId;

  const battle = game.type === 'battle' ? battleOutcome(room, players) : null;
  const sharedResult = game.slug === 'would-you-rather' ? 'Everyone agreed' : 'Your memories matched';
  const title = shared ? `${sharedResult} in ${sorted[0]?.score ?? 0} of ${room.total_rounds} ${room.total_rounds === 1 ? 'round' : 'rounds'}`
    : battle ? battle.title
    : solo ? 'Solo round complete 🎉'
    : winners.length > 1 ? "It's a tie! 🤝"
    : winners[0] ? `${winners[0].display_name} wins!` : 'No winner this game';

  async function rematch() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: room.game_id,
          difficulty: room.difficulty,
          totalRounds: room.total_rounds,
          mode: room.mode,
          isPublic: room.is_public,
          seatLimit: room.seat_limit ?? undefined,
          answerSeconds: room.answer_seconds,
          setup: game.type === 'memory' ? { theme: room.round_state.theme }
            : game.type === 'lagoon' ? { breeze: room.round_state.view?.breeze }
            : game.type === 'duet' ? { mode: room.round_state.view?.mode }
            : game.type === 'bowl' ? { section: room.round_state.view?.section }
            : game.type === 'dilemma' ? { topic: room.round_state.view?.topic } : undefined,
          rematchOf: room.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create rematch');
      router.push(`/room/${data.code}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not create a rematch.');
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-2 flex w-full max-w-xl flex-col gap-4 text-center">
      <div className="result-enter glass flex min-w-0 flex-col items-center gap-5 p-5 sm:p-8">
        {!controlsOnly && <>
        <div aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-2xl border border-white/15 text-4xl shadow-lg" style={{ background: 'linear-gradient(135deg, var(--surface), var(--surface-end))', boxShadow: 'inset 0 0 0 5px var(--surface), 0 10px 28px #00000015' }}>{shared ? '🤝' : battle ? battle.icon : solo ? '⭐' : winners.length > 1 ? '🤝' : winners.length ? '🏆' : '🏁'}</div>
        <div className="pill">{game.emoji} {game.name} · Complete</div>
        <h1 className="room-display min-w-0 max-w-full !mt-0 [overflow-wrap:anywhere]">{title}</h1>
        {!battle && !podium && !solo && winners.length > 0 && (
          <p className="max-w-sm text-sm text-white/70">{iWon ? 'You took the crown 👑' : 'Better luck next round!'}</p>
        )}
        {shared && <p className="max-w-sm text-sm text-white/75">
          Each match earns everyone one point. Wins and streaks stay the same.
        </p>}
        <FinalRound room={room} game={game} />
        {podium ? <div className="w-full min-w-0">
          {podium}
          <p className="mt-3 text-sm text-white/70">
            You earned {myScore} leaderboard {myScore === 1 ? 'point' : 'points'}.
            {game.type === 'racing' ? ' One point for finishing, plus one for a win.'
              : game.type === 'lagoon' ? ' Match points are divided by 100 and rounded.'
              : game.type === 'duet' ? '' : game.type === 'bowl' ? ' Each correct answer earns one. Match points decide the winner and include speed, streak and final question bonuses.' : game.type === 'dilemma' ? ' Match points are divided by 100 and rounded.' : ' Each hand won counts once.'}
          </p>
        </div> : <section className="w-full min-w-0" aria-labelledby="final-scores-title">
          <h2 id="final-scores-title" className="mb-3 text-left text-sm font-bold text-white/70">{shared ? 'Shared points' : battle ? 'Leaderboard points' : 'Final scores'}</h2>
          {battle && <p className="mb-3 text-left text-sm text-white/70">
            Fire at least once to earn a third of your fortress strength, rounded to the nearest point. A credited win adds 50 points.
            {room.mode === 'duel' && ' Both players must fire for a duel win to count.'}
          </p>}
          <ol className="grid w-full gap-2.5">
            {sorted.map((p) => {
              const rank = sorted.findIndex(other => other.score === p.score) + 1;
              const winner = winners.includes(p);
              return <li key={p.id} className="glass-sm flex min-w-0 items-center gap-3 !rounded-2xl p-4 text-left" style={winner ? { borderColor: 'var(--accent-cool)' } : undefined}>
                {!battle && !shared && (solo || winners.length > 0) && <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-xl" aria-label={solo ? 'Player' : `Rank ${rank}`}>{solo ? '⭐' : ['🥇', '🥈', '🥉'][rank - 1] ?? `#${rank}`}</span>}
                <div className="min-w-0 flex-1">
                  <p className="font-bold [overflow-wrap:anywhere]">{p.display_name}{p.profile_id === userId ? ' (you)' : ''}</p>
                  {winner && !solo && <p className="mt-0.5 text-xs font-semibold" style={{ color: 'var(--accent-cool)' }}>{battle ? 'Win credited' : winners.length > 1 ? 'Joint winner' : 'Winner'}</p>}
                </div>
                <div className="shrink-0 text-right"><strong className="text-3xl font-black tabular-nums">{p.score}</strong><span className="ml-1 text-xs text-white/65">{p.score === 1 ? 'pt' : 'pts'}</span></div>
              </li>;
            })}
          </ol>
        </section>}
        </>}
        {error && <p role="alert" className="text-sm font-bold text-red-300">{error}</p>}
        {room.round_state?.nextRoomCode && !isHost && (
          <Link href={`/room/${room.round_state.nextRoomCode}`} className="btn">
            🔁 Host started a rematch — join it!
          </Link>
        )}
        <div className="flex w-full flex-col gap-3 sm:flex-row">
          {isHost && (
            <button className="btn" disabled={busy} onClick={rematch}>
              {busy ? 'Creating…' : 'Rematch in a new room'}
            </button>
          )}
          <Link href="/games" className="btn-secondary">
            Pick another game
          </Link>
        </div>
        <Link href="/leaderboard" className="text-sm font-bold text-indigo-300">
          See the global leaderboard →
        </Link>
      </div>
    </div>
  );
}
