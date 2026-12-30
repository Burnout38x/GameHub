import { isRecord, seeded, shuffled, topScorers, type LiveBase, type LiveEngine } from '../live/types';
import { gameLength } from '../duet/types';
import { prompts, topics, words } from './cards';
import {
  availablePoints,
  captain,
  moves,
  territory,
  type Entry,
  type Islands,
  type PairVariant,
  type PairView,
} from './types';

interface State extends LiveBase {
  kind: 'duet';
  variant: PairVariant;
  round: number;
  total: number;
  scores: number[];
  forfeited: string | null;
  seen: string[];
  cards: string[];
  answer: string | null;
  verdict: string | null;
  board?: Islands;
  entries: Entry[];
  ready: boolean[];
  puzzles: string[];
}

const fresh = (): Entry => ({ attempts: [], clue: false, letter: false, points: null });
const complete = (state: State) => state.entries.every((e) => e.points !== null);
const wordAt = (state: State) => words.find((w) => w.id === state.cards[state.round])!;
const sorted = (letters: string) => [...letters].sort().join('');

function islands(random: () => number): Islands {
  const side = [0, ...shuffled([1, 1, 1, 2, 2, 2, 2, 3, 3, 4, 4], random)];
  const owners = Array(25).fill(-1);
  owners[0] = 0;
  owners[24] = 1;
  return { owners, values: [...side, 3, ...side.reverse()], ferries: [true, true], last: null };
}

function scramble(word: string, random: () => number) {
  let best = word,
    fixed = word.length;
  for (let i = 0; i < 16 && fixed; i++) {
    const puzzle = shuffled([...word], random).join('');
    const same = [...puzzle].filter((c, j) => c === word[j]).length;
    if (same < fixed) {
      best = puzzle;
      fixed = same;
    }
  }
  return best === word ? word.slice(1) + word[0] : best;
}

function deal(variant: PairVariant, total: number, history: string[], random: () => number) {
  if (variant === 'grid') return { cards: [], seen: [], puzzles: [] };
  const cards: string[] = [];
  const bank = variant === 'word' ? words : prompts;
  const old = history.filter((id) => bank.some((c) => c.id === id));
  const order = shuffled(Object.keys(topics), random);
  for (let i = 0; i < total; i++) {
    const category = order[Math.floor(i / 2) % order.length];
    const candidates = (variant === 'word' ? words : prompts.filter((c) => c.topic === category))
      .map((c) => c.id)
      .filter((id) => !cards.includes(id));
    // Exhaust unseen cards in each topic, then choose the least recently played.
    const newCards = candidates.filter((id) => !old.includes(id));
    cards.push(
      newCards.length ? newCards[Math.floor(random() * newCards.length)] : old.find((id) => candidates.includes(id))!,
    );
  }
  return {
    cards,
    seen: [...old.filter((id) => !cards.includes(id)), ...cards],
    puzzles: variant === 'word' ? cards.map((word) => scramble(word, random)) : [],
  };
}

function view(state: State, viewer: string): PairView {
  const { kind, variant, players, version, round, total, scores, ended, forfeited } = state;
  const common = { kind, variant, players, version, round, total, scores, ended, forfeited };
  if (variant === 'grid') return { ...common, board: state.board };
  if (variant === 'heart') {
    const { text, topic } = prompts.find((p) => p.id === state.cards[round])!;
    return { ...common, heart: { text, topic, answer: state.answer, verdict: state.verdict } };
  }
  const card = wordAt(state);
  const mine = state.entries[players.findIndex((p) => p.id === viewer)] ?? fresh();
  return {
    ...common,
    word: {
      category: card.category,
      letters: state.puzzles[round],
      mine,
      clue: mine.clue ? card.clue : null,
      first: mine.letter ? card.answer[0] : null,
      locked: state.entries.map((e) => e.points !== null),
      ready: state.ready,
      result: complete(state)
        ? { answer: card.answer, points: state.entries.map((e) => e.points!), clue: card.clue }
        : null,
    },
  };
}

function step(s: State) {
  if (s.round + 1 === s.total) s.ended = true;
  else s.round++;
}

function applyHeart(s: State, seat: number, move: Record<string, unknown>) {
  const turn = s.round % 2;
  const name = s.players[turn].name;
  if (move.type === 'pass' && s.answer === null) {
    s.verdict = s.players[seat].name + ' passed. No points.';
  } else if (s.answer === null) {
    if (seat !== turn || move.type !== 'answer') return 'Wait for your partner’s answer.';
    const text = typeof move.text === 'string' ? move.text.trim() : '';
    if (!text || text.length > 220 || text.includes('\u0000')) return 'Write an answer of up to 220 characters.';
    s.answer = text;
    return;
  } else {
    if (seat === turn || (move.type !== 'approve' && move.type !== 'decline'))
      return 'Only your partner can judge your answer.';
    if (move.type === 'approve') {
      s.scores[turn]++;
      s.verdict = name + ' earned a point.';
    } else s.verdict = 'No point for ' + name + ' this time.';
  }
  s.answer = null;
  step(s);
}

