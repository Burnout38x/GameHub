import test from 'node:test';
import assert from 'node:assert/strict';
import { pairEngine } from '../src/lib/pairs/engine';
import { captain, lines, moves, territory, type PairVariant, type PairView } from '../src/lib/pairs/types';
import { prompts, words } from '../src/lib/pairs/cards';
import { engineFor } from '../src/lib/live/registry';
import { seeded } from '../src/lib/live/types';

const players = [
  { id: 'a', name: 'Ada' },
  { id: 'b', name: 'Bayo' },
];
function start(variant: PairVariant, rounds = 6, seed = 42, seen: string[] = []) {
  const engine = pairEngine(variant);
  const state = engine.create({
    players,
    rounds,
    seed,
    mode: 'classic',
    setup: { seen },
    difficulty: 'mixed',
    seconds: null,
    now: 0,
  });
  assert.ok(!('error' in state));
  return state;
}
type State = ReturnType<typeof start>;
const view = (s: State, seat = 0) => pairEngine(s.variant).view(s, players[seat].id, 0) as PairView;
function act(s: State, seat: number, type: string, data: Record<string, unknown> = {}) {
  const e = s.entries[seat];
  const sequence = e.attempts.length + Number(e.letter) + Number(e.clue);
  return pairEngine(s.variant).act(
    s,
    players[seat].id,
    { type, sequence, round: s.round, version: s.version, ...data },
    0,
  );
}
function play(s: State, seat: number, type: string, data: Record<string, unknown> = {}) {
  const move = act(s, seat, type, data);
  assert.ok('state' in move && move.changed, JSON.stringify('error' in move && move.error));
  assert.equal(move.state.version, s.version + 1);
  assert.deepEqual(pairEngine(s.variant).parse(JSON.parse(JSON.stringify(move.state))), move.state);
  return move.state;
}

