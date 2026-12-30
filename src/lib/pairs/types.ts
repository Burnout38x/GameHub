import { shuffled, type LiveBase } from '../live/types';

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
    body: 'Pull down to aim, then tap Shoot. Everyone gets one shot per table. Land in the outer ring for 1, the middle for 3 or the centre for 5.',
    small:
      'A scoring shot earns 2 extra points per different rail banked, up to 6 extra. Watch the bumpers. The highest total wins.',
  },
  tidebound: {
    title: 'Build a chain of islands',
    unit: 'move',
    body: 'Claim a glowing tile beside your fleet for its value. Own three tiles on the same line for 3 bonus points. Use your ferry once to jump two spaces in a straight line.',
    small:
      'The order reverses each pass so every fleet gets the same number of moves. Three fleets play on a triangle with three directions to score. If surrounded, sail to any open tile for free.',
  },
  'word-vault': {
    title: 'Crack the same scramble',
    unit: 'word',
    body: 'Arrange the letters into a word that fits the category. Each of you has three tries. Guesses stay private. The answer appears after everyone finishes.',
    small:
      'Start at 6 points. Each miss costs 1. Buy a clue for 1 or the first letter for 2. A pass or three misses scores zero.',
  },
};
export function pairLength(slug: string, count: number) {
  const unit = pairRules[slug].unit;
  if (slug === 'bank-shot-bay') return `${count / 2} tables · 1 shot each`;
  if (slug === 'tidebound') return `${count / 2} moves each`;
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
// A full pass visits each fleet once. Reverse the next pass to balance first pick.
export function captain(turn: number, seats = 2) {
  const pos = turn % seats;
  return Math.floor(turn / seats) % 2 ? seats - 1 - pos : pos;
}

export function islands(random: () => number, seats: number): Islands {
  if (seats === 2) {
    const side = [0, ...shuffled([1, 1, 1, 2, 2, 2, 2, 3, 3, 4, 4], random)];
    const owners = Array(25).fill(-1);
    owners[0] = 0;
    owners[24] = 1;
    return { owners, values: [...side, 3, ...side.reverse()], ferries: [true, true], last: null };
  }
  // Rotate each value around the centre. The triangular map uses barycentric
  // coordinates [6-row, col, row-col] so each of the three corners is equivalent.
  const triangle = seats === 3;
  const n = triangle ? 7 : 6;
  const owners = Array(n * n).fill(-1);
  const values = Array(n * n).fill(0);
  const homes = triangle ? [0, 42, 48] : [0, 35, 5, 30];
  const bag = shuffled([1, 1, 2, 2, 2, 3, 3, 4], random);
  for (let cell = 0; cell < n * n; cell++) {
    let row = Math.floor(cell / n),
      col = cell % n;
    if (triangle && col > row) {
      owners[cell] = -2;
      continue;
    }
    if (homes.includes(cell) || values[cell]) continue;
    const value = bag.pop() ?? 3;
    for (let turn = 0; turn < seats; turn++) {
      values[row * n + col] = value;
      [row, col] = triangle ? [6 - col, row - col] : [col, 5 - row];
    }
  }
  homes.forEach((cell, i) => {
    owners[cell] = i;
    values[cell] = 0;
  });
  return { owners, values, ferries: homes.map(() => true), last: null };
}
export function reach(board: Islands, seat: number, distance: number) {
  const cells = new Set<number>();
  const n = Math.sqrt(board.owners.length);
  board.owners.forEach((owner, i) => {
    if (owner !== seat) return;
    for (const step of [-distance, distance]) {
      if (board.owners[i + n * step] === -1) cells.add(i + n * step);
      if ((i % n) + step < 0 || (i % n) + step >= n) continue;
      if (board.owners[i + step] === -1) cells.add(i + step);
      if (n === 7 && board.owners[i + (n + 1) * step] === -1) cells.add(i + (n + 1) * step);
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
  const n = Math.sqrt(board.owners.length);
  const counts = Array<number>(n * (n === 7 ? 3 : 2)).fill(0);
  board.owners.forEach((owner, i) => {
    if (owner !== seat) return;
    const row = Math.floor(i / n),
      col = i % n;
    counts[row]++;
    counts[n + col]++;
    if (n === 7) counts[2 * n + row - col]++;
  });
  return counts.flatMap((count, i) => (count >= 3 ? [i] : []));
}
export function claim(board: Islands, seat: number, cell: number) {
  const { normal, jump } = moves(board, seat);
  if (jump.includes(cell)) board.ferries[seat] = false;
  else if (!normal.includes(cell)) return false;
  board.owners[cell] = seat;
  board.last = cell;
  return true;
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
  left?: string[];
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

export const fresh = (): Entry => ({ attempts: [], clue: false, letter: false, points: null });
const sorted = (letters: string) => [...letters].sort().join('');

export function attemptWord(mine: Entry, move: Record<string, unknown>, answer: string) {
  if (mine.points !== null) return 'Your word is locked.';
  if (move.type === 'clue' && !mine.clue) mine.clue = true;
  else if (move.type === 'letter' && !mine.letter) mine.letter = true;
  else if (move.type === 'pass') mine.points = 0;
  else if (move.type === 'solve') {
    const text = typeof move.text === 'string' ? move.text.trim().toLowerCase() : '';
    if (sorted(text) !== sorted(answer)) return 'Use every letter exactly once.';
    if (mine.attempts.includes(text)) return 'Already tried. Rearrange the letters.';
    const points = availablePoints(mine);
    mine.attempts.push(text);
    if (text === answer) mine.points = points;
    else if (mine.attempts.length >= 3) mine.points = 0;
  } else return 'That option is unavailable.';
}
