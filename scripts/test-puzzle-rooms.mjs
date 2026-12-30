// Browser matches with server-side checks against local, disposable rooms.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { fixture, db } from './qa-room-fixture.mjs';

const { open, api, id, seat, visit, button, tap, snap, close, pages, result } = await fixture(5);
const active = (s) => seat(s.room.turn_player_id);
const move = (i, route, body, fromRound = 0, status = 200) => api(i, '/' + route, { ...body, fromRound }, status);
async function secret(s) {
  const { data, error } = await db.from('room_secrets').select('secret').eq('room_id', s.room.id).single();
  assert.ifError(error);
  return data.secret;
}

async function memory() {
  const s = await open('memory-match', 2, { totalRounds: 4 });
  const actor = active(s),
    other = 1 - actor;
  const { cards } = await secret(s);
  assert.equal(cards.length, 8);
  assert.ok(s.room.round_state.cards.every((c) => Object.keys(c).join() === 'matched' && !c.matched));
  const pairs = Object.values(
    Object.groupBy(
      cards.map((_, i) => i),
      (i) => cards[i].name,
    ),
  );
  assert.equal(pairs.length, 4);
  await visit(actor, other);
  const pick = (i, n) => tap(i, 'Face-down card ' + (n + 1), 'memory');
  await move(other, 'memory', { index: 0 }, 0, 403);
  await pick(actor, pairs[0][0]);
  await move(actor, 'memory', { index: pairs[0][0] }, 0, 409);
  await move(actor, 'memory', { index: pairs[1][0], fromFlip: 0 }, 0, 409);
  await pick(actor, pairs[1][0]);
  assert.equal(active(await api(other)), other);
  await wait(3000);
  const hidden = await api(other);
  assert.equal(hidden.room.round_state.lastPair, null);
  assert.ok(hidden.room.round_state.cards.every((c) => !c.name));
  await pages[other].reload();
  for (const [j, [a, b]] of pairs.entries()) {
    await pick(other, a);
    if (j === 1) await snap('memory-playing', other);
    await pick(other, b);
    const now = await api(actor);
    assert.equal(now.players[other].score, j + 1);
    assert.equal(active(now), other);
  }
  await result([0, 1], actor ? [4, 0] : [0, 4]);
}

async function rollback(s) {
  const { data: r, error } = await db.from('rooms').select('*').eq('id', s.room.id).single();
  assert.ifError(error);
  const old = await secret(s);
  const args = {
    target_room_id: r.id,
    expected_round: r.current_round,
    expected_turn: r.turn_player_id,
    expected_state: r.round_state,
    next_state: { ...r.round_state, puzzleScores: { [id(0)]: 7, [id(1)]: 'invalid' } },
    next_turn: id(1),
    next_round: 1,
    next_secret: { code: [5, 3, 2, 9] },
  };
  const rejected = await db.rpc('commit_puzzle_move', args);
  assert.equal(rejected.error?.code, '22P02', rejected.error?.message || 'invalid scores should roll back');
  assert.deepEqual(await secret(s), old);
  assert.deepEqual(
    (await api(0)).players.map((p) => p.score),
    [0, 0, 0],
  );
  assert.deepEqual((await api(1)).room.round_state, s.room.round_state);
  const stale = await db.rpc('commit_puzzle_move', { ...args, expected_state: {}, next_state: {} });
  assert.ifError(stale.error);
  assert.equal(stale.data, false);
  console.log('PASS rolled back a failed secret and score write, rejected stale board');
}

async function crack() {
  const s = await open('code-crackers', 3, { totalRounds: 2 });
  await rollback(s);
  const a = active(s),
    b = (a + 1) % 3,
    c = (b + 1) % 3;
  const set = await db
    .from('room_secrets')
    .update({ secret: { code: [0, 3, 1, 4] } })
    .eq('room_id', s.room.id);
  assert.ifError(set.error);
  const enter = async (i, value) => {
    for (const digit of value) await button(i, 'Add digit ' + digit).tap();
    await tap(i, 'Submit guess', 'crack');
  };
  assert.equal(s.room.round_state.code, undefined);
  await visit(a, b, c);
  await move(a, 'crack', { guess: '1111' }, 0, 400);
  await enter(a, '0341');
  const latest = (await api(b)).room.round_state.guesses[0];
  assert.deepEqual([latest.exact, latest.misplaced], [2, 2]);
  await move(b, 'crack', { guess: '0341' }, 0, 400);
  await enter(b, '1782');
  await button(c, 'Add digit 0').waitFor();
  await snap('code-keypad', c);
  await enter(c, '0314');
  const next = await api(b);
  assert.equal(active(next), b);
  assert.equal(next.players[c].score, 10);
  assert.equal(next.room.round_state.lastResult.code, '0314');
  await move(b, 'crack', { guess: '0284' }, 0, 409);
  await enter(b, (await secret(next)).code.join(''));
  const end = await result(
    [a, b, c],
    [0, 1, 2].map((i) => (i === a ? 0 : 10)),
  );
  assert.equal(end.room.winner_ids.length, 2);

  const hard = await open('code-crackers', 2, { difficulty: 'hard' });
  assert.equal(hard.room.round_state.length, 6);
  const code = (await secret(hard)).code.join('');
  let count = 0;
  const guesses = [];
  while (guesses.length < hard.room.round_state.maxTurns) {
    const value = String(102345 + count++);
    if (value !== code && new Set(value).size === 6) guesses.push(value);
  }
  for (const [i, guess] of guesses.entries()) await move((active(hard) + i) % 2, 'crack', { guess });
  const noWinner = await result([0, 1], [0, 0]);
  assert.equal(noWinner.room.winner_ids.length, 0);
  assert.equal(noWinner.room.round_state.lastResult.code, code);
}

