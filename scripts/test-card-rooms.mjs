// Exercise every card game except those covered by test-peer-judging.mjs.
// Local-only fixture with distinct host, guest and spectator. The service client
// supplies an independent answer key and never sends that data to the UI.
import assert from 'node:assert/strict';
import { fixture, db } from './qa-room-fixture.mjs';
const { open, api, id, visit, button, tap, snap, close, pages, result } = await fixture(3, 3);
const quizzes = [
  'doctor-dash',
  'riddle-rush',
  'emoji-movie',
  'movie-trivia',
  'mystery-card',
  'reverse-definition',
  'mental-math-duel',
];
const advance = (fromRound, i = 0) => api(i, '/advance', { fromRound });
const answer = (i, value, fromRound = 0, status = 200) => api(i, '/answer', { fromRound, answer: value }, status);
const finish = async (i = 0) => tap(i, /Finish game/, 'advance');
const wrong = (p) => p.options.find((o) => o !== p.answer);

async function quiz(slug) {
  const { room, prompt } = await open(slug, 2, { difficulty: 'mixed' });
  assert.ok(prompt && !prompt.content.answer && !prompt.content.fact);
  const { data, error } = await db.from('prompts').select('content').eq('id', prompt.id).single();
  assert.ifError(error);
  const key = data.content;
  assert.ok(key.options.includes(key.answer));
  assert.equal(room.total_rounds, 1);
  await visit(0, 1);
  await button(0, key.answer).waitFor();
  await snap(slug);
  if (await button(0, /Show hint/).count()) {
    await button(0, /Show hint/).tap();
    assert.equal((await api(1)).prompt.content.answer, undefined);
  }
  await answer(0, 'invalid guess', 0, 400);
  await tap(0, key.answer, 'answer');
  await answer(0, wrong(key), 0, 409);
  const waiting = await api(1);
  assert.deepEqual(waiting.answers[0].answer, {});
  assert.equal(waiting.answers[0].is_correct, null);
  assert.equal(waiting.players[0].score, 0);
  assert.equal(waiting.prompt.content.answer, undefined);
  await api(0, '/advance', { fromRound: 0, retryReveal: true }, 409);
  await tap(1, wrong(key), 'answer');
  const reveal = await api(0);
  assert.equal(reveal.prompt.content.answer, key.answer);
  assert.equal(reveal.room.round_phase, 'revealed');
  await button(0, /Finish game/).waitFor();
  await snap(slug + '-answer');
  await finish();
  const end = await result([0, 1], [1, 0]);
  assert.deepEqual(end.room.winner_ids, [id(0)]);
  await api(2, '', undefined, 403);

  // A different person is the only player allowed to answer each spotlight question.
  const spot = await open(slug, 2, { mode: 'spotlight', difficulty: 'mixed', totalRounds: 1 });
  assert.equal(spot.room.total_rounds, 2);
  for (let round = 0; round < 2; round++) {
    const current = await api(round);
    assert.equal(current.room.turn_player_id, id(round));
    const { data } = await db.from('prompts').select('content').eq('id', current.prompt.id).single();
    await answer(1 - round, data.content.answer, round, 403);
    await answer(round, data.content.answer, round);
    await advance(round);
    if (round === 0) await api(1, '/advance', { fromRound: round }, 409);
  }
  const tie = await result([0, 1], [1, 1]);
  assert.equal(tie.room.winner_ids.length, 2);
}

