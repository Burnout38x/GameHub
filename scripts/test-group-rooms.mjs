// Run against a local build with 11 disposable logins and a local PostgREST service.
// TSX_TSCONFIG_PATH=tsconfig.test.json node --import tsx scripts/test-group-rooms.mjs
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';
import { captain, moves } from '../src/lib/pairs/types.ts';
import { schedule, totals } from '../src/lib/bank/types.ts';

function local(value) {
  const url = new URL(value);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.protocol, 'http:');
  return url.origin;
}
const app = local(process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
const users = JSON.parse(await readFile(process.env.GAMEHUB_QA_USERS, 'utf8')).slice(0, 11);
assert.equal(new Set(users.map((u) => u.id)).size, 11);
const db = createClient(local(process.env.NEXT_PUBLIC_SUPABASE_URL), process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const shots = process.env.GAMEHUB_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
let code;
const index = (id) => users.findIndex((u) => u.id === id);
async function api(i, route, body, status = 200) {
  const { name, value } = users[i].cookie;
  const res = await fetch(app + '/api/rooms' + (route === null ? '' : '/' + code + route), {
    method: body ? 'POST' : 'GET',
    headers: { Origin: app, Cookie: name + '=' + value, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
  });
  const data = await res.json();
  assert.equal(res.status, status, route + ' ' + (data.error || 'unexpected status ' + res.status));
  return data;
}
async function open(slug, n, cap = n) {
  const { data: game } = await db.from('games').select('id,type').eq('slug', slug).single();
  const body = { gameId: game.id, totalRounds: game.type === 'guess' ? 1 : 6, seatLimit: cap, difficulty: 'hard' };
  await api(0, null, { ...body, seatLimit: 11 }, 400);
  ({ code } = await api(0, null, body));
  for (let i = 1; i < n; i++) await api(i, '/join', {});
  if (cap === n) await api(n, '/join', {}, 409);
  const lobby = await api(0, '');
  assert.equal(lobby.room.seat_limit, cap);
  assert.equal(lobby.players.length, n);
  await api(0, '/start', {});
  return (await api(0, '')).room;
}
async function verify(n, slug, expected) {
  const all = await Promise.all(users.slice(0, n).map((_, i) => api(i, '')));
  const first = all[0];
  assert.equal(first.room.status, 'finished');
  const byId = (players) => Object.fromEntries(players.map((p) => [p.profile_id, p.score]));
  for (const { room, players } of all) {
    assert.equal(room.status, 'finished');
    assert.deepEqual(room.winner_ids, first.room.winner_ids);
    assert.deepEqual(byId(players), byId(first.players));
    if (expected)
      assert.deepEqual(
        users.slice(0, n).map((u) => byId(players)[u.id]),
        expected,
      );
  }
  console.log('PASS', slug, n, 'matching results', first.players.map((p) => p.score).join(','));
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
const errors = [];
async function phone(i, path, selector, tag) {
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 780 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  });
  await ctx.addCookies([{ ...users[i].cookie, url: app }]);
  const page = await ctx.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(app + path);
  await page.locator(selector).first().waitFor({ timeout: 15000 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ' overflow');
  if (shots) await page.screenshot({ path: shots + '/' + tag + '.png', fullPage: true });
  await ctx.close();
}
async function word() {
  const room = await open('word-vault', 10);
  const {
    data: {
      round_state: { cards },
    },
  } = await db.from('rooms').select('round_state').eq('id', room.id).single();
  await phone(9, '/room/' + code, '[data-pair=word]', 'group-word');
  for (let round = 0; round < 3; round++) {
    const send = (i, type, sequence = 0) =>
      api(i, '/live', { action: 'move', move: { type, round, sequence, text: cards[round] } });
    await send(9, 'clue');
    await send(9, 'solve', 1);
    const { view } = await api(0, '/live');
    assert.equal(view.word.result, null);
    assert.equal(view.word.clue, null);
    assert.equal(view.scores[9], 5 * round);
    assert.deepEqual(view.word.mine.attempts, []);
    await Promise.all(users.slice(0, 9).map((_, i) => send(i, i === 2 ? 'solve' : 'pass')));
    const reveal = (await api(9, '/live')).view.word.result;
    assert.equal(reveal.answer, cards[round]);
    if (round < 2)
      await Promise.all(users.slice(0, 10).map((_, i) => send(i, 'next', i === 9 ? 2 : i === 2 ? 1 : 0)));
  }
  await verify(10, 'word-vault', [0, 0, 18, 0, 0, 0, 0, 0, 0, 15]);
}
async function fleet(n) {
  let view = (await open('tidebound', n)).round_state.view;
  await phone(n - 1, '/room/' + code, '[data-fleets="' + n + '"]', 'fleet-' + n);
  for (let round = 0; round < n * 3; round++) {
    const seat = captain(round, n);
    const cell = moves(view.board, seat).normal[0];
    const body = { action: 'move', move: { type: 'claim', version: view.version, round, cell } };
    if (round === 0) await api(1, '/live', body, 409);
    ({ view } = await api(index(view.players[seat].id), '/live', body));
  }
  await verify(n, 'tidebound', view.scores);
}
async function bank() {
  let view = (await open('bank-shot-bay', 10)).round_state.view;
  await phone(9, '/room/' + code, '[data-bank-board]', 'group-bank');
  for (let turn = 0; turn < 30; turn++) {
    const { seat } = schedule(view)[turn];
    const body = { action: 'move', move: { type: 'shoot', turn, angle: 0, power: seat === 9 ? 49 : 46 } };
    if (!turn) await api(9, '/live', body, 409);
    ({ view } = await api(index(view.players[seat].id), '/live', body));
  }
  await verify(10, 'bank-shot-bay', totals(view));
}
async function guess(slug) {
  const room = await open(slug, 10);
  const {
    data: { secret },
  } = await db.from('room_secrets').select('secret').eq('room_id', room.id).single();
  let i = index(room.turn_player_id);
  for (let turn = 0; turn < 10; turn++) {
    const value = slug === 'animal-guess' ? 'unicorn' : secret.value === 1 ? 2 : 1;
    await api(i, '/guess', { fromRound: 0, turn, value });
    i = (i + 1) % 10;
    assert.equal((await api(i, '')).room.round_state.guesses.length, turn === 9 ? 1 : 0);
  }
  await api(i, '/guess', { fromRound: 0, turn: 10, value: secret.value });
  await verify(
    10,
    slug,
    Array.from({ length: 10 }, (_, j) => (i === j ? 9 : 0)),
  );
}
async function leave() {
  await open('tidebound', 4);
  await api(0, '/leave', {});
  const { room, players } = await api(1, '');
  assert.equal(room.host_id, users[1].id);
  assert.equal(players.length, 3);
  assert.equal(room.round_state.view.round, 1);
  await api(0, '/live', undefined, 403);
  await api(1, '/leave', {});
  await api(2, '/leave', {});
  assert.equal((await api(3, '')).room.status, 'finished');
  console.log('PASS transfer and skip departed fleet');
}
async function handoff() {
  const room = await open('word-vault', 3, 5);
  const {
    data: {
      round_state: { cards },
    },
  } = await db.from('rooms').select('round_state').eq('id', room.id).single();
  for (let round = 0; round < 3; round++) {
    const send = (i, type, sequence = 0) =>
      api(i, '/live', { action: 'move', move: { type, round, sequence, text: cards[round] } });
    await send(1, 'solve');
    await send(2, 'pass');
    if (round === 2) break;
    await send(0, 'pass');
    await Promise.all([send(0, 'next'), send(1, 'next', 1), send(2, 'next')]);
  }
  await api(0, '/leave', {});
  const final = (await api(1, '')).room;
  assert.equal(final.status, 'finished');
  assert.equal(final.host_id, users[1].id);
  assert.deepEqual(final.winner_ids, [users[1].id]);
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ ...users[1].cookie, url: app }]);
  const p = await ctx.newPage();
  await p.goto(app + '/room/' + code);
  await p.getByRole('button', { name: 'Rematch in a new room' }).click();
  await p.waitForURL((url) => url.pathname.startsWith('/room/') && !url.pathname.endsWith(code));
  code = new URL(p.url()).pathname.split('/').pop();
  assert.equal((await api(1, '')).room.seat_limit, 5);
  await api(1, '/leave', {});
  await ctx.close();
  console.log('PASS departure settles final word, transfers host and preserves five-seat limit on rematch');
}
async function custom() {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ ...users[0].cookie, url: app }]);
  const p = await ctx.newPage();
  await p.goto(app + '/rooms/new?game=word-vault');
  assert.equal(await p.locator('#seats option').count(), 9);
  await p.locator('#seats').selectOption('3');
  await p.getByRole('button', { name: /^Create room/ }).click();
  await p.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  code = new URL(p.url()).pathname.split('/').pop();
  await api(1, '/join', {});
  await api(2, '/join', {});
  await api(3, '/join', {}, 409);
  await p.getByRole('button', { name: 'Start with 3 players' }).waitFor();
  if (shots) await p.screenshot({ path: shots + '/selected-limit.png', fullPage: true });
  await api(0, '/leave', {});
  await ctx.close();
  console.log('PASS custom three-seat lobby, reject fourth player');
}
try {
  const jobs = {
    custom,
    handoff,
    word,
    fleet3: () => fleet(3),
    fleet4: () => fleet(4),
    bank,
    animal: () => guess('animal-guess'),
    number: () => guess('number-guess'),
    leave,
  };
  for (const [name, job] of Object.entries(jobs))
    if (process.argv.length === 2 || process.argv.slice(2).includes(name)) await job();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
