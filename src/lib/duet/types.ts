import type { LivePlayer } from '@/lib/live/types';
import type { DuetCard } from './cards';

export type Seat = 0 | 1;
export type Pair<T> = [T, T];
export type DuetMode = 'sync' | 'predict';
export interface Pick { choice: Seat; guess: Seat | null }
export interface DuetSetup { mode: DuetMode; seen: string[] }
export const lengths = [6, 10, 14] as const;
export function gameLength(n: number) { return lengths.find(length => length === n) ?? 10; }
export const modeNames = { sync: 'Same page', predict: 'Read my mind' } as const;
export interface Summary {
  answered: number; matched: number; skipped: number; hits: Pair<number>;
  firstMatch: string | null; firstSplit: string | null;
}
export interface DuetView {
  kind: 'duet'; version: number; mode: DuetMode; players: Pair<LivePlayer>;
  index: number; total: number; card: DuetCard; phase: 'pick' | 'reveal'; ended: boolean;
  mine: Pick | null; locked: Pair<boolean>; ready: Pair<boolean>;
  reveal: { picks: Pair<Pick> | null } | null; summary: Summary;
}