async function either() {
  const slug = 'would-you-rather';
  const { prompt } = await open(slug, 3, { totalRounds: 2, difficulty: 'mixed' });
  await visit(0, 1);
  await pages[0].locator('.party-choices button').first().waitFor();
  await snap(slug);
  await tap(0, pages[0].locator('.party-choices button').first(), 'answer');
  await answer(1, prompt.content.choices[0]);
  assert.deepEqual(
    (await api(2)).answers.map((a) => a.answer),
    [{}, {}],
  );
  await answer(2, prompt.content.choices[0]);
  assert.equal((await api(0)).room.round_state.consensus, true);
  await tap(0, /Next/, 'advance');
  const [a, b] = (await api(1)).prompt.content.choices;
  await answer(0, a, 1);
  await answer(1, b, 1);
  await api(2, '/leave', {});
  assert.equal((await api(0)).room.round_state.consensus, false);
  await pages[0].getByText(/Split decision/).waitFor();
  await snap(slug + '-split');
  await finish();
  const end = await result([0, 1], [1, 1]);
  assert.equal(end.room.winner_ids.length, 0);
}
async function never() {
  const slug = 'never-have-i-ever';
  await open(slug, 2, { difficulty: 'mixed' });
  await visit(0, 1);
  await tap(0, 'I Have', 'answer');
  assert.deepEqual((await api(1)).answers[0].answer, {});
  await tap(1, 'Never', 'answer');
  await button(0, /Finish game/).waitFor();
  await snap(slug);
  await finish();
  await result([0, 1], [1, 0]);
  await open(slug, 2, { difficulty: 'mixed', mode: 'spotlight' });
  await answer(1, 'I Have', 0, 403);
  await answer(0, 'Never');
  await advance(0);
  await answer(1, 'I Have', 1);
  await advance(1);
  await result([0, 1], [0, 1]);
}
async function partner() {
  const slug = 'know-your-partner';
  const { prompt } = await open(slug, 2, { difficulty: 'mixed' });
  const [pick] = prompt.content.options;
  await visit(0, 1);
  await api(1, '/predict', { fromRound: 0, answer: pick }, 403);
  await tap(0, pick, 'predict');
  const wait = await api(1);
  assert.equal(wait.room.round_state.result, undefined);
  assert.deepEqual(wait.answers, []);
  await api(0, '/predict', { fromRound: 0, answer: pick }, 403);
  await button(1, pick).waitFor();
  await snap(slug, 1);
  await tap(1, pick, 'predict');
  await tap(0, /Next question/, 'advance');
  const next = await api(1);
  assert.equal(next.room.turn_player_id, id(1));
  const [mine, other] = next.prompt.content.options;
  await tap(1, mine, 'predict');
  await tap(0, other, 'predict');
  await finish();
  await result([0, 1], [0, 1]);
}
async function memories() {
  const slug = 'who-remembers';
  await open(slug, 2, { difficulty: 'mixed' });
  await visit(0, 1);
  const submit = async (i, text) => {
    await pages[i].getByLabel('Your private answer').fill(text);
    await tap(i, /Save private answer/, 'predict');
  };
  await submit(0, 'City Library');
  const wait = await api(1);
  assert.ok(!JSON.stringify(wait).includes('City Library'));
  await api(0, '/predict', { fromRound: 0, answer: 'different reply' }, 409);
  await submit(1, 'The library');
  await api(1, '/predict', { fromRound: 0, decision: 'same' }, 403);
  await button(0, /Same memory/).waitFor();
  await snap(slug);
  await tap(0, /Same memory/, 'predict');
  await tap(0, /Next question/, 'advance');
  await submit(1, 'The Harbour');
  await submit(0, 'the   harbour');
  await finish();
  const end = await result([0, 1], [2, 2]);
  assert.equal(end.room.winner_ids.length, 0);
}
async function expire() {
  const { prompt } = await open('riddle-rush', 2, { difficulty: 'mixed', answerSeconds: 12 });
  const { data } = await db.from('prompts').select('content').eq('id', prompt.id).single();
  await answer(0, data.content.answer);
  await api(0, '/advance', { fromRound: 0, revealOnly: true }, 409);
  await visit(0, 1);
  await button(0, /Finish game/).waitFor({ timeout: 32000 });
  await answer(1, data.content.answer, 0, 409);
  await finish();
  await result([0, 1], [1, 0]);
  console.log('PASS timed reveal with one missing answer');
}
const jobs = {
  ...Object.fromEntries(quizzes.map((slug) => [slug, () => quiz(slug)])),
  'would-you-rather': either,
  'never-have-i-ever': never,
  'know-your-partner': partner,
  'who-remembers': memories,
  expire,
};
const failures = [];
try {
  for (const [slug, job] of Object.entries(jobs)) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(slug)) continue;
    console.log('PLAY', slug);
    try {
      await job();
    } catch (e) {
      failures.push(slug);
      console.error(
        'FAIL',
        slug,
        e.message.slice(0, 300),
        e.stack?.split('\n').find((line) => line.includes('file:')),
      );
      for (let i = 0; i < 2; i++) await snap(slug + '-issue-' + i, i).catch(() => {});
    }
  }
  assert.deepEqual(failures, []);
} finally {
  await close();
}
