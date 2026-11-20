import { isRecord, topScorers, type LiveBase, type LiveEngine, type LivePlayer } from '@/lib/live/types';
import { byId, cards, deal } from './cards';
import { gameLength, type DuetMode, type DuetSetup, type DuetView, type Pair, type Pick, type Seat, type Summary } from './types';

export interface DuetState extends LiveBase {
  kind: 'duet'; players: Pair<LivePlayer>; mode: DuetMode; deck: string[]; seen: string[];
  index: number; phase: 'pick' | 'reveal'; picks: Pair<Pick | null>; ready: Pair<boolean>;
  summary: Summary;
}
const isSeat = (value: unknown): value is Seat => value === 0 || value === 1;
function withSeat<T>(pair: Pair<T>, seat: Seat, value: T): Pair<T> {
  return seat === 0 ? [value, pair[1]] : [pair[0], value];
}
function score(s: DuetState, picks: Pair<Pick>): Summary {
  const [a, b] = picks;
  const match = a.choice === b.choice;
  const question = byId.get(s.deck[s.index])!.question;
  return {
    answered: s.summary.answered + 1, skipped: s.summary.skipped, matched: s.summary.matched + Number(match),
    hits: [s.summary.hits[0] + Number(a.guess === b.choice), s.summary.hits[1] + Number(b.guess === a.choice)],
    firstMatch: s.summary.firstMatch ?? (match ? question : null),
    firstSplit: s.summary.firstSplit ?? (match ? null : question),
  };
}
export const duetEngine: LiveEngine<DuetState, DuetSetup> = {
  type: 'duet', minPlayers: 2, maxPlayers: 2,
  parseSetup(raw) {
    const inputs = isRecord(raw) ? raw : {};
    const history = Array.isArray(inputs.seen) ? inputs.seen.slice(-cards.length) : [];
    return { mode: inputs.mode === 'predict' ? 'predict' : 'sync', seen: [...new Set(history.filter((id): id is string => typeof id === 'string' && byId.has(id)))] };
  },
  create({ players, rounds, seed, setup }) {
    if (players.length !== 2 || players[0].id === players[1].id) return { error: 'This game needs two different players.' };
    return {
      kind: 'duet', version: 1, ended: false, mode: setup.mode, players: [players[0], players[1]],
      ...deal(gameLength(rounds), setup.seen, seed), index: 0, phase: 'pick', picks: [null, null], ready: [false, false],
      summary: { answered: 0, matched: 0, skipped: 0, hits: [0, 0], firstMatch: null, firstSplit: null },
    };
  },
  parse(raw) {
    if (!isRecord(raw) || raw.kind !== 'duet' || !Array.isArray(raw.players) || raw.players.length !== 2 ||
        !Array.isArray(raw.deck) || !raw.deck.length || !raw.deck.every(id => byId.has(id)) ||
        !Number.isInteger(raw.index) || !raw.deck[Number(raw.index)] || !Array.isArray(raw.picks) || !isRecord(raw.summary)) return null;
    return raw as unknown as DuetState;
  },
  view(s, viewer): DuetView {
    const seat = s.players.findIndex(player => player.id === viewer);
    const [a,b] = s.picks;
    return {
      kind: s.kind, version: s.version, mode: s.mode, players: s.players, index: s.index, total: s.deck.length,
      card: byId.get(s.deck[s.index])!, phase: s.phase, ended: s.ended, mine: isSeat(seat) ? s.picks[seat] : null,
      locked: [!!a, !!b], ready: s.ready, reveal: s.phase === 'reveal' ? { picks: a && b ? [a,b] : null } : null,
      summary: s.summary,
    };
  },
  act(s, userId, move) {
    const seat = s.players.findIndex(player => player.id === userId);
    if (!isSeat(seat) || s.ended || !isRecord(move) || move.round !== s.index) return { error: 'That round is unavailable. Refresh and try again.' };
    const version = s.version + 1;
    if (move.type === 'next' && s.phase === 'reveal') {
      const ready = withSeat(s.ready, seat, true);
      if (s.ready[seat]) return { state: s, changed: false };
      if (!ready.every(Boolean)) return { state: { ...s, version, ready }, changed: true };
      if (s.index + 1 === s.deck.length) return { state: { ...s, version, ready, ended: true }, changed: true };
      return { state: { ...s, version, index: s.index + 1, phase: 'pick', ready: [false, false], picks: [null, null] }, changed: true };
    }
    if (s.phase !== 'pick' || s.picks[seat]) return { error: 'Your answer is already locked.' };
    if (move.type === 'skip') return { state: { ...s, version, phase: 'reveal', picks: [null, null], summary: { ...s.summary, skipped: s.summary.skipped + 1 } }, changed: true };
    if (move.type !== 'pick' || !isSeat(move.choice) || (s.mode === 'predict' && !isSeat(move.guess))) return { error: 'Choose a player for each answer.' };
    const picks = withSeat(s.picks, seat, { choice: move.choice, guess: s.mode === 'predict' ? move.guess as Seat : null });
    const [a,b] = picks;
    if (a && b) return { state: { ...s, version, picks, phase: 'reveal', summary: score(s, [a,b]) }, changed: true };
    return { state: { ...s, version, picks }, changed: true };
  },
  advance: state => ({ state, changed: false }),
  // A couple can end an untimed conversation without declaring a forfeit.
  remove: state => ({ state, changed: false }), progressed: () => false,
  rounds: s => s.deck.length,
  settle(s) {
    if (!s.ended) return null;
    const scores = Object.fromEntries(s.players.map((p,i) => [p.id, s.mode === 'predict' ? s.summary.hits[i] : s.summary.matched]));
    return { scores, winners: s.mode === 'predict' ? topScorers(scores) : [] };
  },
};
