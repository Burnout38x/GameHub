'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { callRoomApi } from '@/lib/room-api';
import { MAX_TICKS, TRACK, timeLabel } from '@/lib/racing/engine';
import type { RacingView } from '@/lib/racing/live';
import { secondsLeft, useLiveRoom } from '../live/useLiveRoom';
import Track from './Track';
import styles from './race.module.css';

export function RacingResults({ view }: { view: RacingView }) {
  const { players, drivers, forfeited } = view;
  if (view.startAt === null) return <p>Both drivers needed to be ready within 45 seconds. The race didn’t start.</p>;
  const ranked = [...players].sort((a, b) => {
    if (forfeited) return a.id === forfeited ? 1 : -1;
    return (drivers[a.id].car.finish ?? Infinity) - (drivers[b.id].car.finish ?? Infinity);
  });
  const times = ranked.map(p => drivers[p.id].car.finish);
  return <div className={styles.results}>
    <ol aria-label="Race times">
      {ranked.map(({ id, name }) => {
        const { car } = drivers[id];
        return <li key={id}><span>{name}</span>
          <b>{forfeited === id ? 'Left the race' : car.finish !== null ? timeLabel(car.finish) :
            forfeited ? 'Won by forfeit' : !view.ended ? Math.floor(car.distance / TRACK * 100) + '%' : 'Did not finish'}</b>
        </li>;
      })}
    </ol>
    {!forfeited && times[0] && times[1] && <p>{times[0] === times[1] ? 'Dead heat' :
      (Math.abs(times[0] - times[1]) / 1000).toFixed(3) + ' seconds apart'}</p>}
  </div>;
}

export default function EkoLive({ code, initial, userId, onFinished }: {
  code: string; initial: RacingView; userId: string; onFinished: () => void;
}) {
  const router = useRouter();
  const { view, now, send, busy, error } = useLiveRoom(code, initial, onFinished);
  const rival = view.players.find(player => player.id !== userId)!;
  const [race] = useState(() => ({ against: null, opponent: rival.name }));
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const driver = view.drivers[userId];
  const seconds = secondsLeft(view.deadline, now || view.serverNow || 0, view.startAt ? 107 : 45);

  async function leave() {
    const started = Object.values(view.drivers).some(d => d.ticks > 0);
    if (leaving || !confirm(started ? 'Leave the race? Your opponent will win by forfeit.' : 'Leave the room and end this race?')) return;
    setLeaving(true);
    setLeaveError('');
    try {
      await callRoomApi(code, 'leave');
      router.push('/games');
      router.refresh();
    } catch (cause) {
      setLeaveError(cause instanceof Error ? cause.message : 'Could not leave the room. Please try again.');
      setLeaving(false);
    }
  }

  if (view.ended || driver.car.finish !== null || driver.ticks === MAX_TICKS) {
    return <section className="glass grid gap-4 p-5 text-center">
      <h2 className="text-xl font-bold">{view.ended ? 'Race complete' : driver.car.finish ? 'Across the line' : 'Time’s up'}</h2>
      <RacingResults view={view}/>
      <p role="status">{view.ended ? 'Loading results…' : `Waiting for ${rival.name} · ${seconds}s left`}</p>
      {!view.ended && <button className="btn-secondary" disabled={leaving} onClick={leave}>Leave room</button>}
      {leaveError && <p role="alert">{leaveError}</p>}
    </section>;
  }
  return <Track race={race} quit={leave} online={{
    view, send, busy, leaving, seconds, userId, rival: rival.id, error: leaveError || error,
  }}/>;
}
