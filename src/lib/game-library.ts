export const GAME_CATEGORIES = [
  { id: 'trivia', label: 'Trivia & knowledge' },
  { id: 'words', label: 'Words & riddles' },
  { id: 'logic', label: 'Logic & numbers' },
  { id: 'conversation', label: 'Conversation' },
  { id: 'couples', label: 'Couples & connection' },
  { id: 'party', label: 'Party challenges' },
  { id: 'board', label: 'Board games' },
  { id: 'cards', label: 'Card games' },
  { id: 'strategy', label: 'Action & strategy' },
  { id: 'memory', label: 'Memory' },
] as const;
export type GameCategory = typeof GAME_CATEGORIES[number]['id'];
export type GameAudience = 'all' | 'couples' | 'groups' | 'family';
export type GameMode = 'all' | 'online' | 'local' | 'solo';
export type LibraryGame = { slug: string; name: string; description: string; type?: string };
export type LibraryFilters = { search: string; category: GameCategory | 'all'; audience: GameAudience; mode: GameMode };

// Categories describe play, rather than the engine used to run a game.
// Family picks are a narrow set of puzzles; conversation banks are not age-rated.
const taxonomy: Record<string, { category: GameCategory; audiences: GameAudience[] }> = {
  'pocket-paradise': { category: 'board', audiences: ['family', 'groups', 'couples'] },
  'market-day': { category: 'board', audiences: ['family', 'groups', 'couples'] },
  'eko-circuit': { category: 'strategy', audiences: ['family', 'groups', 'couples'] },
  'animal-guess': { category: 'logic', audiences: ['family', 'groups', 'couples'] },
  'between-us': { category: 'couples', audiences: ['couples'] },
  'bank-shot-bay': { category: 'strategy', audiences: ['family', 'groups', 'couples'] },
  'tidebound': { category: 'board', audiences: ['family', 'groups', 'couples'] },
  'word-vault': { category: 'words', audiences: ['family', 'groups', 'couples'] },
  'lagoon-launch': { category: 'strategy', audiences: ['family', 'groups', 'couples'] },
  'fortress-feud': { category: 'strategy', audiences: ['family', 'groups', 'couples'] },
  'brain-bowl': { category: 'trivia', audiences: ['groups', 'couples', 'family'] },
  'what-would-you-do': { category: 'conversation', audiences: ['groups', 'couples'] },
  whot: { category: 'cards', audiences: ['family', 'groups', 'couples'] },
  'doctor-dash': { category: 'trivia', audiences: ['groups', 'couples'] },
  'riddle-rush': { category: 'words', audiences: ['groups', 'couples'] },
  'emoji-movie': { category: 'trivia', audiences: ['groups', 'couples'] },
  'movie-trivia': { category: 'trivia', audiences: ['groups', 'couples'] },
  'never-have-i-ever': { category: 'conversation', audiences: ['groups', 'couples'] },
  'would-you-rather': { category: 'conversation', audiences: ['groups', 'couples'] },
  'truth-or-dare': { category: 'party', audiences: ['groups', 'couples'] },
  // Retired: merged into Truth or Dare as the After Dark vibe.
  'truth-or-dare-after-dark': { category: 'couples', audiences: ['couples', 'groups'] },
  'two-minute-challenge': { category: 'party', audiences: ['groups', 'couples'] },
  'memory-match': { category: 'memory', audiences: ['groups', 'couples', 'family'] },
  'number-guess': { category: 'logic', audiences: ['groups', 'couples', 'family'] },
  'mystery-card': { category: 'words', audiences: ['groups', 'couples', 'family'] },
  'reverse-definition': { category: 'words', audiences: ['groups', 'couples', 'family'] },
  'mental-math-duel': { category: 'logic', audiences: ['couples', 'family'] },
  'postcards-for-two': { category: 'couples', audiences: ['couples'] },
  'which-of-us': { category: 'couples', audiences: ['couples'] },
  'know-your-partner': { category: 'couples', audiences: ['couples'] },
  'who-remembers': { category: 'couples', audiences: ['couples'] },
  'code-crackers': { category: 'logic', audiences: ['groups', 'couples', 'family'] },
  'rule-discoverer': { category: 'logic', audiences: ['groups', 'couples', 'family'] },
  'word-chain': { category: 'words', audiences: ['groups', 'couples'] },
};
const engineCategories: Record<string, GameCategory> = { bowl: 'trivia', dilemma: 'conversation', whot: 'cards', battle: 'strategy', market: 'board', quiz: 'trivia', prompt: 'conversation', memory: 'memory', predict: 'couples', code: 'logic', rule: 'logic', chain: 'words', guess: 'logic' };
export function gameCategory(game: LibraryGame): GameCategory | undefined {
  return taxonomy[game.slug]?.category ?? engineCategories[game.type ?? ''];
}
export function gameCategoryLabel(game: LibraryGame): string {
  return GAME_CATEGORIES.find(category => category.id === gameCategory(game))?.label ?? 'More games';
}
export function matchesGame(game: LibraryGame, filters: LibraryFilters, mode: Exclude<GameMode, 'all'>): boolean {
  if (filters.mode !== 'all' && filters.mode !== mode) return false;
  if (filters.category !== 'all' && gameCategory(game) !== filters.category) return false;
  if (filters.audience !== 'all' && !taxonomy[game.slug]?.audiences.includes(filters.audience)) return false;
  const terms = filters.search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const text = `${game.name} ${game.description} ${gameCategoryLabel(game)}`.toLocaleLowerCase();
  return terms.every(term => text.includes(term));
}

