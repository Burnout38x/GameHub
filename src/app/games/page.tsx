import Link from 'next/link';
import Image from 'next/image';
import { LOCAL_GAMES } from '@/lib/local-games/catalog';
import GameLibrary from '@/components/GameLibrary';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const NOTICES: Record<string, string> = {
  market_player_left: 'Market Day ended because a player left. No result was recorded. Start a new room with the remaining players.',
  host_left: 'Room closed by the host.',
  not_enough_players: 'Room closed — not enough players to keep playing.',
  removed: "You're no longer in that room.",
};

// Same-device games — no room/code needed, everyone plays on one screen.

export default async function GamesPage({
  searchParams,
}: {
  searchParams?: Promise<{ notice?: string; q?: string | string[] }>;
}) {
  const query = await searchParams;
  const notice = query?.notice ? NOTICES[query.notice] : null;
  const search = typeof query?.q === 'string' ? query.q.trim().slice(0, 100) : '';
  const supabase = await createClient();
  const { data: games, error } = await supabase
    .from('games')
    .select('id, slug, name, description, emoji, type')
    .eq('is_active', true)
    .order('sort_order');

  return (
    <div className="collection-page">
      {notice && (
        <div className="glass-sm border-amber-300/40 bg-amber-400/10 p-4 text-sm font-bold text-amber-200">
          ⚠️ {notice}
        </div>
      )}
      <header className="collection-mast">
        <h1>Game library<span aria-hidden="true">.</span></h1>
        <div className="collection-room-links">
          <Link href="/rooms">Browse rooms</Link>
          <Link href="/rooms/join">Join with a code <span aria-hidden="true">↗</span></Link>
        </div>
      </header>
      {!search && games?.some(game => game.slug === 'whot') && (
        <section className="whot-feature" aria-labelledby="whot-feature-title">
          <Image src="/brand/whot-feature.webp" alt="" fill preload sizes="(min-width: 1200px) 1160px, 100vw" />
          <div className="whot-copy">
            <p>Featured card game</p>
            <h2 id="whot-feature-title">Whot!</h2>
            <div className="whot-rule">Match the shape or number. Be the first to empty your hand.</div>
            <div className="whot-links">
              <Link href="/play/whot">Play solo <span aria-hidden="true">→</span></Link>
              <Link href="/rooms/new?game=whot">Start a room</Link>
            </div>
          </div>
        </section>
      )}
      {error && <p role="status" className="text-sm text-white/70">Online games could not load. Pass-and-play games are available below. <Link href="/games" className="underline">Reload library</Link></p>}
      <GameLibrary key={search} online={games ?? []} local={LOCAL_GAMES} initialSearch={search} />
    </div>
  );
}
