import type { ReactNode } from 'react';
import Link from 'next/link';
import { LOCAL_GAMES } from '@/lib/local-games/catalog';
import RoomHeading from '@/components/room/RoomHeading';
import styles from './LocalSetup.module.css';

/** All same-device setups share one form, with the rules and options supplied by each game. */
export default function LocalSetup({ slug, rules, children, summary, error, onStart, action = 'Start game', caption = 'Pass & play', disabled, extra }: {
  slug: string;
  rules: ReactNode;
  children: ReactNode;
  summary: ReactNode;
  error: string;
  onStart: () => void;
  action?: string;
  caption?: string;
  disabled?: boolean;
  extra?: ReactNode;
}) {
  const game = LOCAL_GAMES.find(entry => entry.slug === slug)!;
  return (
    <section aria-labelledby="local-title" className={styles.setup} data-game={slug}>
      <div className={styles.intro}>
        <RoomHeading game={game} caption={caption} id="local-title" />
        <p>{rules}</p>
        <Link href="/games#local" className={styles.back}>← Back to games</Link>
      </div>
      <form className={`glass ${styles.form}`} aria-labelledby="local-settings"
        onSubmit={event => { event.preventDefault(); if (!disabled) onStart(); }}>
        <h2 id="local-settings">Game settings</h2>
        <div className={styles.fields}>{children}</div>
        <p aria-live="polite" className={styles.summary}>{summary}</p>
        {error && <p role="alert" className="mt-3 text-sm font-bold text-red-300">{error}</p>}
        <button type="submit" className="btn mt-3" disabled={disabled}>{action}</button>
        {extra}
      </form>
      <Link href="/games#local" className={styles.back}>← Back to games</Link>
    </section>
  );
}
