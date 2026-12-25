import { isRecord, seeded, type LiveEngine } from '../live/types';
import { buildCourse, isThrow, throwBall, type LagoonMatch, type Throw } from './engine';
import { randomSeries, SCENES, validSeries } from './series';
import type { LiveBase } from '../live/types';

interface Shot { move: Throw; points: number }
export interface LagoonView extends LiveBase {
  stream?: string;
  kind: 'lagoon';
  breeze: boolean;
  series: number[];
  shots: Shot[];
  forfeited?: string;
}

export function totals(shots: Shot[]): [number, number] {
  const scores: [number, number] = [0,0];
  shots.forEach((shot,i) => { scores[i%2] += shot.points; });
  return scores;
}

// Each series launch starts from pristine towers. Rebuild only that board,
// keeping room snapshots small and past points authoritative on both phones.
export function boardAt(view: LagoonView, turn = view.shots.length): LagoonMatch {
  const scene = SCENES[view.series[Math.floor(turn / 2)]];
  const board = buildCourse(scene.course, scene.variant);
  const shots = view.shots.slice(0,turn);
  const used: LagoonMatch['used'] = [[], []];
  shots.slice(turn - turn%6).forEach(({move},i) => used[i%2].push(move.ammo));
  return {
    turn, seat: turn%2 === 0 ? 0 : 1, scores: totals(shots), used, series: view.series, course: scene.course,
    breeze: view.breeze, ended: false, winner: null, pointsByTurn: shots.map(s => s.points),
    worlds: [board, structuredClone(board)],
  };
}

export const lagoonEngine: LiveEngine<LagoonView, { breeze: boolean }> = {
  type: 'lagoon', minPlayers: 2, maxPlayers: 2,
  parseSetup: raw => ({ breeze: isRecord(raw) && raw.breeze === true }),
  create({ players, rounds, seed, setup }) {
    if (players.length !== 2 || players[0].id === players[1].id) return { error: 'Two players are needed.' };
    return { kind: 'lagoon', version: 1, players, ended: false, breeze: setup.breeze,
      series: randomSeries(rounds === 6 ? 6 : 3, seeded(seed)), shots: [] };
  },
  parse(raw) {
    if (!isRecord(raw) || raw.kind !== 'lagoon' || !Number.isInteger(raw.version) || typeof raw.ended !== 'boolean'
      || typeof raw.breeze !== 'boolean' || !Array.isArray(raw.players) || raw.players.length !== 2
      || !validSeries(raw.series) || !Array.isArray(raw.shots) || raw.shots.length > raw.series.length*2
      || (!raw.ended && raw.shots.length === raw.series.length*2)
      || !raw.shots.every(s => isRecord(s) && isThrow(s.move) && Number.isSafeInteger(s.points))) return null;
    return raw as unknown as LagoonView;
  },
  view: state => state,
  act(state, userId, action) {
    if (state.ended || state.players[state.shots.length%2].id !== userId) return { error: 'Wait for your turn.' };
    if (!isRecord(action) || action.turn !== state.shots.length || !isThrow(action.shot)) return { error: 'This shot is invalid or out of date.' };
    const { ammo, angle, power, abilityFrame } = action.shot;
    const move = { ammo, angle, power, ...(abilityFrame !== undefined && { abilityFrame }) };
    const board = boardAt(state);
    if (board.used[board.seat].includes(ammo)) return { error: 'Choose an unused bird.' };
    if (!Number.isInteger(angle) || Math.round(power*100)/100 !== power) return { error: 'Invalid aim.' };
    const { points, replay, match } = throwBall(board, move);
    if (abilityFrame !== replay.abilityFrame) return { error: 'The skill must be used before impact.' };
    return { changed: true, state: { ...state, version: state.version + 1, ended: match.ended, shots: [...state.shots, { move, points }] } };
  },
  advance: state => ({ state, changed: false }),
  remove(state,userId) {
    return { state: { ...state, version: state.version + 1, forfeited: userId, ended: true }, changed: true };
  },
  settle(state) {
    if (!state.ended) return null;
    const points = totals(state.shots);
    const best = Math.max(...points);
    const winners = state.players.filter((p,i) => state.forfeited ? p.id !== state.forfeited : points[i] === best && best > 0);
    return { scores: Object.fromEntries(state.players.map((p,i) => [p.id, Math.round(points[i]/100)])), winners: winners.map(p=>p.id) };
  },
  rounds: state => state.series.length,
  progressed: state => state.shots.length > 0,
};
