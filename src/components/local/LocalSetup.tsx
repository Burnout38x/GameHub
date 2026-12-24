import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LOCAL_GAMES } from '@/lib/local-games/catalog';

/** All same-device setups share one form, with the rules and options supplied by each game. */
export default function LocalSetup({ slug, rules, children, summary, error, onStart, action = 'Start game', disabled, extra }: {
  slug: string;
  rules: ReactNode;
  children: ReactNode;
  summary: ReactNode;
  error: string;
  onStart: () => void;
  action?: string;
  disabled?: boolean;
  extra?: ReactNode;
}) {
  const game = LOCAL_GAMES.find(entry => entry.slug === slug)!;
  return (
    <section aria-labelledby="local-title" className="mx-auto grid max-w-xl items-start gap-5 md:max-w-none md:grid-cols-[minmax(0,4fr)_minmax(0,5fr)] md:gap-9">
      <div>
        <div className="flex items-center gap-4 md:block">
          <Image unoptimized loading="eager" src={`/covers/${slug}.webp`} alt="" width={476} height={266}
            className="h-20 w-20 shrink-0 rounded-2xl object-cover md:mb-6 md:h-auto md:w-full" />
          <div>
            <p className="eyebrow">Pass &amp; play</p>
            <h1 id="local-title" className="mt-1 text-2xl font-black leading-tight tracking-tight sm:text-4xl">{game.name}</h1>
          </div>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-white/80 md:text-base">{rules}</p>
        <Link href="/games" className="mt-4 hidden text-sm font-bold text-[var(--accent-cool)] hover:underline md:inline-block">← Back to games</Link>
      </div>
      <form className="glass min-w-0 p-4 sm:p-6 [&_.field-label]:mt-4 [&_.field-label]:mb-1.5 [&_.input]:py-2.5"
        onSubmit={event => { event.preventDefault(); onStart(); }}>
        <h2 className="text-lg font-bold">Game settings</h2>
        {children}
        <p aria-live="polite" className="mt-5 border-t border-white/15 pt-4 text-sm font-semibold text-[var(--accent-cool)]">{summary}</p>
        {error && <p role="alert" className="mt-3 text-sm font-bold text-red-300">{error}</p>}
        <button type="submit" className="btn mt-3" disabled={disabled}>{action}</button>
        {extra}
      </form>
      <Link href="/games" className="text-center text-sm font-bold text-[var(--accent-cool)] md:hidden">← Back to games</Link>
    </section>
  );
}
