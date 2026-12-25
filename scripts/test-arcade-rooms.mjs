// Run against a local Next server using a local Supabase test fixture.
// GAMEHUB_QA_USERS=/path/to/users.json GAMEHUB_URL=http://127.0.0.1:3000 \
//   node --env-file=.env.local scripts/test-arcade-rooms.mjs [eko-circuit|lagoon-launch] [--lobbies-only]
// Supply three distinct local players as [{id, cookie}, ...] in Playwright format.
// Only the first two play. The third tests capacity and player-only reads.
// Optional GAMEHUB_SHOTS saves screenshots. Set GAMEHUB_WEBGL=1 to use 3D.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

function localOrigin(url) {
  const parsed = new URL(url);
  assert.equal(parsed.protocol, 'http:', 'Use an HTTP loopback test server');
  assert.equal(parsed.hostname, '127.0.0.1', 'Only local test services are allowed');
  return parsed.origin;
}

const slugs = ['lagoon-launch', 'eko-circuit'];
const lobbiesOnly = process.argv.includes('--lobbies-only');
const selected = process.argv.slice(2).find(flag => flag !== '--lobbies-only');
if (selected) assert.ok(slugs.includes(selected), 'Choose lagoon-launch or eko-circuit');
const app = localOrigin(process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
const backend = localOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL || '');
assert.ok(process.env.GAMEHUB_QA_USERS, 'Provide GAMEHUB_QA_USERS pointing to local test cookies');
const users = JSON.parse(await readFile(process.env.GAMEHUB_QA_USERS, 'utf8'));
// The local nine-player fixture reserves its first account for admin checks.
const people = users.length > 3 ? users.slice(1, 4) : users;
assert.equal(new Set(people.map(player => player.id)).size, 3, 'Three distinct test players required');
const button = (page, name) => page.getByRole('button', { name });
const failures = [];
const images = process.env.GAMEHUB_SHOTS;
const webgl = process.env.GAMEHUB_WEBGL === '1';

async function capture(page, name, fullPage = false) {
  if (!images) return;
  await mkdir(images, { recursive: true });
  await page.screenshot({
    path: join(images, name + '.png'), fullPage,
    animations: 'disabled', style: 'nextjs-portal { display: none !important; }',
  });
}

async function openPlayer(browser, { cookie }) {
  localOrigin(cookie.url);
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, serviceWorkers: 'block',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await context.route('**/*', route => {
    const { origin } = new URL(route.request().url());
    return origin === app || origin === backend ? route.continue() : route.abort();
  });
  await context.addCookies([{ ...cookie, url: app }]);
  const page = await context.newPage();
  // Compiling two SwiftShader scenes on one test machine can block the first frame.
  page.setDefaultTimeout(webgl ? 60_000 : 20_000);
  page.setDefaultNavigationTimeout(60_000);
  page.on('dialog', dialog => dialog.accept());
  page.on('pageerror', error => failures.push(error.message));
  return page;
}

async function request(page, code, path = '', expected = 200, data) {
  const response = await page.request.fetch(app + '/api/rooms/' + code + path, {
    method: data ? 'POST' : 'GET', data, headers: { Origin: app }, maxRedirects: 0,
  });
  assert.equal(response.status(), expected, `${path || 'snapshot'} returned ${response.status()}`);
  return response.json();
}

async function until(read, message, timeout = 20_000) {
  const end = Date.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await sleep(250);
  } while (Date.now() < end);
  throw new Error(message);
}

async function createRoom([host, guest, third], slug) {
  await host.goto(app + '/rooms/new?game=' + slug);
  assert.equal(await host.locator('#game').inputValue(), slug, 'Requested game missing from setup');
  assert.equal(await host.locator('#visibility').inputValue(), 'private');
  if (slug === 'lagoon-launch') {
    assert.equal(await host.getByLabel('Match length').inputValue(), '3');
    await host.getByLabel('Wind', { exact: true }).selectOption('breeze');
  }
  await capture(host, slug + '-setup', true);
  await button(host, /^Create room/).click();
  await host.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  const code = host.url().split('/').at(-1);
  const alone = button(host, 'Waiting for a second player');
  await alone.waitFor();
  assert.ok(await alone.isDisabled());
  if (images) await host.getByText('Loading friends…').waitFor({ state: 'hidden' });
  await capture(host, slug + '-waiting-lobby', true);
  await request(host, code, '/start', 409, {});
  await host.bringToFront();
  await button(host, 'Copy invite link').click();
  await host.getByText(/Invite link copied|Select the link below/).waitFor();
  const manual = host.getByLabel('Invitation to copy');
  const invite = await manual.isVisible() ? await manual.inputValue() : await host.evaluate(() => navigator.clipboard.readText());
  assert.equal(invite, app + '/room/' + code);
  await guest.goto(invite);
  await button(guest, 'Join this room').waitFor();
  await capture(guest, slug + '-invite', true);
  await button(guest, 'Join this room').click();
  await button(host, 'Start with 2 players').waitFor();
  await button(guest, /^Leave room/).waitFor();
  const { game, room, players } = await request(guest, code);
  assert.equal(game.slug, slug);
  assert.equal(room.status, 'lobby');
  assert.equal(room.is_public, false);
  if (slug === 'lagoon-launch') {
    assert.equal(room.total_rounds, 3);
    assert.equal(room.round_state.setup.breeze, true);
  }
  assert.deepEqual(players.map(p => p.profile_id).sort(), people.slice(0, 2).map(p => p.id).sort());
  assert.equal(await button(host, 'Copy invite link').count(), 0);
  await request(guest, code, '/start', 403, {});
  await request(third, code, '/join', 409, {});
  await capture(host, slug + '-lobby', true);
  return code;
}

