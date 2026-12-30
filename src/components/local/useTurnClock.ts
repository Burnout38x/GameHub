'use client';
import { useEffect, useEffectEvent, useRef } from 'react';

type Mode = 'running' | 'paused' | 'stopped';

function secondsUntil(end: number, duration: number) {
  return Math.min(duration, Math.max(0, Math.ceil((end - Date.now()) / 1000)));
}

/**
 * A suspended phone may deliver a single interval callback for a long delay.
 * Display, scoring and input validation all use the same deadline. A private
 * handoff can pause the exact remainder, including a fraction of a second.
 */
export function useTurnClock(
  mode: Mode,
  turn: number,
  duration: number,
  display: (seconds: number) => void,
  expire: () => void,
) {
  const deadline = useRef<number | null>(null);
  const paused = useRef<number | null>(null);
  const report = useEffectEvent((seconds: number) => {
    display(seconds);
    if (seconds === 0) expire();
  });

  useEffect(() => {
    if (mode !== 'running') {
      paused.current = mode === 'paused' && deadline.current !== null
        ? Math.max(0, deadline.current - Date.now()) : null;
      deadline.current = null;
      return;
    }
    const end = Date.now() + (paused.current ?? duration * 1000);
    deadline.current = end;
    paused.current = null;
    let shown = secondsUntil(end, duration);
    const tick = () => {
      if (deadline.current !== end) return;
      const remaining = secondsUntil(end, duration);
      if (remaining && remaining === shown) return;
      shown = remaining;
      if (!remaining) {
        deadline.current = null;
        clearInterval(timer);
      }
      report(remaining);
    };
    const timer = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [mode, turn, duration]);

  // A tap can arrive before the first clock event after waking up.
  return () => deadline.current === null ? 0 : secondsUntil(deadline.current, duration);
}
