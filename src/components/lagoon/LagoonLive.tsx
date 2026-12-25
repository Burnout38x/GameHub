'use client';
import { useEffect, useRef, useState } from 'react';
import { callRoomApi } from '@/lib/room-api';
import { SCENES } from '@/lib/lagoon/series';
import { totals, type LagoonView } from '@/lib/lagoon/live';
import type { Throw } from '@/lib/lagoon/engine';
import styles from './lagoon.module.css';

export type Online = { code: string; view: LagoonView; userId: string; refresh: () => void; onComplete: () => void };

// Only commit the final input after the flight skill window has closed. Refreshes
// can retry the same request safely because the server fences it by turn number.
export function SaveShot({ online, move }: { online: Online; move: Throw }) {
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const { code, view, refresh } = online;
  const turn = view.shots.length;
  const reload = useRef(refresh);
  useEffect(() => { reload.current = refresh; }, [refresh]);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void callRoomApi(code, 'live', { action: 'move', move: { turn, shot: move } }).then(() => {
        if (!cancelled) reload.current();
      }).catch(e => {
        if (cancelled) return;
        setError(e.message ?? 'Could not save the shot.');
        reload.current();
      });
    }, 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [code,turn,move,retry]);
  return <div className={styles.wait} role="status">
    {error || 'Saving shot…'}
    {error && <button className={styles.secondary} onClick={() => { setError(''); setRetry(retry+1); }}>Retry</button>}
  </div>;
}

export function LagoonResults({ view }: { view: LagoonView }) {
  const scores = totals(view.shots);
  return <div className={styles.results}>
    {view.forfeited && <p>{view.players.find(p => p.id === view.forfeited)?.name} left the room.</p>}
    <table aria-label="Match scorecard">
      <thead><tr><th>Scene</th>{view.players.map(p => <th key={p.id}>{p.name}</th>)}</tr></thead>
      <tbody>{view.series.map((id,i) => <tr key={id}><th>{SCENES[id].name}</th>
        <td>{view.shots[2*i]?.points ?? '–'}</td><td>{view.shots[2*i+1]?.points ?? '–'}</td></tr>)}</tbody>
      <tfoot><tr><th>Total</th><td>{scores[0]}</td><td>{scores[1]}</td></tr></tfoot>
    </table>
  </div>;
}
