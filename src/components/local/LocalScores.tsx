import Link from 'next/link';
import { rankPlayers } from '@/lib/local-games/logic';

type Scores = { players: string[]; scores: number[] };

export function LocalScores({ players, scores, active, locked = [] }: Scores & {
  active?: number | null;
  locked?: number[];
}) {
  return (
    <ul aria-label="Scores" className={`grid gap-2 ${players.length === 2 || players.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
      {players.map((player, i) => (
        <li key={player} aria-current={active === i ? 'true' : undefined}
          className="glass-sm flex min-w-0 flex-col items-center justify-between gap-0.5 px-2 py-1.5 aria-current:outline-2 aria-current:outline-[var(--accent-cool)] sm:flex-row sm:gap-2 sm:px-3">
          <span className="max-w-full truncate text-sm font-semibold text-white/80" title={player}>
            {locked.includes(i) && <span role="img" aria-label="Locked out">🔒 </span>}{player}
          </span>
          <strong className="text-lg tabular-nums">{scores[i]}</strong>
        </li>
      ))}
    </ul>
  );
}

export function LocalResults({ players, scores, title, onReplay }: Scores & { title: string; onReplay: () => void }) {
  const ranked = rankPlayers(players, scores);
  const tied = ranked[1]?.rank === 1;
  return (
    <section aria-labelledby="local-result" className="glass mx-auto max-w-xl p-5 sm:p-7">
      <p className="eyebrow">Final scores</p>
      <h1 id="local-result" className="mt-2 text-3xl font-black tracking-tight">{title}</h1>
      <ol className="my-5 grid gap-2">
        {ranked.map(({ rank, name, score }) => (
          <li key={name} className="glass-sm flex items-center gap-3 p-3">
            <span className="text-xl">{rank === 1 ? '🏆' : `#${rank}`}</span>
            <div className="min-w-0 flex-1">
              <strong>{name}</strong>
              {rank === 1 && <div className="text-sm text-[var(--accent-cool)]">{tied ? 'Joint winner' : 'Winner'}</div>}
            </div>
            <div className="text-sm font-semibold tabular-nums">{score} points</div>
          </li>
        ))}
      </ol>
      <button className="btn" onClick={onReplay}>Play again</button>
      <Link href="/games" className="btn-secondary mt-2">All games</Link>
    </section>
  );
}