const coverSlugs = new Set([
  'eko-circuit', 'postcards-for-two', 'which-of-us', 'brain-bowl', 'code-crackers', 'doctor-dash', 'emoji-movie', 'fortress-feud',
  'know-your-partner', 'market-day', 'memory-match', 'mental-math-duel',
  'movie-trivia', 'mystery-card', 'never-have-i-ever', 'number-guess',
  'pocket-paradise', 'reverse-definition', 'riddle-rush', 'rule-discoverer',
  'truth-or-dare', 'two-minute-challenge', 'what-would-you-do', 'who-remembers',
  'whot', 'word-chain', 'would-you-rather',
]);

export function gameCover(slug: string) {
  if (['animal-guess','between-us','bank-shot-bay','tidebound','word-vault'].includes(slug)) return `/covers/${slug}.svg`;
  if (slug === 'lagoon-launch') return '/covers/lagoon-launch.jpg';
  return coverSlugs.has(slug) ? `/covers/${slug}.webp` : '/brand/game-night.webp';
}

// These routes are bundled with the app. A failed catalog query shouldn't
// hide them. A successful query still respects the administrator's active list.
export const PRACTICE_GAMES = [
  { slug: 'animal-guess', name: 'Animal Guess Battle', emoji: '🐾', description: 'Identify a hidden animal with as few clues as possible.' },
  { slug: 'number-guess', name: 'Number Guess Battle', emoji: '🔢', description: 'Find the hidden number with higher and lower hints.' },
  { slug: 'bank-shot-bay', name: 'Bank Shot Bay', emoji: '🎯', description: 'Use the rails to bank the puck into the scoring rings.' },
  { slug: 'tidebound', name: 'Tidebound', emoji: '⛵', description: 'Outplay a computer fleet for control of the islands.' },
  { slug: 'word-vault', name: 'Word Vault', emoji: '🔐', description: 'Solve the scramble in three tries. Hints cost points.' },
];
export const SOLO_FALLBACK = [
  ...PRACTICE_GAMES,
  { slug: 'whot', name: 'Whot!', emoji: '🃏', description: 'Match shapes and numbers against the Machine. Empty your hand first.' },
  { slug: 'fortress-feud', name: 'Fortress Feud', emoji: '🏰', description: 'Build a fortress and aim your shots in a quick battle or campaign.' },
  { slug: 'pocket-paradise', name: 'Pocket Paradise', emoji: '🏡', description: 'Build a neighborhood and fulfill resident wishes in twenty moves.' },
].map(game => ({ ...game, id: game.slug, type: 'solo' }));
