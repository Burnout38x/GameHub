import { RETIRED_AFTER_DARK } from '@/lib/game-visibility';
import Link from 'next/link';
import Image from 'next/image';
import { gameCover } from '@/lib/game-library';
import { roomLength } from '@/lib/room-settings';
import type { GameType } from '@/lib/types';
import { redirect } from 'next/navigation';
import { getPageUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { roomCapacity } from '@/lib/game-utils';

export const dynamic = 'force-dynamic';

interface BrowserRoom {
  id: string;
  code: string;
  status: string;
  difficulty: string;
  mode: string;
  total_rounds: number;
  seat_limit: number | null;
  host_id: string;
  is_public: boolean;
  created_at: string;
  games: { slug: string; name: string; emoji: string; type: GameType } | null;
  room_players: { profile_id: string; display_name: string }[];
}

function RoomCard({ room, userId }: { room: BrowserRoom; userId: string }) {
  const host = room.room_players.find((p) => p.profile_id === room.host_id);
  const mine = room.room_players.some((p) => p.profile_id === userId);
  const live = room.status === 'playing';
  const name = room.games?.name ?? 'Game';
  return (
    <div className="glass flex min-w-0 flex-col gap-3 p-5">
      <div className="flex items-start justify-between">
        <Image unoptimized alt="" src={gameCover(room.games?.slug ?? '')} width={84} height={64} className="h-16 w-20 shrink-0 rounded-lg object-cover" />
        <div className="flex flex-wrap justify-end gap-1.5">
          {live ? (
            <span className="pill !text-[11px] uppercase !text-red-300">🔴 Live</span>
          ) : (
            <span className="pill !text-[11px] uppercase !text-emerald-200">Open</span>
          )}
          {room.mode === 'spotlight' && <span className="pill !text-[11px] uppercase">{room.games?.type === 'dilemma' ? 'Hot seat' : 'Spotlight'}</span>}
          {room.games?.slug === 'truth-or-dare' && room.difficulty !== 'easy' && <span className="pill">18+</span>}
        </div>
      </div>
      <div>
        <h3 className="text-xl font-bold tracking-tight">{name}</h3>
        <p className="mt-1 text-sm text-white/65">
          Hosted by <span className="font-bold [overflow-wrap:anywhere]">{host?.display_name ?? '…'}</span> ·{' '}
          {room.is_public ? 'Public room' : 'Private room'}
          {room.games && <> · {room.games.type === 'battle' ? room.mode === 'coop' ? 'Co-op' : 'Duel' : roomLength(room.games, room.total_rounds)}</>}
        </p>
      </div>
      <div className="mt-auto flex items-center justify-between pt-2">
        <div className="text-xs font-bold text-white/70">
          {mine && <p className="mb-1">Code <span className="font-mono text-sm tracking-wider text-white">{room.code}</span></p>}
          <p>{room.room_players.length}/{roomCapacity(room.games?.type, room.games?.slug, room.seat_limit)} players</p>
        </div>
        {mine ? (
          <Link
            href={`/room/${room.code}`}
            aria-label={`Return to ${name}, room ${room.code}`}
            className="inline-flex min-h-11 items-center rounded-xl px-4 py-2 text-sm font-bold text-[#0a0918]"
            style={{ background: 'var(--accent)' }}
          >
            Return →
          </Link>
        ) : live ? (
          <span className="text-xs font-bold text-white/70">In progress</span>
        ) : (
          <Link
            href={`/room/${room.code}`}
            aria-label={`Join ${name} hosted by ${host?.display_name ?? 'another player'}`}
            className="inline-flex min-h-11 items-center rounded-xl px-4 py-2 text-sm font-bold text-[#0a0918]"
            style={{ background: 'var(--accent)' }}
          >
            Join →
          </Link>
        )}
      </div>
    </div>
  );
}

function Section({ id, title, rooms, userId, preview = rooms.length, empty }: {
  id: string; title: string; rooms: BrowserRoom[]; userId: string; preview?: number; empty?: React.ReactNode;
}) {
  if (!rooms.length && !empty) return null;
  const cards = (items: BrowserRoom[]) => (
    <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(room => <RoomCard key={room.id} room={room} userId={userId} />)}
    </div>
  );
  const more = rooms.length - preview;
  return (
    <section id={id} tabIndex={-1} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <h2 id={`${id}-title`} className="flex items-baseline gap-3 border-b border-white/15 pb-3 text-xl font-bold tracking-tight">{title}<span className="text-sm text-white/70">{rooms.length}</span></h2>
      {rooms.length ? cards(rooms.slice(0, preview)) : <p className="mt-3 text-sm text-white/75">{empty}</p>}
      {more > 0 && <details className="directory-more mt-3">
        <summary>
          <span>Show {more} more {more === 1 ? 'room' : 'rooms'}</span>
          <span>Show fewer rooms</span>
        </summary>
        {cards(rooms.slice(preview))}
      </details>}
    </section>
  );
}

