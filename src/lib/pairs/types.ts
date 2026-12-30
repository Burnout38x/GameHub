import type { LiveBase } from '../live/types';

export const pairRules: Record<string, { title: string; body: string; small: string; unit: string }> = {
  'between-us': {
    title: 'How well do you know each other?',
    unit: 'card',
    body: 'Take turns guessing what your partner would say or sharing something you’ve noticed about them. Write your answer and send it to your partner.',
    small:
      'Only the other player can approve it for one point or decline it. Either of you may pass a card. A pass scores zero.',
  },
  'bank-shot-bay': {
    title: 'Aim for the bullseye',
    unit: 'shot',
    body: 'Pull down to aim, then tap Shoot. Both players get one shot per table. Land in the outer ring for 1, the middle for 3 or the centre for 5.',
    small:
      'A scoring shot earns 2 extra points per different rail banked, up to 6 extra. Watch the bumpers. The highest total wins.',
  },
  tidebound: {
    title: 'Build a chain of islands',
    unit: 'move',
    body: 'Claim a glowing tile beside your fleet for its value. Lead a row or column with three tiles for 3 bonus points. Use your ferry once to jump two spaces in a straight line.',
    small:
      'One opening move, then two at a time until the last move. Both sides get equal turns. If surrounded, sail to any open tile for free.',
  },
  'word-vault': {
    title: 'Crack the same scramble',
    unit: 'word',
    body: 'Arrange the letters into a word that fits the category. Each of you has three tries. Both answers stay private until both players finish.',
    small:
      'Start at 6 points. Each miss costs 1. Buy a clue for 1 or the first letter for 2. A pass or three misses scores zero.',
  },
};
export function pairLength(slug: string, count: number) {
  const unit = pairRules[slug].unit;
  if (slug === 'word-vault') return `${count / 2} words each`;
  return `${count} ${unit}s · ${count / 2} each`;
}
export type PairVariant = 'heart' | 'grid' | 'word';
export interface Islands {
  values: number[];
  owners: number[];
  ferries: boolean[];
  last: number | null;
}
export const captain = (turn: number) => Math.floor((turn + 1) / 2) % 2;
export function reach(board: Islands, seat: number, distance: number) {
  const cells = new Set<number>();
  board.owners.forEach((owner, i) => {
    if (owner !== seat) return;
    for (const step of [-distance, distance]) {
      if ((i % 5) + step >= 0 && (i % 5) + step < 5 && board.owners[i + step] === -1) cells.add(i + step);
      if (board.owners[i + 5 * step] === -1) cells.add(i + 5 * step);
    }
  });
  return [...cells];
}
export function moves(board: Islands, seat: number) {
  const adjacent = reach(board, seat, 1);
  if (!adjacent.length)
    return { normal: board.owners.flatMap((owner, i) => (owner === -1 ? [i] : [])), jump: [], rescue: true };
  return {
    normal: adjacent,
    jump: board.ferries[seat] ? reach(board, seat, 2).filter((i) => !adjacent.includes(i)) : [],
    rescue: false,
  };
}
export function lines(board: Islands, seat: number) {
  const result: number[] = [];
  for (let line = 0; line < 10; line++) {
    let count = 0;
    for (let i = 0; i < 5; i++) if (board.owners[line < 5 ? line * 5 + i : line - 5 + i * 5] === seat) count++;
    if (count >= 3) result.push(line);
  }
  return result;
}
export function territory(board: Islands, seat: number) {
  return (
    board.owners.reduce((sum, owner, i) => sum + (owner === seat ? board.values[i] : 0), 0) +
    3 * lines(board, seat).length
  );
}
export interface Entry {
  attempts: string[];
  clue: boolean;
  letter: boolean;
  points: number | null;
}
export const availablePoints = (mine: Entry) =>
  6 - mine.attempts.length - Number(mine.clue) - 2 * Number(mine.letter);
export interface PairView extends LiveBase {
  kind: 'duet';
  variant: PairVariant;
  round: number;
  total: number;
  scores: number[];
  forfeited: string | null;
  heart?: { text: string; topic: string; answer: string | null; verdict: string | null };
  board?: Islands;
  word?: {
    category: string;
    letters: string;
    mine: Entry;
    clue: string | null;
    first: string | null;
    locked: boolean[];
    ready: boolean[];
    result: { answer: string; points: number[]; clue: string } | null;
  };
}
