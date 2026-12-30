// Two independent phone sessions plus two additional voters. Pass --real-clock to wait the full 120 seconds.
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { fixture } from './qa-room-fixture.mjs';

const { api, open, visit, snap, button, tap, close, id, pages, result } = await fixture(4, 6);
const decide = (who, actor, answer, round = 0, status = 200) =>
  api(who, '/answer', { answer, actorId: id(actor), fromRound: round }, status);
const truth = 'truth-or-dare',
  timer = 'two-minute-challenge';
async function noSelfScore(performer, round = 0) {
  assert.equal(await button(performer, /Approve|Deny|Completed|Failed|Mark complete/i).count(), 0);
  for (const answer of ['Approve', 'Deny', 'Completed', 'Failed'])
    await decide(performer, performer, answer, round, 403);
  await api(performer, '/advance', { fromRound: round, retryReveal: true }, 409);
  await api(performer, '/advance', { fromRound: round }, 409);
}
async function cards() {
  await open(truth, 1, {}, false);
  await api(0, '/start', {}, 409);
  await api(1, '/join', {});
  await api(0, '/start', {});
  await visit(0, 1);
  await button(0, /Dare.*2/).waitFor();
  await api(1, '/pick', { kind: 'truth', fromRound: 0 }, 403);
  assert.equal((await api(1)).prompt, null);
  await decide(1, 0, 'Approve', 0, 409);
  await tap(0, /Dare.*2/, 'pick');
  await button(1, 'Approve').waitFor();
  await button(0, /Skip card/).waitFor();
  await noSelfScore(0);
  await decide(1, 0, 'Skip', 0, 403);
  await decide(1, 1, 'Approve', 0, 409);
  await pages[0].reload();
  await button(0, /Skip card/).waitFor();
  await noSelfScore(0);
  await snap('dare-performer');
  await snap('dare-judge', 1);
  await tap(1, 'Approve', 'answer');
  await pages[0].getByText('Approved', { exact: true }).waitFor();
  assert.deepEqual(
    (await api(0)).players.map((p) => p.score),
    [2, 0],
  );
  await decide(1, 0, 'Deny', 0, 409);
  await tap(1, /Next/, 'advance');
  await button(1, /Truth.*1/).waitFor();
  await tap(1, /Truth.*1/, 'pick');
  await button(0, 'Deny').waitFor();
  await noSelfScore(1, 1);
  await decide(0, 1, 'Approve', 0, 409);
  await snap('truth-judge');
  await tap(0, 'Approve', 'answer');
  await tap(0, /Finish game/, 'advance');
  await result([0, 1], [2, 1]);
}
async function timed() {
  await open(timer, 2);
  await visit(0, 1);
  await button(0, /Start/).waitFor();
  await decide(1, 0, 'Approve', 0, 409);
  await api(1, '/timer', { action: 'start', fromRound: 0 }, 403);
  await tap(0, /Start/, 'timer');
  await button(1, 'Deny').waitFor();
  await noSelfScore(0);
  await decide(0, 0, 'Skip', 0, 409);
  await api(0, '/timer', { action: 'reset', fromRound: 0 }, 409);
  await api(0, '/timer', { action: 'start', fromRound: 0 }, 409);
  const deadline = (await api(1)).room.round_state.challengeDeadline;
  await pages[0].reload();
  await pages[0].getByRole('timer').waitFor();
  await noSelfScore(0);
  assert.equal((await api(0)).room.round_state.challengeDeadline, deadline);
  await snap('timer-performer');
  await snap('timer-judge', 1);
  if (process.argv.includes('--real-clock')) {
    console.log('Real challenge started. Waiting until', deadline);
    await pause(Math.max(0, Date.parse(deadline) - Date.now() + 1200));
    for (const p of pages.slice(0, 2)) await p.getByText('Time’s up!').waitFor();
    await noSelfScore(0);
    await snap('expired-judge', 1);
    console.log('PASS real two-minute expiry. Performer cannot award a point.');
  }
  await tap(1, 'Deny', 'answer');
  await tap(0, /Next/, 'advance');
  await tap(1, /Start/, 'timer');
  await button(0, 'Approve').waitFor();
  await noSelfScore(1, 1);
  await tap(0, 'Approve', 'answer');
  await tap(1, /Finish game/, 'advance');
  await result([0, 1], [0, 1]);
}
async function start(slug, actor = 0, round = 0) {
  return slug === timer
    ? api(actor, '/timer', { fromRound: round, action: 'start' })
    : api(actor, '/pick', { fromRound: round, kind: 'dare' });
}
async function group(slug) {
  await open(slug, 4);
  await start(slug);
  await decide(1, 0, 'Approve');
  await decide(1, 0, 'Deny', 0, 409);
  assert.deepEqual((await api(2)).answers[0].answer, {});
  await decide(2, 0, 'Deny');
  assert.equal((await api(0)).room.round_phase, 'answering');
  await api(3, '/leave', {});
  const tie = await api(1);
  assert.equal(tie.room.round_state.challengeVerdict.result, 'Tie');
  assert.deepEqual(
    tie.players.map((p) => p.score),
    [0, 0, 0],
  );
  assert.deepEqual(tie.answers.find((a) => a.profile_id === id(2)).answer, {});
  await api(1, '/advance', { fromRound: 0 });
  if (slug === truth) await start(slug, 1, 1);
  await decide(1, 1, 'Skip', 1);
  assert.equal((await api(0)).room.round_state.challengeVerdict.result, 'Skipped');
  await api(0, '/advance', { fromRound: 1 });
  await start(slug, 2, 2);
  await decide(0, 2, 'Approve', 2);
  await api(2, '/leave', {});
  const changed = await api(0);
  assert.equal(changed.room.turn_player_id, id(0));
  assert.equal(changed.answers.length, 0);
  assert.ok(!changed.room.round_state.pick && !changed.room.round_state.challengeDeadline);
  await decide(1, 2, 'Approve', 2, 409);
  await start(slug, 0, 2);
  await decide(1, 0, 'Approve', 2);
  await api(0, '/advance', { fromRound: 2 });
  await start(slug, 1, 3);
  await decide(0, 1, 'Deny', 3);
  await api(0, '/advance', { fromRound: 3 });
  await result([0, 1], [slug === truth ? 2 : 1, 0]);
  await open(slug, 4);
  await start(slug);
  await Promise.all([decide(2, 0, 'Approve'), decide(3, 0, 'Approve')]);
  const majority = await api(1);
  assert.equal(majority.room.round_state.challengeVerdict.result, 'Approved');
  assert.equal(majority.players[0].score, slug === truth ? 2 : 1);
  for (const seat of [1, 2, 3]) await api(seat, '/leave', {});
  console.log('PASS', slug, 'tied votes, skip, performer replacement, majority, privacy and duplicate decisions');
}
try {
  await cards();
  await timed();
  await group(truth);
  await group(timer);
} catch (e) {
  for (const i of [0, 1]) {
    console.log((await pages[i].locator('body').innerText()).slice(0, 540));
    await snap('peer-issue-' + i, i).catch(() => {});
  }
  throw e;
} finally {
  await close();
}
