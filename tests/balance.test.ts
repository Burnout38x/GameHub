import assert from 'node:assert/strict';
import test from 'node:test';
import { dilemmaEngine } from '@/lib/dilemma/engine';
import { TOPIC_IDS } from '@/lib/dilemma/types';
import { whotEngine } from '@/lib/whot/engine';
import { advanceSiege, createOnlineSiege, forfeitSiege, playerOrder } from '@/lib/fortress/online';
import { chainLink, deckKind, nextPuzzleOpener, uniqueCards } from '@/lib/server/multiplayer-rules';
import { sanitizeSnapshot } from '@/lib/server/room-snapshot';
import { RULES, ruleAccepts } from '@/lib/local-games/rule-bank';
import { makeProblem } from '@/lib/local-games/math-gen';
import { REVERSE_CLUES } from '@/lib/local-games/reverse-definition-bank';
import { seeded } from '@/lib/live/types';
import { codeTurnLimit, priorRuleExample } from '@/lib/round-rules';
import { ruleRoundCount } from '@/lib/game-utils';
import { buildRuleRound } from '@/lib/server/rule-round';
import { bowlEngine } from '@/lib/bowl/engine';
import { questionById } from '@/lib/bowl/bank';

const players = Array.from({ length: 10 }, (_, i) => ({ id: String(i), name: 'Player ' + i }));
const options = { difficulty: 'mixed', mode: 'classic', players: players.slice(0, 2), rounds: 30, seconds: null, seed: 0, now: 0 } as const;

test('Brain Bowl distributes sections and correct answer positions across long mixed games', () => {
  const positions = [0, 0, 0, 0];
  for (let seed = 0; seed < 1000; seed++) {
    const match = bowlEngine.create({ ...options, seed, setup: { section: 'mixed' } });
    assert.ok(!('error' in match));
    assert.equal(new Set(match.questions.map(q => q.id)).size, 30);
    const sections = new Map<string, number>();
    for (const slot of match.questions) {
      positions[slot.order.indexOf(0)]++;
      const key = questionById(slot.id)!.section;
      sections.set(key, (sections.get(key) ?? 0) + 1);
    }
    assert.equal(sections.size, 8);
    assert.ok([...sections.values()].every(n => n === 3 || n === 4));
  }
  assert.ok(positions.every(n => Math.abs(n - 7500) < 300));
});

test('What Would You Do deals full hot seat cycles even when a topic has fewer situations', () => {
  for (const topic of ['mixed', ...TOPIC_IDS] as const) {
    for (let size = 2; size <= 10; size++) {
      for (const rounds of [6, 10, 20, 30]) {
        const match = dilemmaEngine.create({ ...options, players: players.slice(0, size), setup: { topic }, mode: 'spotlight', rounds });
        assert.ok(!('error' in match));
        assert.equal(new Set(match.cards).size, match.cards.length);
        assert.ok(match.cards.length >= size);
        assert.equal(match.cards.length % size, 0);
      }
    }
  }
});

test('Whot gives every seat opening hands and rotates the next deal clockwise', () => {
  for (const size of [2, 3, 4]) {
    const starts = Array<number>(size).fill(0);
    for (let seed = 0; seed < 2000; seed++) {
      const match = whotEngine.create({ ...options, setup: {}, rounds: 3, seed, players: players.slice(0, size) });
      assert.ok(!('error' in match));
      starts[match.deal.turn]++;
      const next = whotEngine.advance({ ...match, phase: 'between' }, match.deadline);
      assert.ok('state' in next);
      assert.equal(next.state.deal.turn, (match.deal.turn + 1) % size);
    }
    assert.ok(starts.every(n => Math.abs(n / 2000 - 1 / size) < 0.04), String(starts));
  }
});

test('Fortress Feud does not pay the departing side for an intact fortress', () => {
  const ids = ['a', 'b'];
  const siege = createOnlineSiege('duel', 3, ids, 12, 0);
  const ready = advanceSiege(siege, siege.deadline);
  assert.ok('siege' in ready);
  let current = ready.siege;
  for (const id of ids) {
    const shot = playerOrder(current, id, { type: 'fire', angle: 70, power: 0.3, ammo: 'stone' }, current.deadline - 1);
    assert.ok('siege' in shot);
    current = shot.siege;
  }
  for (const [leaver, other] of [['a', 'b'], ['b', 'a']]) {
    const result = forfeitSiege(current, leaver);
    assert.ok(result);
    assert.deepEqual(result.winners, [other]);
    assert.equal(result.scores[leaver], 0);
    assert.ok(result.scores[other] >= 50);
  }
});

