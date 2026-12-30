// Integration fixture for local, disposable players. Never run against a public backend.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';

function local(value) {
  const url = new URL(value);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.protocol, 'http:');
  return url.origin;
}
export const app = local(process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
export const db = createClient(local(process.env.NEXT_PUBLIC_SUPABASE_URL), process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const logins = JSON.parse(await readFile(process.env.GAMEHUB_QA_USERS, 'utf8'));
export const shots = process.env.GAMEHUB_SHOTS;
if (shots) await mkdir(shots, { recursive: true });

export async function fixture(count = 2, offset = 0) {
  const users = logins.slice(offset, offset + count);
  assert.equal(new Set(users.map((u) => u.id)).size, count);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  });
  const pages = [],
    errors = [];
  for (const [i, user] of users.entries()) {
    const ctx = await browser.newContext({
      viewport: i ? { width: 390, height: 844 } : { width: 320, height: 690 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    await ctx.addCookies([{ ...user.cookie, url: app }]);
    if (i === 1) await ctx.addInitScript(() => localStorage.setItem('gamehub-theme', 'light'));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(18000);
    pages.push(page);
  }
  let code = '';
  const id = (i) => users[i].id;
  const seat = (profile) => users.findIndex((p) => p.id === profile);
  async function api(i, route = '', body, status = 200) {
    const res = await pages[i].request.fetch(app + '/api/rooms' + (route === null ? '' : '/' + code + route), {
      method: body ? 'POST' : 'GET',
      maxRetries: body ? 0 : 2,
      data: body,
      headers: { Origin: app },
    });
    const json = await res.json();
    assert.ok(
      [status].flat().includes(res.status()),
      (route || 'room') + ' ' + res.status() + ' ' + (json.error || 'unexpected status'),
    );
    return json;
  }
  async function open(slug, n = count, options = {}, start = true) {
    const { data: game, error } = await db.from('games').select('id,slug').eq('slug', slug).single();
    assert.ifError(error);
    ({ code } = await api(0, null, { gameId: game.id, totalRounds: 1, difficulty: 'easy', ...options }));
    for (let i = 1; i < n; i++) await api(i, '/join', {});
    if (start) await api(0, '/start', {});
    return api(0);
  }
  async function visit(...seats) {
    await Promise.all(seats.map((i) => pages[i].goto(app + '/room/' + code, { waitUntil: 'domcontentloaded' })));
  }
  async function snap(tag, i = 0) {
    const p = pages[i];
    const size = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(size[0] <= size[1] + 1, tag + ' overflows ' + size);
    if (shots) await p.screenshot({ path: shots + '/' + tag + '.jpg', quality: 87, fullPage: true });
  }
  const button = (i, name) => pages[i].getByRole('button', { name, exact: typeof name === 'string' });
  async function tap(i, loc, route) {
    if (typeof loc === 'string' || loc instanceof RegExp) loc = button(i, loc);
    const [res] = await Promise.all([
      pages[i].waitForResponse(
        (r) => r.request().method() === 'POST' && r.url() === app + '/api/rooms/' + code + '/' + route,
      ),
      loc.tap(),
    ]);
    assert.ok(res.ok(), route + ' failed ' + res.status() + ' ' + (await res.json()).error);
    return res.json();
  }
  async function until(i, condition) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const snapshot = await api(i);
      if (condition(snapshot)) return snapshot;
      await pause(150);
    }
    throw Error('Room never reached expected phase');
  }
  async function result(seats, expected) {
    const results = await Promise.all(seats.map((i) => api(i)));
    const scores = (s) => s.players.map((p) => p.score);
    const first = results[0];
    for (const snap of results) {
      assert.equal(snap.room.status, 'finished');
      assert.deepEqual(snap.room.winner_ids, first.room.winner_ids);
      assert.deepEqual(scores(snap), scores(first));
      if (expected) assert.deepEqual(scores(snap), expected);
    }
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      first.game.slug,
      'scores',
      scores(first).join(','),
      'winners',
      first.room.winner_ids.map(seat).join(',') || 'none',
    );
    return first;
  }
  async function close() {
    await browser.close();
    assert.deepEqual(errors, []);
  }
  return {
    api,
    open,
    visit,
    snap,
    button,
    tap,
    until,
    close,
    result,
    id,
    seat,
    pages,
    errors,
    get code() {
      return code;
    },
  };
}
