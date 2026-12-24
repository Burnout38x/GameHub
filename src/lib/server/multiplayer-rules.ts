import type { Game } from '@/lib/types';
import { normalize } from '@/lib/local-games/logic';
import { nextTurnPlayer } from '@/lib/game-utils';
import { cardText } from '@/lib/truth-or-dare';

/** Pure multiplayer rules, shared by server transitions and regression tests. */
export function activeAnswers<T extends { profile_id: string }>(answers: T[], players: { profile_id: string }[]): T[] {
  const ids = new Set(players.map((p) => p.profile_id));
  return answers.filter((a) => ids.has(a.profile_id));
}

export function allowedAnswers(type: string, config: Record<string, any>, content: Record<string, any>): string[] {
  const choices = type === 'quiz' ? content.options : config.optionsFromContent ? content.choices : config.choices;
  return Array.isArray(choices) ? choices.filter((choice): choice is string => typeof choice === 'string') : [];
}

export function canChallengeTurn(state: { turnIndex: number; challengedTurn?: number; challenge?: unknown }): boolean {
  return !state.challenge && state.challengedTurn !== state.turnIndex;
}

/** Reject actions composed against a different (or unspecified) round. */
export function isCurrentRound(fromRound: unknown, currentRound: number): boolean {
  return typeof fromRound === 'number' && Number.isInteger(fromRound) && fromRound === currentRound;
}

const normalizeText = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

type Card = { content: Record<string, unknown> };
type DeckKind = 'quiz' | 'math' | 'prompt' | 'choice' | 'dare' | 'partner' | 'memories';

export function deckKind(game: Pick<Game, 'type' | 'config'> & { slug?: string }): DeckKind {
  if (game.type === 'quiz') return game.slug === 'mental-math-duel' ? 'math' : 'quiz';
  if (game.type === 'predict') return game.config?.freeText ? 'memories' : 'partner';
  if (game.config?.pickTruthOrDare) return 'dare';
  return game.config?.optionsFromContent ? 'choice' : 'prompt';
}

function validChoices(values: unknown): values is string[] {
  return Array.isArray(values) && values.length >= 2 &&
    values.every(value => typeof value === 'string' && value.trim() && value.length <= 200) &&
    new Set(values.map(normalizeText)).size === values.length;
}

// Skip ambiguous quiz cards until their replacement seeds are installed.
const retiredClues = new Set([
  'i have pages, words, and a cover. people read me.',
  'a tiny metal promise that two pieces of fabric will stay together.',
  'a door that only allows light through.',
  'a mathematical shortcut that repeats itself until a problem is solved.',
]);

function visibleClue(type: DeckKind, content: Card['content']): string {
  if (type === 'memories') return typeof content.question === 'string' ? normalizeText(content.question) : '';
  if (type === 'partner') {
    const { options, question } = content;
    if (!validChoices(options) || !options.every(value => value === value.trim())) return '';
    return typeof question === 'string' ? normalizeText(question) : '';
  }
  if (type === 'quiz' || type === 'math') {
    const { question, emoji, options, answer } = content;
    const clue = typeof question === 'string' ? normalizeText(question) : '';
    const symbols = typeof emoji === 'string' ? emoji.trim() : '';
    if (retiredClues.has(clue)) return '';
    if ((!clue && !symbols) || !validChoices(options) || typeof answer !== 'string' || !options.includes(answer)) return '';
    // Legacy Mental Math seeds offered negative choices outside the generator's result range.
    if (type === 'math' && /^\d+$/.test(answer) && options.some(option => /^[-−]\d+$/.test(option.trim()))) return '';
    return JSON.stringify([clue, symbols]);
  }
  const text = typeof content.text === 'string' ? normalizeText(content.text) : '';
  if (type === 'dare') return cardText(text);
  if (type === 'choice') {
    if (text === 'would you rather always say exactly what you think or never be able to lie for kindness?') return '';
    if (!text || !validChoices(content.choices)) return '';
    return JSON.stringify([text, content.choices.map(normalizeText).sort()]);
  }
  return text;
}

/** Build one playable card per visible clue, independent of row IDs and source order. */
export function uniqueCards<T extends Card>(type: DeckKind, rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter(({ content }) => {
    const key = content && visibleClue(type, content);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Rotate opening seats independently of who happened to solve the previous puzzle. */
export function nextPuzzleOpener(players: { profile_id: string }[], opener: string | undefined, last: string) {
  const current = players.some(p => p.profile_id === opener) ? opener : last;
  return nextTurnPlayer(players, current ?? last);
}

/** A word can fit a different predecessor, but a rejected connection cannot be replayed. */
export function chainLink(previous: string, word: string): string {
  return JSON.stringify([normalize(previous), normalize(word)]);
}