test('quiz decks filter repeated clues and unplayable answers without collapsing distinct emoji clues', () => {
  const question = 'Which organ pumps blood?';
  const base = { question, options: ['Heart', 'Brain', 'Liver'], answer: 'Heart' };
  const rows = [
    base, { ...base, question: ' which  organ pumps BLOOD? ' },
    { ...base, options: ['Heart', 'heart '] }, { ...base, answer: 'Missing' },
    { ...base, options: ['Heart'] }, { ...base, options: ['Heart', 'a'.repeat(201)] },
    { ...base, question: 'Film?', emoji: '🐟' }, { ...base, question: 'Film?', emoji: '🌊' },
  ].map((content, id) => ({ id, content }));
  assert.deepEqual(uniqueCards('quiz', rows).map(row => row.id), [0, 6, 7]);
  assert.equal(uniqueCards('quiz', Array(10).fill(rows[0])).length, 1);
});

test('quiz snapshots remove the answer-first pattern used by the editor', () => {
  const options = ['Heart', 'Brain', 'Liver'];
  const input = {
    room: { round_phase: 'answering', round_state: {} }, game: { type: 'quiz' }, players: [], answers: [],
    prompt: { content: { options, question: 'Which organ pumps blood?', answer: 'Heart' } },
  } as unknown as Parameters<typeof sanitizeSnapshot>[0];
  const visible = sanitizeSnapshot(input, 'p').prompt!.content;
  assert.deepEqual(visible.options, ['Brain', 'Heart', 'Liver']);
  assert.equal(visible.answer, undefined);
  assert.equal(options[0], 'Heart');
});

test('Never Have I Ever counts each statement only once even when categories or formatting differ', () => {
  const copies = ['I stayed up all night', 'I stayed  up ALL night ', ' ', 'I missed a train']
    .map((text, i) => ({ content: { text, category: String(i) } }));
  assert.deepEqual(uniqueCards('prompt', copies), [copies[0], copies[3]]);
});

test('Would You Rather requires a real choice and retains different pairs with the same introduction', () => {
  const rows = [['Tea', 'Water'], ['water', 'Tea '], ['A', 'A'], ['One'], ['Tea', 'Coffee']]
    .map(choices => ({ content: { text: 'Would you rather', choices } }));
  assert.deepEqual(uniqueCards('choice', rows), [rows[0], rows[4]]);
});

test('ambiguous legacy Reverse Definition and Would You Rather clues stay out of fresh decks', () => {
  const old = [
    ['Button', 'A tiny metal promise that two pieces of fabric will stay together.'],
    ['Curtain', 'A door that only allows light through.'],
    ['Algorithm', 'A mathematical shortcut that repeats itself until a problem is solved.'],
  ];
  for (const [answer, question] of old) {
    const replacement = REVERSE_CLUES.find(card => card.answer === answer)!;
    const prior = { content: { question, answer, options: replacement.options } };
    const revised = { content: { ...prior.content, question: replacement.clue } };
    assert.deepEqual(uniqueCards('quiz', [prior, revised]), [revised]);
  }
  const oldChoice = {
    text: 'Would you rather always say exactly what you think or never be able to lie for kindness?',
    choices: ['Say everything', 'Never lie'],
  };
  const choice = { content: { text: 'Would you rather make a film or a play?', choices: ['Film', 'Play'] } };
  assert.deepEqual(uniqueCards('choice', [{ content: oldChoice }, choice]), [choice]);
});

test('Truth or Dare reserve cards cannot repeat the same task behind a category prefix', () => {
  const cards = ['Dare: Make a face', 'Make a face', '  Truth:  ', 'Truth: Tell a story'].map(text => ({ content: { text } }));
  assert.deepEqual(uniqueCards('dare', cards), [cards[0], cards[3]]);
});

test('each starting seat opens once per cycle regardless of who solves the shared puzzle', () => {
  for (let size = 2; size <= 10; size++) {
    const roster = players.slice(0, size).map(player => ({ profile_id: player.id }));
    for (const { profile_id: solver } of roster) {
      let opener = solver;
      const seen = new Set<string>();
      for (let i = 0; i < size; i++) {
        seen.add(opener);
        opener = nextPuzzleOpener(roster, opener, solver);
      }
      assert.equal(seen.size, size);
      assert.equal(opener, solver);
    }
    assert.equal(nextPuzzleOpener(roster, 'departed', '0'), '1');
  }
});