async function checkLobby(pages, slug) {
  const [host, guest, third] = pages;
  const code = await createRoom(pages, slug);
  await third.goto(host.url());
  const full = button(third, 'Room is full');
  await full.waitFor();
  assert.ok(await full.isDisabled());
  await third.goto('about:blank');
  await button(guest, /^Leave room/).click();
  await guest.waitForURL(url => url.pathname === '/games');
  await button(host, 'Waiting for a second player').waitFor();
  assert.equal((await request(host, code)).players.length, 1);
  await guest.goto(host.url());
  await button(guest, 'Join this room').click();
  await button(host, 'Start with 2 players').waitFor();
  await button(host, /^Close room/).click();
  await host.waitForURL(url => url.pathname === '/games');
  await guest.waitForURL(url => url.pathname === '/games' && url.searchParams.get('notice') === 'host_left');
  const { room } = await request(host, code);
  assert.equal(room.status, 'finished');
  assert.equal(room.round_state.closedReason, 'host_left');
  console.log('PASS', slug, 'private invite, two-seat limit, guest leave/rejoin and host closure');
}

async function startRoom(pages, slug) {
  const [host, guest, third] = pages;
  const code = await createRoom(pages, slug);
  await button(host, 'Start with 2 players').click();
  await Promise.all([host, guest].map(page => page.locator('.lobby-layout').waitFor({ state: 'detached' })));
  const { room } = await request(host, code);
  assert.equal(room.status, 'playing');
  assert.equal(room.round_state.view.kind, slug === 'eko-circuit' ? 'racing' : 'lagoon');
  await request(third, code, '/live', 403);
  await request(third, code, '/join', 409, {});
  return code;
}

async function readyDrivers([host, guest], code) {
  await Promise.all([host, guest].map(page => button(page, 'Ready to race').waitFor()));
  await capture(host, 'eko-circuit-ready');
  await button(host, 'Ready to race').click();
  await until(async () => {
    const { view } = await request(host, code, '/live');
    assert.equal(view.startAt, null, 'A single driver started the race');
    return view.drivers[people[0].id].ready;
  }, 'First driver never became ready');
  await button(guest, 'Ready to race').click();
  return until(async () => (await request(guest, code, '/live')).view.startAt, 'Race countdown did not start');
}

async function verifyTrack(page) {
  const track = page.getByRole('dialog', { name: 'Eko Circuit race' });
  await track.locator('canvas').first().waitFor();
  assert.equal(await track.getAttribute('data-renderer'), webgl ? '3d' : 'canvas');
  assert.equal(await track.evaluate(el => getComputedStyle(el).position), 'fixed');
  for (const name of ['Steer left', 'Steer right', 'Brake', 'Nitro', 'Leave room']) {
    const target = button(page, name);
    await target.waitFor();
    assert.ok(await target.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), name + ' must be reachable while driving');
  }
}

async function race(pages, code) {
  const [host, guest] = pages;
  const green = await readyDrivers(pages, code);
  await sleep(Math.max(0, green - Date.now() + 250));
  await guest.keyboard.down('ArrowDown');
  await sleep(3000);
  await guest.keyboard.up('ArrowDown');
  await Promise.all([host, guest].map(verifyTrack));
  await capture(host, 'eko-circuit-race');
  // Let the game's own synchronization drive both clients. Extra frame-by-frame
  // test requests would compete with driving updates on a dev server.
  await button(host, 'Rematch in a new room').waitFor({ timeout: 110_000 });
  const { view } = await request(host, code, '/live');
  assert.ok(view.ended);
  const times = people.slice(0, 2).map(player => view.drivers[player.id].car.finish);
  assert.ok(times.every(Number.isFinite), 'Both drivers must finish');
  assert.ok(times[0] < times[1], 'Braking should delay the guest');
  assert.deepEqual((await request(host, code)).room.winner_ids, [people[0].id]);
}

async function replayFirstShot(guest, code) {
  const before = (await request(guest, code, '/live')).view;
  assert.equal(before.shots.length, 1);
  await button(guest, 'Replay opponent’s shot').click();
  await guest.locator('[data-phase="replay"]').waitFor();
  assert.equal(await button(guest, /^Use /).count(), 0, 'Replays cannot activate bird skills');
  await button(guest, 'Skip replay').click();
  await guest.locator('[data-phase="aim"]').waitFor();
  assert.deepEqual((await request(guest, code, '/live')).view, before, 'Replay changed the match');
  await capture(guest, 'lagoon-launch-back-to-aim');
  console.log('PASS lagoon-launch replay and skip return to aiming without changing the match');
}

