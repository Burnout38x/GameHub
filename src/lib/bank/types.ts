import type { LiveBase } from '../live/types';

export type Aim = { angle: number; power: number };
export type BankShot = Aim & { ring: number; banks: number; points: number };
export type BankView = LiveBase & {
  kind: 'duet';
  variant: 'bank';
  seed: number;
  /** Total shots, with a matching table for each pair. */
  rounds: 6 | 10 | 14;
  shots: BankShot[];
  forfeited: string | null;
};

export function totals(shots: BankShot[]): [number, number] {
  const scores: [number, number] = [0, 0];
  shots.forEach((shot, i) => {
    scores[i % 2] += shot.points;
  });
  return scores;
}

export const validRounds = (n: unknown): n is BankView['rounds'] => n === 6 || n === 10 || n === 14;