test('Each new room selects its own rules. Existing Which of Us rooms still work', () => {
  for (const [slug, variant] of [
    ['between-us', 'heart'],
    ['tidebound', 'grid'],
    ['word-vault', 'word'],
  ] as const) {
    const state = start(variant);
    assert.equal(engineFor('duet', slug)?.parse(state), state);
    assert.equal(engineFor('duet', 'which-of-us')?.parse(state), null);
    assert.equal(engineFor('duet', 'bank-shot-bay')?.parse(state), null);
    assert.equal(engineFor('duet', slug)?.parse({ ...state, variant: 'bank' }), null);
  }
});
test('Balanced themed cards and shuffled words avoid repeats within a game and consecutive early rematches', () => {
  assert.equal(new Set(prompts.map((p) => p.text)).size, 64);
  assert.equal(new Set(words.map((p) => p.answer)).size, 60);
  for (const kind of ['heart', 'word'] as const)
    for (const size of [6, 10, 14]) {
      let seen: string[] = [];
      for (let n = 0; n < 30; n++) {
        const s = start(kind, size, n, seen);
        assert.equal(new Set(s.cards).size, s.total);
        if (n === 1) assert.equal(s.cards.filter((id) => seen.includes(id)).length, 0);
        if (kind === 'heart')
          for (let i = 0; i < s.total; i += 2) {
            const topic = (i: number) => prompts.find((p) => p.id === s.cards[i])!.topic;
            assert.equal(topic(i), topic(i + 1));
          }
        else
          s.puzzles.forEach((letters, i) => {
            assert.notEqual(letters, s.cards[i]);
            assert.deepEqual([...letters].sort(), [...s.cards[i]].sort());
          });
        seen = s.seen;
      }
    }
});
test('Only the partner can judge, approval is idempotent and private text is purged after each verdict', () => {
  let s = start('heart');
  for (let i = 0; i < 6; i++) {
    const a = i % 2,
      b = 1 - a;
    const text = 'something personal';
    assert.ok('error' in act(s, b, 'answer', { text }));
    assert.ok('error' in act(s, a, 'answer', { text: '  ' }));
    assert.ok('error' in act(s, a, 'answer', { text: 'x'.repeat(221) }));
    assert.ok('error' in act(s, b, 'approve'));
    s = play(s, a, 'answer', { text });
    assert.equal(view(s, b).heart?.answer, text);
    for (const type of ['approve', 'decline', 'pass']) assert.ok('error' in act(s, a, type));
    const version = s.version;
    s = play(s, b, a === 0 ? 'approve' : 'decline');
    assert.ok(!JSON.stringify(s).includes(text));
    assert.ok('error' in act(s, b, 'approve', { round: i, version }));
  }
  assert.deepEqual(pairEngine('heart').settle(s), { scores: { a: 3, b: 0 }, winners: ['a'] });
});
test('Passing and conceding cannot create a point or disclose an unfinished answer', () => {
  const game = pairEngine('heart');
  const s = play(start('heart'), 1, 'pass');
  assert.equal(s.round, 1);
  const answered = play(s, 1, 'answer', { text: 'unpublished' });
  const exit = game.remove(answered, 'a', 0);
  assert.ok('state' in exit);
  assert.equal(view(exit.state).heart?.answer, null);
  assert.deepEqual(game.settle(exit.state), { scores: { a: 0, b: 0 }, winners: ['b'] });
});
test('Both players can solve the same puzzle concurrently. Private clues and scores cannot leak through polling', () => {
  let s = start('word');
  s = play(s, 0, 'clue');
  const answer = s.cards[0];
  assert.ok(view(s).word?.clue);
  assert.ok(!view(s, 1).word?.clue);
  assert.ok('error' in act(s, 0, 'letter', { sequence: 0 }));
  assert.ok('error' in act(s, 0, 'solve', { text: answer + 'x' }));
  s = play(s, 0, 'solve', { text: answer.toUpperCase() });
  assert.ok('error' in act(s, 0, 'pass'));
  assert.equal(view(s, 1).word?.result, null);
  assert.deepEqual(view(s, 1).scores, [0, 0]);
  assert.ok(!JSON.stringify(view(s, 1)).includes('"' + answer + '"'));
  s = play(s, 1, 'solve', { text: answer, version: 1 });
  assert.deepEqual(view(s).word?.result?.points, [5, 6]);
  s = play(s, 0, 'next');
  assert.ok('error' in act(s, 0, 'next'));
  s = play(s, 1, 'next');
  assert.equal(view(s).word?.mine.points, null);
  assert.ok('error' in act(s, 1, 'pass', { round: 0 }));
  for (let r = 1; r < 3; r++) {
    s = play(s, 0, 'pass');
    s = play(s, 1, 'pass');
    if (r === 1) s = play(play(s, 0, 'next'), 1, 'next');
  }
  assert.ok(s.ended);
  assert.deepEqual(pairEngine('word').settle(s), { scores: { a: 5, b: 6 }, winners: ['b'] });
});
test('Three unique misses lock the vault. An identical miss cannot burn a second attempt', () => {
  let s = start('word');
  const text = s.puzzles[0];
  s = play(s, 0, 'solve', { text });
  assert.ok('error' in act(s, 0, 'solve', { text }));
  for (let i = 1; s.entries[0].points === null && i < text.length; i++) {
    const next = text.slice(i) + text.slice(0, i);
    if (next !== s.cards[0]) s = play(s, 0, 'solve', { text: next });
  }
  assert.equal(s.entries[0].points, 0);
  assert.equal(s.entries[0].attempts.length, 3);
});
test('Tidebound cannot strand a fleet, double-spend a ferry, or give one player extra moves', () => {
  const random = seeded(100);
  for (const size of [6, 10, 14])
    for (let seed = 0; seed < 100; seed++) {
      let s = start('grid', size, seed);
      const initial = s.board!;
      assert.deepEqual(initial.values, [...initial.values].reverse());
      for (let turn = 0; turn < size; turn++) {
        const seat = captain(turn);
        const { normal, jump } = moves(s.board!, seat);
        assert.ok(normal.length);
        if (!s.board!.ferries[seat]) assert.equal(jump.length, 0);
        const options = [...normal, ...jump];
        const cell = options[Math.floor(random() * options.length)];
        assert.ok('error' in act(s, 1 - seat, 'claim', { cell }));
        assert.ok('error' in act(s, seat, 'claim', { cell: 0 }));
        const before = s;
        s = play(s, seat, 'claim', { cell });
        assert.equal(before.board!.owners[cell], -1);
        assert.ok('error' in act(s, seat, 'claim', { cell, round: turn, version: before.version }));
        if (jump.includes(cell)) assert.equal(s.board!.ferries[seat], false);
      }
      assert.ok(s.ended);
      for (const seat of [0, 1]) {
        assert.equal(s.board!.owners.filter((v) => v === seat).length, 1 + size / 2);
        assert.equal(s.scores[seat], territory(s.board!, seat));
      }
    }
});
test('Rows and columns each count once. Free rescue opens the map when surrounded', () => {
  const b = start('grid').board!;
  b.owners[1] = b.owners[5] = 1;
  assert.equal(moves(b, 0).normal.length, 21);
  b.owners[1] = b.owners[2] = b.owners[3] = b.owners[5] = b.owners[10] = 0;
  assert.deepEqual(lines(b, 0), [0, 5]);
});
