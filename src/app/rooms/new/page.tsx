import { getPageClient } from '@/lib/supabase/server';
import NewRoomForm, { type RoomOption } from './NewRoomForm';

export default async function NewRoomPage({ searchParams }: {
  searchParams: Promise<{ game?: string | string[] }>;
}) {
  const supabase = await getPageClient();
  const [params, { data, error }] = await Promise.all([
    searchParams,
    supabase.from('games').select('id, slug, name, description, emoji, type, pickTruthOrDare:config->pickTruthOrDare, adultsOnly:config->adultsOnly, themes:config->themes')
      .eq('is_active', true).neq('type', 'solo').order('sort_order'),
  ]);
  const games: RoomOption[] = (data ?? []).map(game => ({
    id: game.id, name: game.name, type: game.type, emoji: game.emoji, slug: game.slug, description: game.description,
    themes: game.type === 'memory' ? Object.entries(game.themes ?? {}).flatMap(([name, cards]) =>
      Array.isArray(cards) && cards.length >= 4 ? [{ name, pairs: Math.min(cards.length, 20) }] : []) : [],
    pickTruthOrDare: game.pickTruthOrDare === true, adultsOnly: game.adultsOnly === true,
  }));
  const requested = Array.isArray(params.game) ? params.game[0] : params.game;
  const initialSlug = requested ? games.find(game => game.slug === requested)?.slug ?? '' : games[0]?.slug ?? '';
  return <NewRoomForm key={initialSlug} games={games} initialSlug={initialSlug} loadError={!!error} />;
}