async function rules() {
  const s = await open('rule-discoverer', 2);
  const a = active(s),
    b = 1 - a;
  const initial = s.room.round_state;
  const rule = (await secret(s)).ruleId;
  const right = initial.choices.find((c) => c.id === rule),
    wrong = initial.choices.find((c) => c.id !== rule);
  assert.ok(right && wrong && !initial.ruleId && !initial.usedRuleIds);
  await visit(a, b);
  await move(a, 'rule', { test: initial.evidence[0].value }, 0, 409);
  await tap(a, button(a, wrong.name), 'rule');
  await move(b, 'rule', { guessId: wrong.id }, 0, 409);
  const test = initial.kind === 'number' ? '88294' : 'marigold';
  await move(b, 'rule', { test });
  await move(a, 'rule', { test: initial.kind === 'number' ? '088294' : 'Marigold' }, 0, 409);
  await pages[a].reload();
  await button(a, right.name).waitFor();
  await snap('rule-ruled-out', a);
  await tap(a, right.name, 'rule');
  const next = await api(b);
  assert.equal(active(next), b);
  const rule2 = (await secret(next)).ruleId;
  assert.notEqual(rule, rule2);
  const choices = next.room.round_state.choices;
  await move(b, 'rule', { guessId: choices.find((c) => c.id !== rule2).id }, 1);
  await move(a, 'rule', { guessId: choices.filter((c) => c.id !== rule2)[1].id }, 1);
  assert.equal((await api(0)).players[a].score, 4);
  await tap(b, choices.find((c) => c.id === rule2).name, 'rule');
  await result([0, 1], a ? [5, 4] : [4, 5]);
}

async function chain() {
  const s = await open('word-chain', 5);
  assert.equal(s.room.total_rounds, 5);
  await visit(0, 1, 2);
  await move(0, 'chain', { word: '23' }, 0, 400);
  await pages[0].getByLabel('Your connected word').fill('marigold');
  await tap(0, /Submit word/, 'chain');
  await tap(1, /Challenge .*marigold/, 'chain');
  await move(0, 'chain', { vote: 'weak' }, 1, 403);
  await move(1, 'chain', { vote: 'strong' }, 1, 403);
  await button(2, /Weak connection/).waitFor();
  await snap('word-chain-vote', 2);
  await tap(2, /Weak connection/, 'chain');
  await move(2, 'chain', { vote: 'strong' }, 1, 409);
  await api(3, '/leave', {});
  assert.deepEqual((await api(0)).room.round_state.challenge.votes, { [id(2)]: true });
  await api(4, '/leave', {});
  const tally = await api(1);
  assert.equal(tally.room.round_state.challenge, null);
  assert.equal(tally.room.round_state.lastChallenge.succeeded, true);
  assert.deepEqual(
    tally.players.map((p) => p.score),
    [0, 1, 0],
  );
  await move(1, 'chain', { word: 'marigold' }, 1, 400);
  await move(1, 'chain', { challenge: true }, 1, 409);
  for (const [j, word] of ['tulip', 'petal', 'flower', 'bouquet'].entries())
    await move((j + 1) % 3, 'chain', { word }, j + 1);
  const final = await api(2);
  assert.equal(final.room.round_state.finalReview, true);
  await move(1, 'chain', { accept: true }, 4, 403);
  await tap(2, /Accept & see results/, 'chain');
  await result([0, 1, 2], [1, 3, 1]);

  await open('word-chain', 4);
  for (const [j, word] of ['marigold', 'plant', 'forest', 'riverbank'].entries()) await move(j, 'chain', { word }, j);
  await move(0, 'chain', { challenge: true }, 3);
  await move(2, 'chain', { vote: 'weak' }, 3);
  await api(1, '/leave', {});
  const verdict = await result([0, 2, 3], [2, 1, 0]);
  assert.equal(verdict.room.round_state.lastChallenge.succeeded, true);
  console.log('PASS Word Chain neutral departures preserve ballots and can settle the last word');
}

const tests = { 'memory-match': memory, 'code-crackers': crack, 'rule-discoverer': rules, 'word-chain': chain };
try {
  for (const [name, run] of Object.entries(tests)) {
    if (process.argv.length > 2 && !process.argv.includes(name)) continue;
    console.log('PLAY', name);
    await run();
  }
} catch (e) {
  for (let i = 0; i < 3; i++) console.log((await pages[i].locator('body').innerText()).slice(0, 310));
  throw e;
} finally {
  await close();
}
