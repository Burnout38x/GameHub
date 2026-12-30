import { isRecord, seeded, shuffled, topScorers, type LiveBase, type LiveEngine } from '../live/types';
import { gameLength } from '../duet/types';
import { prompts, topics, words } from './cards';
import {
  attemptWord,
  fresh,
  islands,
  claim,
  captain,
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
  left?: string[];
  seen: string[];
  cards: string[];
  answer: string | null;
  verdict: string | null;
  board?: Islands;
  entries: Entry[];
  ready: boolean[];
  puzzles: string[];
}

const active = (state: State, i: number) => !state.left?.includes(state.players[i].id);
const complete = (state: State) => state.entries.every((e, i) => !active(state, i) || e.points !== null);
const wordAt = (state: State) => words.find((w) => w.id === state.cards[state.round])!;
export function scramble(word: string, random: () => number) {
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
  const common = { left: state.left, kind, variant, players, version, round, total, scores, ended, forfeited };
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
        ? { answer: card.answer, points: state.entries.map((e) => e.points ?? 0), clue: card.clue }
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

function skipDepartures(s: State) {
  while (!s.ended && !active(s, captain(s.round, s.players.length))) step(s);
}
function applyGrid(s: State, seat: number, move: Record<string, unknown>) {
  const board = s.board!;
  if (captain(s.round, s.players.length) !== seat || move.type !== 'claim' || typeof move.cell !== 'number')
    return 'Wait for your move.';
  if (!claim(board, seat, move.cell)) return 'Choose an open, reachable island.';
  s.scores = s.players.map((_, i) => territory(board, i));
  step(s);
  skipDepartures(s);
}
function advanceWord(s: State) {
  if (!s.ready.every((ready, i) => ready || !active(s, i))) return;
  step(s);
  if (!s.ended) {
    s.entries = s.players.map(fresh);
    s.ready = s.players.map(() => false);
  }
}
function scoreWord(s: State) {
  if (!complete(s)) return;
  s.entries.forEach((entry, i) => {
    if (active(s, i)) s.scores[i] += entry.points!;
  });
  if (s.round + 1 === s.total) s.ended = true;
}

function applyWord(s: State, seat: number, move: Record<string, unknown>) {
  const card = wordAt(s);
  const mine = s.entries[seat];
  // Each player's sequence is independent. Concurrent submissions are both valid.
  if (move.sequence !== mine.attempts.length + Number(mine.letter) + Number(mine.clue)) return 'Your puzzle changed.';
  if (complete(s)) {
    if (move.type !== 'next' || s.ready[seat]) return 'Wait for the next word.';
    s.ready[seat] = true;
    advanceWord(s);
    return;
  }
  const error = attemptWord(mine, move, card.answer);
  if (error) return error;
  scoreWord(s);
}

export function pairEngine(variant: PairVariant): LiveEngine<State, { seen: string[] }> {
  const maxPlayers = { heart: 2, grid: 4, word: 10 }[variant];
  return {
    type: 'duet',
    minPlayers: 2,
    maxPlayers,
    parseSetup: (raw) => ({
      seen: isRecord(raw) && Array.isArray(raw.seen) ? raw.seen.filter((x) => typeof x === 'string') : [],
    }),
    create({ players, rounds, setup, seed }) {
      if (
        players.length < 2 ||
        players.length > maxPlayers ||
        new Set(players.map((p) => p.id)).size !== players.length
      )
        return { error: 'Check the player list.' };
      const total = (gameLength(rounds) / 2) * (variant === 'grid' ? players.length : variant === 'heart' ? 2 : 1);
      const random = seeded(seed);
      return {
        kind: 'duet',
        variant,
        version: 1,
        players,
        round: 0,
        total,
        scores: players.map(() => 0),
        ended: false,
        forfeited: null,
        ...deal(variant, total, setup.seen, random),
        answer: null,
        verdict: null,
        entries: players.map(fresh),
        ready: players.map(() => false),
        ...(variant === 'grid' ? { board: islands(random, players.length) } : {}),
      };
    },
    parse(raw) {
      if (
        !isRecord(raw) ||
        raw.kind !== 'duet' ||
        raw.variant !== variant ||
        !Array.isArray(raw.players) ||
        raw.players.length < 2 ||
        raw.players.length > maxPlayers ||
        (raw.left !== undefined && !Array.isArray(raw.left)) ||
        !Array.isArray(raw.cards) ||
        !Number.isSafeInteger(raw.version) ||
        typeof raw.round !== 'number' ||
        !Number.isInteger(raw.round) ||
        typeof raw.total !== 'number' ||
        raw.round < 0 ||
        raw.round >= raw.total ||
        !Array.isArray(raw.scores) ||
        raw.scores.length !== raw.players.length ||
        (variant === 'word' &&
          (!Array.isArray(raw.entries) ||
            raw.entries.length !== raw.players.length ||
            !Array.isArray(raw.ready) ||
            raw.ready.length !== raw.players.length))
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
        state.left?.includes(id) ||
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
      if (state.ended || state.left?.includes(id) || !state.players.some((p) => p.id === id))
        return { state, changed: false };
      if (state.players.length - (state.left?.length ?? 0) > 2) {
        const s = structuredClone(state);
        s.left = [...(s.left ?? []), id];
        s.version++;
        if (variant === 'grid') skipDepartures(s);
        else if (complete(state)) advanceWord(s);
        else scoreWord(s);
        return { state: s, changed: true };
      }
      return {
        state: { ...state, version: state.version + 1, ended: true, forfeited: id, answer: null },
        changed: true,
      };
    },
    settle(state) {
      if (!state.ended) return null;
      const scores = Object.fromEntries(
        state.players.map((p, i) => [p.id, state.scores[i]] as const).filter(([id]) => !state.left?.includes(id)),
      );
      return {
        scores,
        winners: state.forfeited ? Object.keys(scores).filter((id) => id !== state.forfeited) : topScorers(scores),
      };
    },
    rounds: (s) => (s.total * 2) / (variant === 'grid' ? s.players.length : variant === 'heart' ? 2 : 1),
    progressed: (s) =>
      variant === 'grid'
        ? s.board?.last != null
        : s.round > 0 || s.answer !== null || (variant === 'word' && complete(s)),
  };
}