async function lagoon(pages, code) {
  const [host, guest] = pages;
  const initial = (await request(host, code, '/live')).view;
  assert.equal(initial.series.length, 3);
  assert.equal(initial.breeze, true);
  assert.deepEqual(initial.shots, []);
  const scores = [0, 0];
  for (let turn = 0; turn < 6; turn++) {
    const actor = pages[turn % 2];
    const other = pages[1 - turn % 2];
    await actor.locator('[data-phase="aim"]').waitFor();
    await other.locator('[data-phase="waiting"]').waitFor();
    const surface = webgl ? '[data-renderer="3d"]' : '[data-renderer="illustrated"]';
    await Promise.all([actor, other].map(page => page.locator(surface).waitFor()));
    if (turn === 0) await capture(other, 'lagoon-launch-waiting');
    if (turn === 1) await replayFirstShot(actor, code);
    if (turn % 2 === 0) await capture(actor, 'lagoon-launch-scene-' + (1 + turn / 2));
    const sling = actor.getByRole('application', { name: /^Slingshot/ });
    await sling.waitFor();
    const testMove = { action: 'move', move: { turn, shot: { ammo: 'stone', angle: 35, power: .45 } } };
    await request(other, code, '/live', 409, testMove);
    const { x, y, width, height } = await sling.boundingBox();
    const startX = x + width * .35, startY = y + height * .48;
    await actor.mouse.move(startX, startY);
    await actor.mouse.down();
    await actor.mouse.move(startX - 37, startY + 26, { steps: 5 });
    await actor.mouse.up();
    const skip = button(actor, 'Skip to result');
    await skip.waitFor();
    await skip.click();
    const result = await until(async () => {
      const { view } = await request(actor, code, '/live');
      return view.shots.length === turn + 1 && view;
    }, 'Slingshot turn did not advance');
    assert.equal(result.ended, turn === 5);
    scores[turn % 2] += result.shots[turn].points;
    if (turn % 2 === 1) assert.equal(scores[0], scores[1], 'Equal shots must have equal scores');
  }
  for (const page of [host, guest]) {
    const table = page.getByRole('table', { name: 'Match scorecard' });
    await table.waitFor();
    assert.equal(await table.locator('tbody tr').count(), 3);
    assert.deepEqual((await table.locator('tfoot td').allTextContents()).map(Number), scores);
  }
  const { room } = await request(host, code);
  const winners = scores[0] > 0 ? people.slice(0, 2).map(p => p.id) : [];
  assert.deepEqual([...room.winner_ids].sort(), winners.sort(), 'Expected a tie for equal shots');
}

async function checkExit(pages, slug) {
  const [host, guest] = pages;
  const code = await startRoom(pages, slug);
  if (slug === 'eko-circuit') {
    await readyDrivers(pages, code);
    await until(async () => {
      const { view } = await request(host, code, '/live');
      return Object.values(view.drivers).every(driver => driver.ticks > 0);
    }, 'Expected both cars to progress');
    await verifyTrack(guest);
  } else await guest.locator('[data-phase="waiting"] [data-renderer="' + (webgl ? '3d' : 'illustrated') + '"]').waitFor();
  await button(guest, /^Leave room/).first().click();
  await guest.waitForURL(url => url.pathname === '/games');
  const { room } = await request(host, code);
  assert.equal(room.status, 'finished');
  if (slug === 'eko-circuit') assert.deepEqual(room.winner_ids, [people[0].id]);
  else assert.equal(room.round_state.closedReason, 'not_enough_players');
  console.log('PASS', slug, 'leave during play');
}

async function play(pages, slug) {
  const [host, guest] = pages;
  const code = await startRoom(pages, slug);
  if (slug === 'eko-circuit') await race(pages, code);
  else await lagoon(pages, code);
  await Promise.all([
    button(host, 'Rematch in a new room').waitFor(),
    guest.getByRole('link', { name: 'Pick another game' }).waitFor(),
  ]);
  const [first, second] = await Promise.all([host, guest].map(page => request(page, code)));
  assert.equal(first.room.status, 'finished');
  assert.equal(second.room.status, 'finished');
  assert.ok(first.room.round_state.view.ended);
  assert.deepEqual(first.room.winner_ids, second.room.winner_ids);
  assert.deepEqual(first.players.map(p => p.score), second.players.map(p => p.score));
  await capture(host, slug + '-results', true);
  console.log('PASS', slug, 'complete two-player match and synchronized results');
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: [webgl ? '--enable-unsafe-swiftshader' : '--disable-webgl',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
try {
  const pages = await Promise.all(people.map(person => openPlayer(browser, person)));
  for (const slug of selected ? [selected] : slugs) {
    console.log('Testing', slug);
    await checkLobby(pages, slug);
    if (lobbiesOnly) continue;
    await checkExit(pages, slug);
    await play(pages, slug);
  }
  assert.deepEqual(failures, [], 'Unexpected browser errors');
} finally {
  await browser.close();
}
