import { RETIRED_AFTER_DARK } from '@/lib/game-visibility';
import Link from 'next/link';
import { SOLO_FALLBACK } from '@/lib/game-library';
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
    .neq('slug', RETIRED_AFTER_DARK)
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
      {error && <p role="status" className="text-sm text-white/70">Online rooms are unavailable. You can still browse solo and pass-and-play games. <Link href="/games" className="underline">Reload library</Link></p>}
      <GameLibrary key={search} online={error ? SOLO_FALLBACK : games ?? []} local={LOCAL_GAMES} initialSearch={search} />
    </div>
  );
}
