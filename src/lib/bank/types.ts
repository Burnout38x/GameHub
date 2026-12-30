import type { LiveBase } from '../live/types';

export type Aim = { angle: number; power: number };
export type BankShot = Aim & { ring: number; banks: number; points: number };
export type Departure = { id: string; after: number };
export type BankView = LiveBase & {
  kind: 'duet';
  variant: 'bank';
  seed: number;
  /** Original match setting. Half this number is the table count per player. */
  rounds: 6 | 10 | 14;
  shots: BankShot[];
  /** Players retain their original seats, including for historical replays. */
  left?: Departure[];
  forfeited: string | null;
};

export type Fixture = Pick<BankView, 'players' | 'rounds' | 'left'>;
export type Slot = { seat: number; table: number };

// Each table runs in seat order. A departure removes only unplayed turns
// from this point onward, never a shot that contributed to a past score.
export function schedule({ players, rounds, left }: Fixture) {
  const departures = players.map((p) => left?.find((event) => event.id === p.id)?.after ?? Infinity);
  const slots: Slot[] = [];
  for (let table = 0; table < rounds / 2; table++) {
    for (let seat = 0; seat < players.length; seat++) {
      if (departures[seat] > slots.length) slots.push({ seat, table });
    }
  }
  return slots;
}

export function leftGame(view: BankView, id: string) {
  return view.forfeited === id || !!view.left?.some((d) => d.id === id);
}

export function totals(view: BankView, slots = schedule(view), count = view.shots.length) {
  const scores = view.players.map(() => 0);
  for (let i = 0; i < count; i++) scores[slots[i].seat] += view.shots[i].points;
  return scores;
}

export const validRounds = (n: unknown): n is BankView['rounds'] => n === 6 || n === 10 || n === 14;
