import { isRecord, topScorers, type LiveEngine, type LivePlayer } from '../live/types';
import { isAim, shoot, tableAt, takeShot } from './physics';
import { leftGame, schedule, totals, validRounds, type BankView, type Departure } from './types';

function validPlayers(players: unknown): players is LivePlayer[] {
  if (!Array.isArray(players) || players.length < 2 || players.length > 10) return false;
  return players.every((p) => isRecord(p) && typeof p.id === 'string' && !!p.id.trim() && typeof p.name === 'string')
    && new Set(players.map(p => p.id)).size === players.length;
}

function parse(raw: unknown): BankView | null {
  if (!isRecord(raw) || raw.kind !== 'duet' || raw.variant !== 'bank' || !validRounds(raw.rounds)
    || !validPlayers(raw.players) || !Number.isSafeInteger(raw.seed)
    || !Array.isArray(raw.shots) || raw.shots.length > raw.players.length * raw.rounds / 2) return null;

  // Old two-seat matches have no departure log. A departure at shot N must
  // have been possible before computing the remainder of the schedule.
  const { players, rounds } = raw;
  const left: Departure[] = [];
  if (raw.left !== undefined) {
    if (!Array.isArray(raw.left) || raw.left.length > players.length - 2) return null;
    for (const entry of raw.left) {
      if (!isRecord(entry) || typeof entry.id !== 'string' || !players.some(p => p.id === entry.id)
        || left.some(d => d.id === entry.id) || typeof entry.after !== 'number' || !Number.isInteger(entry.after)
        || entry.after < (left.at(-1)?.after ?? 0) || entry.after > raw.shots.length
        || entry.after >= schedule({ players, rounds, left }).length) return null;
      left.push({ id: entry.id, after: entry.after });
    }
  }
  const slots = schedule({ players, rounds, left });
  const forfeit = raw.forfeited !== null;
  if (forfeit && (players.length - left.length !== 2 || !players.some(p => p.id === raw.forfeited)
    || left.some(d => d.id === raw.forfeited) || raw.shots.length === slots.length)) return null;
  if (raw.shots.length > slots.length || raw.ended !== (raw.shots.length === slots.length || forfeit)
    || raw.version !== 1 + raw.shots.length + left.length + Number(forfeit)) return null;

  const state = raw as unknown as BankView;
  for (const [turn, shot] of state.shots.entries()) {
    if (!isAim(shot)) return null;
    const actual = shoot(tableAt(state, slots[turn]), shot, false).shot;
    if (actual.points !== shot.points || actual.banks !== shot.banks || actual.ring !== shot.ring) return null;
  }
  return state;
}

export const bankEngine: LiveEngine<BankView, Record<string, never>> = {
  type: 'duet',
  minPlayers: 2,
  maxPlayers: 10,
  parseSetup: () => ({}),
  create({ players, rounds, seed }) {
    if (!validPlayers(players)) return { error: 'Choose 2 to 10 different players.' };
    if (!validRounds(rounds)) return { error: 'Choose 3, 5 or 7 tables.' };
    if (!Number.isSafeInteger(seed)) return { error: 'Choose a valid layout.' };
    return {
      kind: 'duet', variant: 'bank', players, rounds, seed, version: 1, ended: false, forfeited: null, shots: [],
    };
  },
  parse,
  view: (state) => state,
  act(state, userId, action) {
    const turn = state.shots.length;
    const slot = schedule(state)[turn];
    if (state.ended || !slot || state.players[slot.seat].id !== userId) return { error: 'Wait for your shot.' };
    if (!isRecord(action) || action.type !== 'shoot' || action.turn !== turn || !isAim(action))
      return { error: 'The table or aim changed. Check your shot and try again.' };
    return { changed: true, state: takeShot(state, action) };
  },
  advance: (state) => ({ state, changed: false }),
  remove(state, userId) {
    if (!state.players.some((p) => p.id === userId) || state.left?.some(d => d.id === userId)) {
      return { error: 'Unknown player.' };
    }
    if (state.ended) return { state, changed: false };
    const version = state.version + 1;
    if (state.players.length - (state.left?.length ?? 0) === 2) {
      return { changed: true, state: { ...state, version, ended: true, forfeited: userId } };
    }
    const left = [...(state.left ?? []), { id: userId, after: state.shots.length }];
    const remaining = { ...state, version, left };
    return { changed: true, state: { ...remaining, ended: schedule(remaining).length === state.shots.length } };
  },
  settle(state) {
    if (!state.ended) return null;
    const points = totals(state);
    const scores = Object.fromEntries(state.players.flatMap((p,i) => leftGame(state,p.id) ? [] : [[p.id, points[i]]]));
    return { scores, winners: state.forfeited ? Object.keys(scores) : topScorers(scores) };
  },
  rounds: (state) => state.rounds,
  progressed: (state) => state.shots.length > 0,
};
