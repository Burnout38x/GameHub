'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Keeps a phone in step with a live room game on the server. */

interface LiveViewBase { version: number; ended: boolean; deadline: number }
interface Payload<V> { view: V; status: string; serverNow: number; error?: string }

const POLL_MS = 1000;
const TICK_MS = 200;
/** Ask the server to move a timed phase on a moment after its deadline passes. */
const ADVANCE_GRACE_MS = 350;
const RETRY_MS = 900;

export interface LiveRoom<V> {
  view: V;
  /** Server time, ticking smoothly between polls. */
  now: number;
  busy: boolean;
  error: string | null;
  send: (move: Record<string, unknown>) => Promise<boolean>;
  /** Fetch now, e.g. the moment a hidden question goes live. */
  refresh: () => void;
  /** Milliseconds to add to this device's clock to get server time. */
  offset: () => number;
}

export function useLiveRoom<V extends LiveViewBase>(code: string, initial: V, onFinished: () => void): LiveRoom<V> {
  const [view, setView] = useState(initial);
  // 0 until the first tick (a fraction of a second): screens treat it as "full time left".
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offsetRef = useRef(0);
  const lastServerTime = useRef(0);
  const viewRef = useRef(initial);
  const advancedRef = useRef('');
  const finishedRef = useRef(onFinished);
  useEffect(() => { finishedRef.current = onFinished; }, [onFinished]);

  const absorb = useCallback((data: Payload<V>) => {
    if (!data.view || data.view.version < viewRef.current.version) return;
    // The question can go live without a version change. A slow pre-countdown poll must not hide it again.
    if (data.view.version === viewRef.current.version && data.serverNow < lastServerTime.current) return;
    lastServerTime.current = data.serverNow;
    offsetRef.current = data.serverNow - Date.now();
    const wasEnded = viewRef.current.ended;
    viewRef.current = data.view;
    setView(data.view);
    if (!wasEnded && data.status === 'finished') finishedRef.current();
  }, []);

  const url = `/api/rooms/${encodeURIComponent(code)}/live`;

  const post = useCallback(async (body: Record<string, unknown>) => {
    const response = await fetch(url, { method: 'POST', signal: AbortSignal.timeout?.(8000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (data?.view) absorb(data as Payload<V>);
    return { ok: response.ok, error: typeof data?.error === 'string' ? data.error : null };
  }, [absorb, url]);

  const send = useCallback(async (move: Record<string, unknown>) => {
    setBusy(true);
    try {
      const result = await post({ action: 'move', move });
      setError(result.ok ? null : result.error ?? 'That move did not go through.');
      return result.ok;
    } catch {
      setError('Connection lost. Check your signal and try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [post]);

  const refresh = useCallback(() => {
    fetch(url, { cache: 'no-store' }).then(response => (response.ok ? response.json() : null)).then(data => { if (data) absorb(data); }).catch(() => undefined);
  }, [absorb, url]);
  const offset = useCallback(() => offsetRef.current, []);

  // Poll for everyone else's moves.
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (viewRef.current.ended) return;
      if (document.visibilityState === 'visible') {
        try {
          const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout?.(8000) });
          if (response.ok) absorb(await response.json());
        } catch { /* the next poll retries */ }
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    };
    timer = setTimeout(poll, POLL_MS);
    return () => { stopped = true; clearTimeout(timer); };
  }, [absorb, url]);

  // A smooth clock for countdowns, and a nudge when a timed phase is due.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = () => {
      if (stopped) return;
      const serverNow = Date.now() + offsetRef.current;
      const visible = document.visibilityState === 'visible';
      if (visible) setNow(serverNow);
      const current = viewRef.current;
      const key = `${current.version}:${current.deadline}`;
      if (!current.ended && serverNow > current.deadline + ADVANCE_GRACE_MS && advancedRef.current !== key) {
        advancedRef.current = key;
        // A busy room (409/503) or a dropped connection: try again on a later tick.
        const retry = () => { setTimeout(() => { if (advancedRef.current === key) advancedRef.current = ''; }, RETRY_MS); };
        void post({ action: 'advance' }).then(result => {
          // A fast device may get HTTP 200 before the server deadline, without a state change.
          if (!result.ok || viewRef.current.version === current.version) retry();
        }, retry);
      }
      // Keep the deadline nudge working even when every player backgrounds the tab.
      // Only the foreground countdown needs intermediate ticks.
      const remaining = current.deadline + ADVANCE_GRACE_MS - serverNow;
      timer = setTimeout(tick, visible ? TICK_MS : remaining > 0 ? Math.min(remaining + 1, 30_000) : 1000);
    };
    const visibility = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'visible') refresh();
      tick();
    };
    timer = setTimeout(tick, TICK_MS);
    document.addEventListener('visibilitychange', visibility);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', visibility); };
  }, [post, refresh]);

  return { view, now, busy, error, send, refresh, offset };
}

/** Seconds left on a deadline, for countdown rings. */
export const secondsLeft = (deadline: number, now: number, cap = Infinity) => (now ? Math.min(cap, Math.max(0, Math.ceil((deadline - now) / 1000))) : cap);
