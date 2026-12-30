'use client';
import type { BankView } from '@/lib/bank/types';
import type { PairView } from '@/lib/pairs/types';
import dynamic from 'next/dynamic';
import type { LagoonView } from '@/lib/lagoon/live';
import type { RacingView } from '@/lib/racing/live';
import type { PostcardView } from '@/lib/postcards/types';
import type { DuetView } from '@/lib/duet/types';
import type { BowlView } from '@/lib/bowl/view';
import type { DilemmaView } from '@/lib/dilemma/view';
import type { WhotView } from '@/lib/whot/view';
import type { RoomPlayer } from '@/lib/types';
import BowlPlay from './BowlPlay';
import DilemmaPlay from './DilemmaPlay';
import WhotPlay from './WhotPlay';
import { Podium } from './parts';

const DuetOnline = dynamic(() => import('@/components/duet/DuetOnline'));
const DuetResults = dynamic(() => import('@/components/duet/DuetCards').then(m => m.DuetResults));
const Postcards = dynamic(() => import('@/components/postcards/Postcards'));
const PostcardAlbum = dynamic(() => import('@/components/postcards/Postcards').then(m => m.PostcardAlbum));
const LagoonLaunch = dynamic(() => import('@/components/lagoon/LagoonLaunch'));
const LagoonResults = dynamic(() => import('@/components/lagoon/LagoonLive').then(m => m.LagoonResults));
const EkoLive = dynamic(() => import('@/components/racing/EkoLive'));
const RacingResults = dynamic(() => import('@/components/racing/EkoLive').then(m => m.RacingResults));
const Bank = dynamic(() => import('@/components/bank/Bank'));
const BankResults = dynamic(() => import('@/components/bank/Bank').then(m=>m.BankResults));
const PairPlay = dynamic(() => import('@/components/pairs/PairPlay'));
const PairResults = dynamic(() => import('@/components/pairs/PairPlay').then(m=>m.PairResults));
type AnyView = BankView | PairView | LagoonView | RacingView | PostcardView | DuetView | BowlView | DilemmaView | WhotView;

/** Picks the right screen for a live room game from the server's view. */
export default function LivePlay({ code, view, userId, refresh, onComplete }: { code: string; onComplete: () => void; view: AnyView | undefined; userId: string; refresh: () => void }) {
  if (!view) return <div className="glass p-6 text-center" role="status">Setting the table…</div>;
  if (view.kind === 'racing') return <EkoLive code={code} initial={view} userId={userId} onFinished={refresh} />;
  if (view.kind === 'lagoon') return <LagoonLaunch online={{ code, view, userId, refresh, onComplete }} />;
  if (view.kind === 'postcard') return <Postcards code={code} view={view} userId={userId} refresh={refresh} />;
  if (view.kind === 'duet' && 'variant' in view) return view.variant === 'bank'
    ? <Bank code={code} view={view} userId={userId} refresh={refresh} onComplete={onComplete} />
    : <PairPlay code={code} view={view} userId={userId} refresh={refresh} />;
  if (view.kind === 'duet') return <DuetOnline code={code} view={view} userId={userId} refresh={refresh} />;
  if (view.kind === 'bowl') return <BowlPlay code={code} initial={view} userId={userId} onFinished={refresh} />;
  if (view.kind === 'dilemma') return <DilemmaPlay code={code} initial={view} userId={userId} onFinished={refresh} />;
  return <WhotPlay code={code} initial={view} onFinished={refresh} />;
}

/** Final podium for a finished live game. */
export function LiveResults({ view, players }: { view: AnyView | undefined; players: RoomPlayer[] }) {
  if (!view) return null;
  if (view.kind === 'racing') return <RacingResults view={view} />;
  if (view.kind === 'lagoon') return <LagoonResults view={view} />;
  if (view.kind === 'postcard') return <PostcardAlbum view={view} />;
  if (view.kind === 'duet' && 'variant' in view) return view.variant === 'bank'
    ? <BankResults view={view} /> : <PairResults view={view} />;
  if (view.kind === 'duet') return <DuetResults view={view} />;
  if (view.kind === 'whot') {
    const rows = view.seats.map(seat => ({ id: seat.id, name: seat.name, points: view.wins[seat.id] ?? 0 })).sort((a, b) => b.points - a.points);
    return <Podium rows={rows} unit="hands" />;
  }
  const present = new Set(players.map(player => player.profile_id));
  const rows = view.standings.filter(standing => present.has(standing.id)).map(standing => ({
    id: standing.id, name: standing.name, points: standing.points,
    note: 'correct' in standing ? `${standing.correct} correct` : undefined,
  }));
  return <Podium rows={rows} unit="pts" />;
}
