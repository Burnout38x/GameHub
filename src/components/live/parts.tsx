'use client';
import s from './Live.module.css';

/** Small pieces shared by the live game screens. */

export function CountdownRing({ deadline, seconds, now, color = 'var(--accent)' }: { deadline: number; seconds: number; now: number; color?: string }) {
  const left = now ? Math.min(seconds * 1000, Math.max(0, deadline - now)) : seconds * 1000;
  const fraction = Math.min(1, left / Math.max(1, seconds * 1000));
  const shown = Math.ceil(left / 1000);
  const circumference = 2 * Math.PI * 23;
  const urgent = shown <= 5;
  return (
    <div className={`${s.ring} ${urgent ? s.urgent : ''}`} role="timer" aria-label={`${shown} seconds left`}>
      <svg viewBox="0 0 54 54" aria-hidden="true">
        <circle className={s.ringTrack} cx="27" cy="27" r="23" />
        <circle className={s.ringFill} cx="27" cy="27" r="23" stroke={urgent ? '#f87171' : color} strokeDasharray={circumference} strokeDashoffset={circumference * (1 - fraction)} />
      </svg>
      <span className={s.ringText} aria-hidden="true">{shown}</span>
    </div>
  );
}

export interface BoardRow { id: string; name: string; points: number; gain?: number; note?: string }

type Unit = 'hands' | 'pts' | 'reads';
function score(points: number, unit?: Unit) {
  if (!unit) return points.toLocaleString();
  return points.toLocaleString() + ' ' + (points === 1 ? unit.slice(0, -1) : unit);
}

export function Standings({ rows, me, title = 'Standings', unit }: { rows: BoardRow[]; me: string; title?: string; unit?: Unit }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-xs font-black uppercase tracking-widest text-white/60">{title}</h3>
      <ol className={s.board}>
        {rows.map((row, index) => (
          <li key={row.id} className={`${s.row} ${row.id === me ? s.rowMe : ''}`} style={{ animationDelay: `${index * 60}ms` }}>
            <span className={s.rank}>{rows.findIndex(entry => entry.points === row.points) + 1}</span>
            <span className={s.name}>{row.name}{row.id === me ? ' (you)' : ''}{row.note ? <span className="ml-2 text-xs font-bold text-white/60">{row.note}</span> : null}</span>
            {row.gain ? <span className={s.gain}>+{row.gain}</span> : null}
            <span className={s.pts}>{score(row.points, unit)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Podium({ rows, unit }: { rows: BoardRow[]; unit: Unit }) {
  if (rows.length < 2 || rows.length > 3 || new Set(rows.map(row => row.points)).size < rows.length) {
    return <div className={s.card}><Standings rows={rows} me="" title="Final standings" unit={unit} /></div>;
  }
  return (
    <div className={s.card}>
      <h2 className="mb-4 text-center text-2xl font-black">Final standings</h2>
      <ol className={s.podium} aria-label="Podium">
        {rows.map((row, index) => (
          <li key={row.id} className={s.step}>
            <span className="text-2xl" aria-hidden="true">{['👑', '🥈', '🥉'][index]}</span>
            <span className="max-w-full text-sm font-black [overflow-wrap:anywhere]">{row.name}</span>
            <span className="text-xs font-bold text-white/65">{score(row.points, unit)}</span>
            {row.note && <span className="text-xs text-white/75">{row.note}</span>}
            <div className={`${s.block} ${[s.p1, s.p2, s.p3][index]}`} aria-hidden="true">{index + 1}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function MuteButton({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
  return <button type="button" className={s.iconBtn} onClick={onToggle} aria-pressed={muted} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>{muted ? '🔇' : '🔊'}</button>;
}

export const LETTERS = ['A', 'B', 'C', 'D'];
/** Answer tile colours, bright enough for white text in every theme. */
export const TILE_COLORS = ['#c2410c', '#0f766e', '#6d28d9', '#be185d'];
