import type { LivePlayer } from '@/lib/live/types';

export const tripLengths = [2, 4, 6] as const;
export function tripLength(rounds: number) { return tripLengths.find(n => n === rounds) ?? 4; }
export const lineLimit = 160;
export const noteLimit = 100;
export type Seat = 0 | 1;
export type Pair<T> = [T, T];
export type Phase = 'choose' | 'start' | 'build' | 'talk';
export interface Ticket { id: string; clue: string; activity: string }
export interface Destination extends Ticket { title: string; start: string; build: string; talk: string }
export interface AlbumPage {
  title: string; lead: Seat; lines: Pair<string>; question: string; notes: Pair<string>;
}
export interface PostcardView {
  kind: 'postcard'; version: number; ended: boolean; players: Pair<LivePlayer>; index: number; total: number;
  phase: Phase; lead: Seat; tickets: Ticket[]; destination: Destination | null; lines: Pair<string>;
  stamped: Pair<boolean>; completed: number; passed: number; album: AlbumPage[];
}
