import assert from 'node:assert/strict';
import test from 'node:test';
import { pairEngine } from '../src/lib/pairs/engine';
import { captain, territory, moves, islands, type PairView } from '../src/lib/pairs/types';
import { computerMove, takeIsland } from '../src/lib/pairs/computer';
import { roomCapacity } from '../src/lib/game-utils';
import { seeded } from '../src/lib/live/types';
import { engineFor } from '../src/lib/live/registry';

const people = Array.from({ length: 11 }, (_, i) => ({ id: 'p' + i, name: 'Player ' + i }));
function create(kind: 'grid' | 'word' | 'heart', size: number, length = 6, seed = 31) {
  return pairEngine(kind).create({
    players: people.slice(0, size),
    seed,
    rounds: length,
    setup: { seen: [] },
    seconds: null,
    now: 0,
    mode: 'classic',
    difficulty: 'mixed',
  });
}
function start(...args: Parameters<typeof create>) {
  const s = create(...args);
  assert.ok(!('error' in s));
  return s;
}
type State = ReturnType<typeof start>;
function act(s: State, seat: number, type: string, extra: Record<string, unknown> = {}) {
  const game = pairEngine(s.variant);
  const id = people[seat].id;
  const mine = s.entries[seat];
  const sequence = mine.attempts.length + Number(mine.letter) + Number(mine.clue);
  const res =
    type === 'leave'
      ? game.remove(s, id, 0)
      : game.act(s, id, { type, sequence, round: s.round, version: s.version, ...extra }, 0);
  assert.ok('state' in res && res.changed);
  assert.deepEqual(game.parse(JSON.parse(JSON.stringify(res.state))), res.state);
  return res.state;
}

test('Room capacity, game engines, and older two-player games agree', () => {
  for (const [slug, kind, cap] of [
    ['bank-shot-bay', 'bank', 10],
    ['word-vault', 'word', 10],
    ['tidebound', 'grid', 4],
    ['between-us', 'heart', 2],
  ] as const) {
    assert.equal(roomCapacity('duet', slug), cap);
    assert.equal(roomCapacity('duet', slug, null), 2);
    assert.equal(roomCapacity('duet', slug, 20), cap);
    assert.equal(engineFor('duet', slug)!.maxPlayers, cap);
    for (let limit = 2; limit <= cap; limit++) assert.equal(roomCapacity('duet', slug, limit), limit);
    if (kind !== 'bank') assert.ok('error' in create(kind, cap + 1));
  }
  assert.equal(roomCapacity('guess', 'animal-guess', null), 10);
  assert.equal(roomCapacity('guess', 'number-guess', 3), 3);
});

test('Every Tidebound map has equal openings and never runs out of legal moves', () => {
  const random = seeded(42);
  for (const count of [3, 4])
    for (const rounds of [6, 10, 14])
      for (let seed = 0; seed < 40; seed++) {
        let s = start('grid', count, rounds, seed);
        const board = s.board!;
        for (const kind of ['normal', 'jump'] as const) {
          const access = (seat: number) =>
            moves(board, seat)
              [kind].map((i) => board.values[i])
              .sort();
          for (let seat = 1; seat < count; seat++) assert.deepEqual(access(seat), access(0));
        }
        assert.equal(pairEngine('grid').rounds(s), rounds);
        for (let turn = 0; turn < (count * rounds) / 2; turn++) {
          assert.ok(!s.ended);
          const seat = captain(turn, count);
          const { normal, jump } = moves(s.board!, seat);
          const choices = normal.concat(jump);
          assert.ok(normal.length);
          const cell = choices[Math.floor(random() * choices.length)];
          assert.equal(s.board!.owners[cell], -1);
          s = act(s, seat, 'claim', { cell });
        }
        assert.ok(s.ended);
        for (let i = 0; i < count; i++) {
          assert.equal(s.board!.owners.filter((x) => x === i).length, rounds / 2 + 1);
          assert.equal(s.scores[i], territory(s.board!, i));
        }
      }
});

test('Departures skip double turns and cannot remove another fleet’s moves or win the game', () => {
  let s = start('grid', 4, 14);
  const game = pairEngine('grid');
  while (!s.ended) {
    const seat = captain(s.round, 4);
    if (seat === 3 || seat === 1) {
      s = act(s, seat, 'leave');
      assert.ok(
        'error' in game.act(s, people[seat].id, { type: 'claim', cell: 1, round: s.round, version: s.version }, 0),
      );
    } else s = act(s, seat, 'claim', { cell: moves(s.board!, seat).normal[0] });
  }
  for (const i of [0, 2]) assert.equal(s.board!.owners.filter((x) => x === i).length, 8);
  assert.deepEqual(Object.keys(game.settle(s)!.scores), ['p0', 'p2']);
});

test('Both computer levels play legal full solo games without mutating the previous board', () => {
  for (const hard of [false, true])
    for (const length of [6, 10, 14]) {
      const random = seeded(length);
      let board = islands(random, 2);
      for (let turn = 0; turn < length; turn++) {
        const before = structuredClone(board);
        const cell =
          captain(turn) === 1 ? computerMove(board, turn, length, hard, random) : moves(board, 0).normal[0];
        const next = takeIsland(board, turn, cell);
        assert.deepEqual(board, before);
        assert.equal(next.owners[cell], captain(turn));
        board = next;
      }
    }
});

test('Word Vault keeps attempts private across ten seats, handles departures before and after reveal, and awards once', () => {
  const game = pairEngine('word');
  let s = start('word', 10);
  const view = (seat: number) => game.view(s, people[seat].id, 0) as PairView;
  s = act(s, 9, 'clue');
  s = act(s, 9, 'solve', { text: s.cards[0] });
  for (let seat = 1; seat < 9; seat++) s = act(s, seat, 'pass');
  assert.equal(view(0).word!.clue, null);
  assert.equal(view(0).word!.result, null);
  assert.equal(view(0).scores[9], 0);
  assert.ok(!JSON.stringify(view(0)).includes('"' + s.cards[0] + '"'));
  s = act(s, 0, 'leave');
  assert.equal(s.scores[9], 5);
  assert.equal(view(9).word!.result!.points[9], 5);
  for (let seat = 2; seat <= 9; seat++) s = act(s, seat, 'next');
  s = act(s, 1, 'leave');
  assert.equal(s.round, 1);
  assert.equal(s.scores[9], 5);
  assert.ok('error' in game.act(s, 'p1', { type: 'solve', text: s.cards[1], round: 1, sequence: 0 }, 0));
  for (let seat = 2; seat <= 9; seat++) s = act(s, seat, 'pass');
  for (let seat = 2; seat <= 9; seat++) s = act(s, seat, 'next');
  for (let seat = 3; seat <= 9; seat++) s = act(s, seat, 'solve', { text: s.cards[2] });
  s = act(s, 2, 'leave');
  assert.ok(s.ended);
  assert.deepEqual(game.settle(s)!.winners, ['p9']);
  assert.equal(game.settle(s)!.scores.p9, 11);
  assert.equal(Object.keys(game.settle(s)!.scores).length, 7);
});