test('Mental Math offers no negative distractors for nonnegative arithmetic', t => {
  t.mock.method(Math, 'random', seeded(83));
  for (const level of ['easy', 'medium', 'hard']) {
    for (let n = 0; n < 2000; n++) {
      const problem = makeProblem(level);
      assert.ok(problem.options.every(value => value >= 0));
    }
  }
});

test('legacy Mental Math decks skip negative distractors without dropping valid negative answers or other quizzes', () => {
  const bad = { content: { question: '7 − 4 = ?', answer: '3', options: ['-1', '2', '3', '4'] } };
  const fixed = { content: { ...bad.content, options: ['1', '2', '3', '4'] } };
  const signed = { content: { question: '4 − 7 = ?', answer: '-3', options: ['-3', '2', '3', '4'] } };
  const kind = deckKind({ type: 'quiz', slug: 'mental-math-duel', config: {} });
  assert.deepEqual(uniqueCards(kind, [bad, fixed, signed]), [fixed, signed]);
  assert.deepEqual(uniqueCards('quiz', [bad]), [bad]);
});

test('Know Your Partner requires unique questions with at least two selectable answers', () => {
  const cards = [
    { question: 'Tea?', options: ['Tea', 'Coffee'] }, { question: 'tea?', options: ['Y', 'N'] },
    { question: 'One?', options: ['Only'] }, { question: 'Space?', options: ['A ', 'B'] },
    { question: 'Pick?', options: ['A', 'B'] },
  ].map(content => ({ content }));
  assert.deepEqual(uniqueCards('partner', cards), [cards[0], cards[4]]);
});

test('Who Remembers uses free-text questions once without requiring multiple-choice answers', () => {
  const rows = ['First trip?', '  First TRIP?', 'Favourite song?'].map(question => ({ content: { question } }));
  const kind = deckKind({ type: 'predict', config: { freeText: true } });
  assert.deepEqual(uniqueCards(kind, rows), [rows[0], rows[2]]);
  assert.equal(uniqueCards('partner', rows).length, 0);
});

test('Code Crackers gives every seat the same maximum attempts even on larger tables', () => {
  assert.equal(codeTurnLimit(18, 4), 20);
  assert.equal(codeTurnLimit(18, 6), 18);
  assert.equal(codeTurnLimit(2, 7), 7);
  for (let seats = 1; seats <= 10; seats++) {
    const turns = codeTurnLimit(undefined, seats);
    assert.equal(turns % seats, 0);
    assert.ok(turns >= 18 && turns < 18 + seats);
  }
});

test('Rule Discoverer deals fresh rules in complete cycles even when the first player solves instantly', t => {
  t.mock.method(Math, 'random', seeded(91));
  for (let seats = 2; seats <= 10; seats++) {
    for (let request = 1; request <= 5; request++) {
      const rounds = ruleRoundCount(request, seats);
      const points = Array<number>(seats).fill(0);
      let seen: string[] = [];
      for (let round = 0; round < rounds; round++) {
        const next = buildRuleRound(seen);
        assert.ok(!seen.includes(next.ruleId));
        seen = next.usedRuleIds;
        points[round % seats] += 5;
      }
      assert.ok(rounds >= request && rounds < request + seats);
      assert.equal(new Set(points).size, 1);
    }
  }
});

test('Word Chain rejects the same voted-out connection while permitting a genuinely different link', () => {
  assert.equal(chainLink('stone', 'ocean'), chainLink('STONE', ' Ocean '));
  assert.notEqual(chainLink('stone', 'ocean'), chainLink('water', 'ocean'));
});

test('Rule Discoverer recognizes earlier numbers and words before consuming a turn', () => {
  const evidence = [{ value: '11', accepted: true }, { value: '-7', accepted: false }];
  assert.equal(priorRuleExample('number', evidence, ' 0011 '), evidence[0]);
  assert.equal(priorRuleExample('number', evidence, '-007'), evidence[1]);
  assert.equal(priorRuleExample('number', evidence, '111'), undefined);
  const words = [{ value: 'Abuja', accepted: false }];
  assert.equal(priorRuleExample('word', words, '  ABUJA '), words[0]);
  assert.equal(priorRuleExample('word', words, 'Abujan'), undefined);
  for (const rule of RULES.filter(rule => rule.kind === 'number')) {
    assert.equal(ruleAccepts(rule, '0011'), ruleAccepts(rule, '11'), rule.name);
  }
});

test('a vague clue that fit both the book and the notebook is retired', () => {
  assert.equal(uniqueCards('quiz', [{ content: {
    question: 'I have pages, words, and a cover. People read me.', answer: 'Book',
    options: ['Book', 'Notebook', 'Television', 'Poster'],
  } }]).length, 0);
});