function applyGrid(s: State, seat: number, move: Record<string, unknown>) {
  const board = s.board!;
  const { normal, jump } = moves(board, seat);
  const cell = move.cell;
  if (captain(s.round) !== seat || move.type !== 'claim' || typeof cell !== 'number') return 'Wait for your move.';
  if (jump.includes(cell)) board.ferries[seat] = false;
  else if (!normal.includes(cell)) return 'Choose an open, reachable island.';
  board.owners[cell] = seat;
  board.last = cell;
  s.scores = s.players.map((_, i) => territory(board, i));
  step(s);
}

function applyWord(s: State, seat: number, move: Record<string, unknown>) {
  const card = wordAt(s);
  const mine = s.entries[seat];
  // Each player's sequence is independent. Concurrent submissions are both valid.
  if (move.sequence !== mine.attempts.length + Number(mine.letter) + Number(mine.clue)) return 'Your puzzle changed.';
  if (complete(s)) {
    if (move.type !== 'next' || s.ready[seat]) return 'Wait for the next word.';
    s.ready[seat] = true;
    if (s.ready.every(Boolean)) {
      step(s);
      if (!s.ended) {
        s.entries = [fresh(), fresh()];
        s.ready = [false, false];
      }
    }
    return;
  }
  if (mine.points !== null) return 'Your word is locked.';
  if (move.type === 'clue' && !mine.clue) mine.clue = true;
  else if (move.type === 'letter' && !mine.letter) mine.letter = true;
  else if (move.type === 'pass') mine.points = 0;
  else if (move.type === 'solve') {
    const text = typeof move.text === 'string' ? move.text.trim().toLowerCase() : '';
    if (sorted(text) !== sorted(card.answer)) return 'Use every letter exactly once.';
    if (mine.attempts.includes(text)) return 'Already tried. Rearrange the letters.';
    const points = availablePoints(mine);
    mine.attempts.push(text);
    if (text === card.answer) mine.points = points;
    else if (mine.attempts.length >= 3) mine.points = 0;
  } else return 'That option is unavailable.';
  if (complete(s)) {
    s.entries.forEach((entry, i) => {
      s.scores[i] += entry.points!;
    });
    if (s.round + 1 === s.total) s.ended = true;
  }
}

export function pairEngine(variant: PairVariant): LiveEngine<State, { seen: string[] }> {
  return {
    type: 'duet',
    minPlayers: 2,
    maxPlayers: 2,
    parseSetup: (raw) => ({
      seen: isRecord(raw) && Array.isArray(raw.seen) ? raw.seen.filter((x) => typeof x === 'string') : [],
    }),
    create({ players, rounds, setup, seed }) {
      if (players.length !== 2 || players[0].id === players[1].id) return { error: 'Invite a second player.' };
      const total = gameLength(rounds) / (variant === 'word' ? 2 : 1);
      const random = seeded(seed);
      return {
        kind: 'duet',
        variant,
        version: 1,
        players,
        round: 0,
        total,
        scores: [0, 0],
        ended: false,
        forfeited: null,
        ...deal(variant, total, setup.seen, random),
        answer: null,
        verdict: null,
        entries: [fresh(), fresh()],
        ready: [false, false],
        ...(variant === 'grid' ? { board: islands(random) } : {}),
      };
    },
    parse(raw) {
      if (
        !isRecord(raw) ||
        raw.kind !== 'duet' ||
        raw.variant !== variant ||
        !Array.isArray(raw.players) ||
        raw.players.length !== 2 ||
        !Array.isArray(raw.cards) ||
        !Number.isSafeInteger(raw.version) ||
        typeof raw.round !== 'number' ||
        !Number.isInteger(raw.round) ||
        typeof raw.total !== 'number' ||
        raw.round < 0 ||
        raw.round >= raw.total ||
        !Array.isArray(raw.scores)
      )
        return null;
      if (
        variant === 'grid'
          ? !isRecord(raw.board)
          : !(variant === 'heart' ? prompts : words).some(
              (c) => c.id === (raw.cards as string[])[raw.round as number],
            )
      )
        return null;
      return raw as unknown as State;
    },
    view,
    act(state, id, move) {
      const seat = state.players.findIndex((p) => p.id === id);
      if (
        state.ended ||
        seat === -1 ||
        !isRecord(move) ||
        move.round !== state.round ||
        (variant !== 'word' && move.version !== state.version)
      )
        return { error: 'The turn changed. Check the board and try again.' };
      const s = structuredClone(state);
      const error =
        variant === 'heart'
          ? applyHeart(s, seat, move)
          : variant === 'grid'
            ? applyGrid(s, seat, move)
            : applyWord(s, seat, move);
      if (error) return { error };
      s.version++;
      return { state: s, changed: true };
    },
    advance: (state) => ({ state, changed: false }),
    remove(state, id) {
      if (state.ended || !state.players.some((p) => p.id === id)) return { state, changed: false };
      return {
        state: { ...state, version: state.version + 1, ended: true, forfeited: id, answer: null },
        changed: true,
      };
    },
    settle(state) {
      if (!state.ended) return null;
      const scores = Object.fromEntries(state.players.map((p, i) => [p.id, state.scores[i]]));
      return {
        scores,
        winners: state.forfeited
          ? state.players.filter((p) => p.id !== state.forfeited).map((p) => p.id)
          : topScorers(scores),
      };
    },
    rounds: (s) => s.total * (variant === 'word' ? 2 : 1),
    progressed: (s) => s.round > 0 || s.answer !== null || (variant === 'word' && complete(s)),
  };
}