// Request-time freshness belongs to the server query, not rendered UI calculations.
async function loadRoomBrowser(userId: string) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const admin = createAdminClient();
  // Exclude historical games before constructing the list of visible private rooms.
  const { data: memberships, error: membershipError } = await admin.from('room_players')
    .select('room_id, rooms!inner(status, created_at)').eq('profile_id', userId)
    .in('rooms.status', ['lobby', 'playing']).gte('rooms.created_at', since);
  const ownIds = (memberships ?? []).map(p => p.room_id);
  const { data, error } = await admin
    .from('rooms')
    .select(
      'id, code, status, difficulty, mode, total_rounds, seat_limit, host_id, is_public, created_at, games(slug, name, emoji, type), room_players(profile_id, display_name)'
    )
    .in('status', ['lobby', 'playing'])
    .or(ownIds.length ? `is_public.eq.true,id.in.(${ownIds.join(',')})` : 'is_public.eq.true')
    .gte('created_at', since)
    .order('created_at', { ascending: false });

  return { data, error, membershipError };
}

export default async function RoomsPage() {
  const {
    data: { user },
  } = await getPageUser();
  if (!user) redirect('/login?next=/rooms');

  const { data, error, membershipError } = await loadRoomBrowser(user.id);

  const rooms = (data ?? []) as unknown as BrowserRoom[];
  const mine = rooms.filter((r) => r.room_players.some((p) => p.profile_id === user.id));
  const openLobbies = rooms.filter(
    (r) =>
      r.is_public &&
      r.games?.slug !== RETIRED_AFTER_DARK &&
      r.status === 'lobby' &&
      r.room_players.length < roomCapacity(r.games?.type, r.games?.slug, r.seat_limit) &&
      !r.room_players.some((p) => p.profile_id === user.id)
  );
  const liveNow = rooms.filter(
    (r) => r.is_public && r.status === 'playing' && !r.room_players.some((p) => p.profile_id === user.id)
  );

  return (
    <div className="flex flex-col gap-8">
      <header className="room-directory">
        <div>
          <h1 className="room-display">Game rooms<span aria-hidden="true">.</span></h1>
          <p>Return to a match or <a className="text-[var(--accent-cool)] underline underline-offset-4" href="#open-lobbies">browse open lobbies</a>.</p>
        </div>
        <div className="directory-actions">
          <Link href="/rooms/join" className="btn-secondary">Join with code</Link>
          <Link href="/rooms/new" className="btn">Create room</Link>
        </div>
      </header>

      {(error || membershipError) && <p id={error ? 'open-lobbies' : undefined} role="alert" className="glass-sm scroll-mt-24 p-4 text-red-200">Rooms could not be loaded. Refresh the page to try again.</p>}
      <Section id="your-rooms" title="Your rooms" rooms={mine} userId={user.id} preview={3} />
      {!error && <Section id="open-lobbies" title="Open lobbies" rooms={openLobbies} userId={user.id}
        empty={<>No public lobbies are available to join right now. <Link className="underline underline-offset-4" href="/rooms/new">Create a room</Link> or <Link className="underline underline-offset-4" href="/rooms/join">join with a code</Link>.</>} />}
      <Section id="live-now" title="Live now" rooms={liveNow} userId={user.id} />
    </div>
  );
}
