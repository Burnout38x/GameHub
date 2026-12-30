'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { takeShot } from '@/lib/bank/physics';
import { totals, type BankView } from '@/lib/bank/types';
import { BankResults, BankTable } from './Bank';
import styles from './bank.module.css';

const lengths = [3, 5, 7] as const;
type Length = (typeof lengths)[number];
const recordKey = (length: Length) => 'gamehub:bank-shot-bay:best:' + length;

function saved(length: Length) {
  try {
    const stored = localStorage.getItem(recordKey(length));
    if (!stored) return null;
    const score = Number(stored);
    return Number.isInteger(score) && score >= 0 && score <= 11 * length ? score : null;
  } catch {
    return null;
  }
}

function practice(length: Length, seed: number): BankView {
  return {
    kind: 'duet',
    variant: 'bank',
    seed,
    version: 1,
    players: [{ id: 'solo', name: 'You' }],
    rounds: length === 3 ? 6 : length === 5 ? 10 : 14,
    shots: [],
    ended: false,
    forfeited: null,
  };
}

export default function BankSolo() {
  const [length, setLength] = useState<Length>(3);
  const [run, setRun] = useState<BankView | null>(null);
  const [done, setDone] = useState(false);
  const [best, setBest] = useState<Record<Length, number | null>>({ 3: null, 5: null, 7: null });
  const title = useRef<HTMLHeadingElement>(null);
  const mode = !run ? 'setup' : done ? 'results' : 'play';
  useEffect(() => {
    const timer = window.setTimeout(() => setBest({ 3: saved(3), 5: saved(5), 7: saved(7) }), 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (mode !== 'setup') title.current?.focus();
  }, [mode]);

  function start(seed = Math.floor(Math.random() * 2147483647)) {
    setDone(false);
    setRun(practice(length, seed));
  }
  function settings() {
    setRun(null);
    setDone(false);
  }
  const score = run ? totals(run)[0] : 0;
  function complete() {
    const points = Math.max(score, best[length] ?? 0, saved(length) ?? 0);
    setBest((prev) => ({ ...prev, [length]: points }));
    try {
      localStorage.setItem(recordKey(length), String(points));
    } catch {
      /* Session best still works. */
    }
    setDone(true);
  }

  if (!run)
    return (
      <div className={styles.solo}>
        <section className={styles.intro}>
          <div className={styles.cover}>
            <p>Solo practice</p>
            <h1>Bank Shot Bay</h1>
          </div>
          <div className={styles.settings}>
            <p>
              One puck per table. Stop inside a ring for 1, 3 or 5 points. Each different rail you hit first adds 2
              points, up to 6 extra.
            </p>
            <fieldset>
              <legend>Practice length</legend>
              <div>
                {lengths.map((n) => (
                  <button type="button" key={n} aria-pressed={n === length} onClick={() => setLength(n)}>
                    {n} tables
                  </button>
                ))}
              </div>
            </fieldset>
            <p className={styles.record}>
              {best[length] !== null ? 'Best score · ' + best[length] : 'First run · ' + length + ' shots'}
            </p>
            <button type="button" className={styles.play} onClick={() => start()}>
              Start practice
            </button>
          </div>
        </section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link className={styles.back} href="/games#solo">
            ← Solo games
          </Link>
          <Link className={styles.back} href="/rooms/new?game=bank-shot-bay">
            Create room ↗
          </Link>
        </div>
      </div>
    );

  if (!done)
    return (
      <div className={styles.solo}>
        <div className={styles.toolbar}>
          <h1 ref={title} tabIndex={-1}>
            Bank Shot Bay
          </h1>
          <button type="button" onClick={settings}>
            Exit practice
          </button>
        </div>
        <BankTable
          view={run}
          userId="solo"
          best={best[length] ?? 0}
          onComplete={complete}
          submit={(turn, aim) =>
            setRun((prev) => (prev && !prev.ended && prev.shots.length === turn ? takeShot(prev, aim) : prev))
          }
        />
      </div>
    );

  return (
    <div className={styles.solo}>
      <section className={'glass ' + styles.summary} aria-label="Practice results">
        <p>Bank Shot Bay · {length} tables</p>
        <h1 ref={title} tabIndex={-1}>
          {score} {score === 1 ? 'point' : 'points'}
        </h1>
        <p>Best score · {best[length]}</p>
        <BankResults view={run} />
        <button type="button" className="btn" onClick={() => start(run.seed)}>
          Play again
        </button>
        <button type="button" className="btn-secondary" onClick={settings}>
          Change settings
        </button>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link className={styles.back} href="/games#solo">
          ← Solo games
        </Link>
        <Link className={styles.back} href="/rooms/new?game=bank-shot-bay">
          Create room ↗
        </Link>
      </div>
    </div>
  );
}
