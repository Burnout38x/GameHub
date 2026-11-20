import { isRecord, type LiveBase, type LiveEngine, type LivePlayer } from '@/lib/live/types';
import { destinations, destinationById, planTrip } from './destinations';
import { lineLimit, noteLimit, tripLength, type AlbumPage, type Pair, type Phase, type PostcardView, type Seat } from './types';

export interface Trip extends LiveBase {
  kind: 'postcard'; players: Pair<LivePlayer>; route: string[]; seen: string[]; index: number;
  phase: Phase; chosen: string | null; lines: Pair<string>; notes: Pair<string | null>;
  album: AlbumPage[]; passed: number;
}
const leadOf = (s: Trip): Seat => s.index % 2 === 0 ? 0 : 1;
const offered = (s: Trip) => s.route.slice(s.index * 2, s.index * 2 + 2);
function leaveStop(s: Trip): Trip {
  const ended = (s.index + 1) * 2 === s.route.length;
  return { ...s, ended, index: ended ? s.index : s.index + 1, phase: 'choose', chosen: null, lines: ['', ''], notes: [null, null] };
}
function within(value: unknown, max: number, optional = false): value is string {
  return typeof value === 'string' && value.length <= max && (optional || value.trim().length > 0);
}
export const postcardEngine: LiveEngine<Trip, { seen: string[] }> = {
  type: 'postcard', minPlayers: 2, maxPlayers: 2,
  parseSetup(raw) {
    const history = isRecord(raw) && Array.isArray(raw.seen) ? raw.seen.slice(-destinations.length) : [];
    return { seen: history.filter((id): id is string => typeof id === 'string' && destinationById.has(id)) };
  },
  create({ players, rounds, setup, seed }) {
    if (players.length !== 2 || players[0].id === players[1].id) return { error: 'Invite one partner to begin your trip.' };
    return { kind: 'postcard', version: 1, players: [players[0], players[1]], ended: false, ...planTrip(tripLength(rounds), setup.seen, seed),
      index: 0, phase: 'choose', chosen: null, lines: ['', ''], notes: [null, null], album: [], passed: 0 };
  },
  parse(raw) {
    if (!isRecord(raw) || raw.kind !== 'postcard' || !Array.isArray(raw.players) || raw.players.length !== 2 ||
        !Array.isArray(raw.route) || !raw.route.every(id => destinationById.has(id)) || !Number.isInteger(raw.index) ||
        !raw.route[Number(raw.index) * 2] || !Array.isArray(raw.album) || !Array.isArray(raw.lines) || !Array.isArray(raw.notes)) return null;
    return raw as unknown as Trip;
  },
  view(s): PostcardView {
    const tickets = !s.ended && s.phase === 'choose' ? offered(s).map(id => {
      const { clue, activity } = destinationById.get(id)!;
      return { id, clue, activity };
    }) : [];
    return {
      kind: s.kind, version: s.version, ended: s.ended, players: s.players, index: s.index, total: s.route.length / 2,
      phase: s.phase, lead: leadOf(s), tickets, destination: s.chosen ? destinationById.get(s.chosen)! : null,
      lines: s.lines, stamped: [s.notes[0] !== null, s.notes[1] !== null],
      completed: s.album.length, passed: s.passed, album: s.album,
    };
  },
  act(s, viewer, move) {
    const seat = s.players.findIndex(player => player.id === viewer);
    if (seat !== 0 && seat !== 1) return { error: 'This trip is for its two players.' };
    if (s.ended || !isRecord(move) || move.round !== s.index || move.phase !== s.phase) return { error: 'The postcard has changed. Try the current step.' };
    const lead = leadOf(s);
    const current = { ...s, version: s.version + 1 };
    if (move.type === 'pass' && s.phase !== 'talk') return { state: leaveStop({ ...current, passed: s.passed + 1 }), changed: true };
    if (s.phase === 'choose' && move.type === 'open') {
      if (lead !== seat || typeof move.ticket !== 'string' || !offered(s).includes(move.ticket)) return { error: 'The trip lead chooses one of the two tickets.' };
      return { state: { ...current, chosen: move.ticket, phase: 'start' }, changed: true };
    }
    if ((s.phase === 'start' || s.phase === 'build') && move.type === 'write') {
      if (seat !== (s.phase === 'start' ? lead : 1-lead)) return { error: 'It is your partner’s turn to write.' };
      if (!within(move.text, lineLimit)) return { error: `Write 1–${lineLimit} characters for the postcard.` };
      const lines: Pair<string> = [...s.lines];
      lines[seat] = move.text.trim();
      return { state: { ...current, lines, phase: s.phase === 'start' ? 'build' : 'talk' }, changed: true };
    }
    if (s.phase === 'talk' && move.type === 'stamp') {
      if (s.notes[seat] !== null) return { state: s, changed: false };
      if (!within(move.note, noteLimit, true)) return { error: `Keep your optional note under ${noteLimit + 1} characters.` };
      const notes: Pair<string | null> = [...s.notes];
      notes[seat] = move.note.trim();
      if (notes[0] === null || notes[1] === null) return { state: { ...current, notes }, changed: true };
      const d = destinationById.get(s.chosen!)!;
      const page: AlbumPage = { title: d.title, lead, lines: s.lines, question: d.talk, notes: [notes[0], notes[1]] };
      return { state: leaveStop({ ...current, album: [...s.album, page] }), changed: true };
    }
    return { error: 'Choose an action for this step.' };
  },
  advance: state => ({ state, changed: false }),
  remove: state => ({ state, changed: false }), progressed: () => false,
  rounds: s => s.route.length / 2,
  settle: s => s.ended ? { scores: Object.fromEntries(s.players.map(p => [p.id, s.album.length])), winners: [] } : null,
};
