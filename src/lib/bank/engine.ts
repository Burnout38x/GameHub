import { isRecord, topScorers, type LiveEngine } from '../live/types';
import { isAim, shoot, tableFor } from './physics';
import { totals, validRounds, type BankView } from './types';

export const bankEngine: LiveEngine<BankView, Record<string, never>> = {
  type: 'duet',
  minPlayers: 2,
  maxPlayers: 2,
  parseSetup: () => ({}),
  create({ players, rounds, seed }) {
    if (players.length !== 2 || players[0].id === players[1].id)
      return { error: 'Two different players are needed.' };
    if (!validRounds(rounds)) return { error: 'Choose 6, 10 or 14 shots.' };
    return {
      kind: 'duet',
      variant: 'bank',
      players,
      rounds,
      seed,
      version: 1,
      ended: false,
      forfeited: null,
      shots: [],
    };
  },
  parse(raw) {
    if (
      !isRecord(raw) ||
      raw.kind !== 'duet' ||
      raw.variant !== 'bank' ||
      !validRounds(raw.rounds) ||
      !Array.isArray(raw.players) ||
      raw.players.length !== 2 ||
      !raw.players.every((p) => isRecord(p) && typeof p.id === 'string' && typeof p.name === 'string') ||
      raw.players[0].id === raw.players[1].id ||
      !Number.isSafeInteger(raw.seed) ||
      !Array.isArray(raw.shots) ||
      raw.shots.length > raw.rounds ||
      (raw.forfeited !== null &&
        (!raw.players.some((p) => p.id === raw.forfeited) || raw.shots.length === raw.rounds)) ||
      raw.ended !== (raw.shots.length === raw.rounds || raw.forfeited !== null) ||
      raw.version !== 1 + raw.shots.length + Number(raw.forfeited !== null)
    )
      return null;
    const state = raw as unknown as BankView;
    for (const [turn, shot] of state.shots.entries()) {
      if (!isAim(shot)) return null;
      const actual = shoot(tableFor(state, turn), shot, false).shot;
      if (actual.points !== shot.points || actual.banks !== shot.banks || actual.ring !== shot.ring) return null;
    }
    return state;
  },
  view: (state) => state,
  act(state, userId, action) {
    const turn = state.shots.length;
    if (state.ended || state.players[turn % 2].id !== userId) return { error: 'Wait for your shot.' };
    if (!isRecord(action) || action.type !== 'shoot' || action.turn !== turn || !isAim(action)) {
      return { error: 'The table or aim changed. Check your shot and try again.' };
    }
    const { shot } = shoot(tableFor(state, turn), action, false);
    return {
      changed: true,
      state: {
        ...state,
        version: state.version + 1,
        shots: [...state.shots, shot],
        ended: turn + 1 === state.rounds,
      },
    };
  },
  advance: (state) => ({ state, changed: false }),
  remove(state, userId) {
    if (!state.players.some((p) => p.id === userId)) return { error: 'Unknown player.' };
    if (state.ended) return { state, changed: false };
    return { changed: true, state: { ...state, version: state.version + 1, ended: true, forfeited: userId } };
  },
  settle(state) {
    if (!state.ended) return null;
    const points = totals(state.shots);
    const scores = Object.fromEntries(state.players.map((p, i) => [p.id, points[i]]));
    const winners = state.forfeited
      ? state.players.filter((p) => p.id !== state.forfeited).map((p) => p.id)
      : topScorers(scores);
    return { scores, winners };
  },
  rounds: (state) => state.rounds,
  progressed: (state) => state.shots.length > 0,
};
