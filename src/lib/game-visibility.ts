import { SOLO_FALLBACK } from './game-library';

// The migration keeps this row for existing rooms and historical results.
export const RETIRED_AFTER_DARK = 'truth-or-dare-after-dark';
export const AFTER_DARK_NOTICE = 'After Dark is now a deck in Truth or Dare. Choose it under Vibe for adults aged 18 and over.';

export function listingScope(game: { type: string; slug: string }) {
  if (game.type === 'solo') return 'solo';
  return SOLO_FALLBACK.some(entry => entry.slug === game.slug) ? 'online and solo' : 'online';
}
