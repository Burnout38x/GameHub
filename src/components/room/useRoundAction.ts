'use client';
import { useEffect, useRef, useState } from 'react';
import { callRoomApi } from '@/lib/room-api';
import type { RoomBundle } from './RoomClient';

/** Keep controls locked until the updated board arrives, including on slow connections. */
export function useRoundAction({ room, refresh }: Pick<RoomBundle, 'room' | 'refresh'>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function send(action: string, body: Record<string, unknown> = {}) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await callRoomApi(room.code, action, { ...body, fromRound: room.current_round });
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save your move. Please retry.');
      return false;
    } finally {
      // A conflicting action can mean a teammate already advanced the game.
      try {
        await refresh();
      } finally {
        pending.current = false;
        setBusy(false);
      }
    }
  }
  return { busy, error, setError, send };
}

/** Phone wall clocks can differ by minutes. Follow the last server timestamp
 * with monotonic elapsed time, including after refresh and tab suspension. */
export function useRoomTime(deadline: string | null, clockOffset?: number) {
  const [now, setNow] = useState(() => clockOffset === undefined ? Date.now() : clockOffset + performance.now());
  useEffect(() => {
    if (!deadline) return;
    const tick = () => setNow(clockOffset === undefined ? Date.now() : clockOffset + performance.now());
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [deadline, clockOffset]);
  return now;
}

/** Shared deadline recovery for timed quizzes and Word Association Chain. */
export function useRoundDeadline(
  { room, refresh, clockOffset }: Pick<RoomBundle, 'room' | 'refresh' | 'clockOffset'>,
  deadline: string | null,
  action: 'advance' | 'chain',
) {
  const now = useRoomTime(deadline, clockOffset);
  const [retry, setRetry] = useState<string | null>(null);
  const submitted = useRef<string | null>(null);
  const { code, current_round: fromRound, answer_seconds: duration } = room;
  const seconds = deadline && duration
    ? Math.min(duration, Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000)))
    : null;
  useEffect(() => {
    if (!deadline || seconds !== 0 || submitted.current === deadline) return;
    submitted.current = deadline;
    const request = action === 'advance' ? { fromRound, revealOnly: true } : { fromRound, timeout: true };
    callRoomApi(code, action, request)
      .then(() => setRetry(null))
      .catch(() => {
        if (submitted.current === deadline) {
          submitted.current = null;
          setRetry(deadline);
        }
      })
      .finally(refresh);
  }, [action, code, deadline, fromRound, now, refresh, seconds]);
  return { seconds, retrying: !!deadline && retry === deadline };
}
