// GAMEHUB_QA_USERS=... node --env-file=.env.local scripts/test-pair-rooms.mjs
// Uses two test logins and the local database as an independent answer key.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';

function local(value) {
  const url = new URL(value);
  assert.equal(url.protocol, 'http:');
  assert.equal(url.hostname, '127.0.0.1');
  return url.origin;
}
const app = local(process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
const db = createClient(local(process.env.NEXT_PUBLIC_SUPABASE_URL), process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const all = JSON.parse(await readFile(process.env.GAMEHUB_QA_USERS, 'utf8'));
const people = all.length >= 6 ? all.slice(4, 6) : all.slice(0, 2);
assert.notEqual(people[0].id, people[1].id);
const dir = process.env.GAMEHUB_SHOTS;
if (dir) await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--disable-background-timer-throttling'],
});
const pages = [];
const errors = [];
let code;
const btn = (i, name) => pages[i].getByRole('button', { name });
async function snap(tag, i = 0) {
  const p = pages[i];
  const size = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(size[0] <= size[1] + 1, tag + ' overflows ' + size);
  if (dir) await p.screenshot({ path: dir + '/' + tag + '.jpg', quality: 90, fullPage: true });
}
async function api(i, route = '', body, status = 200) {
  const r = await pages[i].request.fetch(app + '/api/rooms/' + code + route, {
    method: body ? 'POST' : 'GET',
    data: body,
    headers: { Origin: app },
  });
  const value = await r.json();
  assert.equal(r.status(), status, route + ' ' + (value.error || 'unexpected response'));
  return value;
}
async function wait(read, test, desc = 'state') {
  for (let attempt = 0; attempt < 100; attempt++) {
    const item = await read();
    if (test(item)) return item;
    await sleep(160);
  }
  throw Error('Timed out waiting for ' + desc);
}
const getView = async (i = 0) => (await api(i)).room.round_state.view;
const action = (i, move, status = 200) => api(i, '/live', { action: 'move', move }, status);
async function open(slug, level) {
  const [host, guest] = pages;
  console.log('Testing', slug, level || '');
  await host.goto(app + '/rooms/new?game=' + slug);
  await host.locator('#game option[value="' + slug + '"]').waitFor({ state: 'attached' });
  assert.equal(await host.locator('#game').inputValue(), slug);
  if (level) await host.locator('#difficulty').selectOption(level);
  await host.locator('#rounds').selectOption(level ? '1' : '6');
  await snap(slug + '-setup');
  await btn(0, /^Create room/).click();
  await host.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  code = host.url().split('/').at(-1);
  await guest.goto(host.url());
  await btn(1, 'Join this room').click();
  await btn(0, 'Start with 2 players').waitFor();
  await snap(slug + '-lobby');
  await btn(0, 'Start with 2 players').click();
  await wait(
    () => api(0),
    (x) => x.room.status === 'playing',
  );
  const selector = level ? '.number-board' : slug === 'bank-shot-bay' ? '[data-bank-board]' : '[data-pair]';
  for (const p of pages) await p.locator(selector).first().waitFor();
  await sleep(380);
  await snap(slug + (level || ''));
  await snap(slug + '-partner', 1);
}
async function checkResult(label, expected) {
  for (const p of pages) await p.getByRole('link', { name: 'Pick another game' }).waitFor();
  const results = await Promise.all([api(0), api(1)]);
  const scores = results.map(({ players }) => players.map((p) => p.score));
  assert.deepEqual(scores[0], scores[1]);
  assert.deepEqual(results[0].room.winner_ids, results[1].room.winner_ids);
  if (expected) assert.deepEqual(scores[0], expected);
  for (const result of results) assert.equal(result.room.status, 'finished');
  await snap(label + '-end');
  await pages[1].reload();
  await pages[1].getByRole('link', { name: 'Pick another game' }).waitFor();
  assert.deepEqual(
    (await api(1)).players.map((p) => p.score),
    scores[0],
  );
  console.log('PASS', label, scores[0], 'same winners and reload');
}
async function guess(slug, level) {
  await open(slug, level);
  const animal = slug === 'animal-guess';
  const { room } = await api(0);
  const { data } = await db.from('room_secrets').select('secret').eq('room_id', room.id).single();
  const secret = data.secret.value;
  const miss = animal ? 'Moon fox' : secret === 39 ? 40 : 39;
  const i = people.findIndex((p) => p.id === room.turn_player_id);
  const guess = async (who, value) => {
    const p = pages[who];
    await p.locator('#number-guess').fill(String(value));
    await btn(who, 'Guess').click();
  };
  await guess(i, miss);
  await wait(
    () => api(i),
    (x) => x.room.round_state.turnCount === 1,
  );
  const a = (await api(i)).room.round_state;
  const b = (await api(1 - i)).room.round_state;
  assert.equal(a.guesses[0].value, miss);
  assert.equal(b.guesses.length, level === 'hard' ? 0 : 1);
  assert.equal(b.deck, undefined);
  if (animal) assert.ok(!JSON.stringify(b).includes(secret));
  await api(1 - i, '/guess', { value: secret, turn: 0, fromRound: 0 }, 409);
  await pages[1 - i].reload();
  await pages[1 - i].locator('#number-guess').waitFor();
  if (level === 'hard') assert.equal(await pages[1 - i].getByText('guessed', { exact: false }).count(), 0);
  await guess(1 - i, secret);
  const points = [0, 0];
  points[1 - i] = level === 'hard' ? 10 : 9;
  await checkResult(slug + level, points);
}
async function heart() {
  await open('between-us');
  const [a, b] = pages;
  await a.getByLabel(/Your answer for/).fill('The little postcards on the fridge');
  await btn(0, 'Send answer').click();
  await btn(1, 'Approve +1').waitFor();
  await snap('review', 1);
  const v = await getView();
  const approve = { round: 0, version: v.version, type: 'approve' };
  await action(0, approve, 409);
  await b.reload();
  await btn(1, 'Approve +1').click();
  await wait(getView, (x) => x.round === 1);
  await action(1, approve, 409);
  assert.equal((await getView()).heart.answer, null);
  await b.getByLabel(/Your answer for/).fill('My next answer');
  await btn(1, 'Send answer').click();
  await btn(0, 'Decline').click();
  await wait(getView, (x) => x.round === 2);
  for (let round = 2; round < 6; round++) {
    const v = await getView();
    await action(round % 2, { type: 'pass', round, version: v.version });
  }
  await checkResult('between-us', [1, 0]);
  const prev = code;
  await btn(0, 'Rematch in a new room').click();
  await a.waitForURL((url) => url.pathname.startsWith('/room/') && !url.pathname.endsWith(prev));
  await b.getByRole('link', { name: /Host started a rematch/ }).click();
  await btn(1, 'Join this room').click();
  await btn(0, 'Start with 2 players').click();
  await a.locator('[data-pair=heart]').waitFor();
  code = a.url().split('/').at(-1);
  assert.deepEqual((await getView()).scores, [0, 0]);
  await api(1, '/leave', {});
  console.log('PASS rematch and early leave');
}
async function grid() {
  await open('tidebound');
  await action(1, { type: 'claim', version: 1, round: 0, cell: 23 }, 409);
  await btn(0, 'Use ferry').click();
  await pages[0].locator('[data-cell="2"]').click();
  await wait(getView, (x) => x.round === 1);
  assert.equal((await getView()).board.ferries[0], false);
  for (let r = 1; r < 6; r++) {
    const i = Math.floor((r + 1) / 2) % 2;
    await pages[i]
      .locator('[data-round="' + r + '"] [data-cell]:enabled')
      .first()
      .click();
  }
  await wait(getView, (x) => x.ended);
  await checkResult('tidebound', (await getView()).scores);
}
async function vault() {
  await open('word-vault');
  const { room } = await api(0);
  const { data } = await db.from('rooms').select('round_state').eq('id', room.id).single();
  const keys = data.round_state.cards;
  assert.ok(!JSON.stringify(room).includes('"' + keys[0] + '"'));
  await btn(0, /Clue −1/).click();
  await wait(getView, (x) => !!x.word.clue);
  assert.equal((await getView(1)).word.clue, null);
  await pages[0].getByLabel('Your word').fill(keys[0]);
  await btn(0, 'Unlock').click();
  await wait(getView, (x) => x.word.locked[0]);
  assert.ok(!JSON.stringify(await getView(1)).includes('"' + keys[0] + '"'));
  await btn(1, 'Pass word').click();
  await btn(1, 'Pass for 0').click();
  await btn(0, 'Next word').waitFor();
  await snap('reveal');
  await Promise.all([btn(0, 'Next word').click(), btn(1, 'Next word').click()]);
  for (let round = 1; round < 3; round++) {
    await wait(getView, (x) => x.round === round);
    const both = (type, sequence) =>
      Promise.all([0, 1].map((i) => action(i, { type, sequence, round, text: keys[round] })));
    await both('solve', 0);
    if (round === 1) await both('next', 1);
  }
  await checkResult('word-vault', [17, 12]);
}
async function bank() {
  await open('bank-shot-bay');
  const shoot = { type: 'shoot', turn: 0, angle: 0, power: 49 };
  await action(1, shoot, 409);
  await btn(0, /Shoot/).click();
  await wait(getView, (x) => x.shots.length === 1);
  await action(0, shoot, 409);
  for (let i = 1; i < 6; i++) {
    await pages[i % 2].locator('[data-bank-phase=aim]').waitFor();
    await btn(i % 2, /Shoot/).click();
    await wait(getView, (x) => x.shots.length === i + 1);
  }
  for (const p of pages) await p.getByRole('table', { name: 'Bank Shot scores' }).waitFor();
  const shots = (await getView()).shots;
  const scores = [0, 0];
  shots.forEach((s, i) => (scores[i % 2] += s.points));
  await checkResult('bank-shot-bay', scores);
}
try {
  for (const [i, user] of people.entries()) {
    local(user.cookie.url);
    const c = await browser.newContext({
      viewport: i ? { width: 375, height: 812 } : { width: 320, height: 690 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    await c.addCookies([{ ...user.cookie, url: app }]);
    if (i === 1) await c.addInitScript(() => localStorage.setItem('gamehub-theme', 'light'));
    const p = await c.newPage();
    pages.push(p);
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(25000);
  }
  const jobs = {
    heart,
    grid,
    vault,
    bank,
    shared: () => guess('number-guess', 'easy'),
    number: () => guess('number-guess', 'hard'),
    animal: () => guess('animal-guess', 'hard'),
    easy: () => guess('animal-guess', 'easy'),
  };
  for (const [key, job] of Object.entries(jobs))
    if (process.argv.length < 3 || process.argv.slice(2).includes(key)) await job();
  assert.deepEqual(errors, []);
} catch (e) {
  for (const [i, p] of pages.entries()) {
    console.log((await p.locator('body').innerText()).slice(0, 700));
    await snap('failed' + i, i);
  }
  console.error(errors);
  throw e;
} finally {
  await browser.close();
}
