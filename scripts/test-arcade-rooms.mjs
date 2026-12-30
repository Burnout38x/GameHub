// Run against a local Next server using a local Supabase test fixture.
// Lagoon's full match also needs Realtime Broadcast on that fixture.
// GAMEHUB_QA_USERS=/path/to/users.json GAMEHUB_URL=http://127.0.0.1:3000 \
//   node --env-file=.env.local scripts/test-arcade-rooms.mjs [eko-circuit|lagoon-launch] [--lobbies-only|--interactions-only|--race-recovery]
// Supply three distinct local players as [{id, cookie}, ...] in Playwright format.
// Only the first two play. The third tests capacity and player-only reads.
// Set GAMEHUB_SIX_SCENES=1 for the longer Lagoon series with different second flocks.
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
const interactionsOnly = process.argv.includes('--interactions-only');
const recovery = process.argv.includes('--race-recovery');
const selected = process.argv.slice(2).find(flag => !['--lobbies-only', '--interactions-only', '--race-recovery'].includes(flag));
if (selected) assert.ok(slugs.includes(selected), 'Choose lagoon-launch or eko-circuit');
if (recovery) assert.ok(!interactionsOnly && !lobbiesOnly && selected !== 'lagoon-launch', 'Recovery requires a full Eko Circuit race');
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
const scenes = process.env.GAMEHUB_SIX_SCENES === '1' ? 6 : 3;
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
  page.on('crash', () => failures.push('The game tab crashed'));
  return page;
}

async function request(page, code, path = '', expected = 200, data) {
  const response = await page.request.fetch(app + '/api/rooms/' + code + path, {
    method: data ? 'POST' : 'GET', data, headers: { Origin: app }, maxRedirects: 0,
    // Playwright may reuse a keep-alive connection that closed between long scenes.
    maxRetries: data ? 0 : 2,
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
    if (scenes === 6) await host.getByLabel('Match length').selectOption('6');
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
    assert.equal(room.total_rounds, scenes);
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
  // A delayed duplicate must not count as the other driver.
  const again = await request(host, code, '/live', 200, { action: 'move', move: { type: 'ready' } });
  assert.equal(again.view.startAt, null);
  assert.equal(again.view.drivers[people[1].id].ready, false);
  const [left, right] = again.view.players.map(player => again.view.drivers[player.id].car.x);
  assert.ok(left < 0 && right > 0, 'Drivers must start in different lanes');
  await button(guest, 'Ready to race').click();
  return until(async () => (await request(guest, code, '/live')).view.startAt, 'Race countdown did not start');
}

async function verifyTrack(page) {
  const track = page.getByRole('dialog', { name: 'Eko Circuit race' });
  await track.locator('canvas').first().waitFor();
  assert.equal(await track.getAttribute('data-renderer'), webgl ? '3d' : 'canvas');
  assert.equal(await track.evaluate(el => getComputedStyle(el).position), 'fixed');
  assert.equal(await track.getByRole('progressbar', { name: 'Course progress' }).getAttribute('max'), '4800');
  for (const name of ['Steer left', 'Steer right', 'Brake', 'Nitro', 'Leave room']) {
    const target = button(page, name);
    await target.waitFor();
    assert.ok(await target.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), name + ' must be reachable while driving');
  }
}

async function recoverRace(host, guest, code) {
  const endpoint = app + '/api/rooms/' + code + '/live';
  const guestId = people[1].id;
  const before = (await request(host, code, '/live')).view;
  const lost = route => route.abort('internetdisconnected');
  const reconnecting = guest.getByText('Reconnecting…', { exact: true });
  const clock = guest.getByText(/^\d+:\d\d\.\d{3}$/);
  // Exceed the eight-second input buffer on one phone. The other driver
  // should continue racing and both should resume the original race.
  await guest.route(endpoint, lost);
  try {
    await sleep(9_000);
    await reconnecting.waitFor({ timeout: 3000 });
    const elapsed = await clock.textContent();
    await sleep(1_000);
    assert.notEqual(await clock.textContent(), elapsed, 'Race clock froze beyond the input buffer');
    const paused = (await request(host, code, '/live')).view;
    assert.ok(paused.drivers[people[0].id].ticks > before.drivers[people[0].id].ticks, 'Connected driver stalled');
    assert.equal(paused.startAt, before.startAt);
    await capture(guest, 'eko-circuit-disconnected');
  } finally {
    await guest.unroute(endpoint, lost);
  }
  const checkpoint = () => guest.waitForResponse(response => {
    const req = response.request();
    return req.url() === endpoint && response.ok() && req.method() === 'POST' && req.postDataJSON()?.move?.type === 'drive';
  });
  const received = await checkpoint();
  const restored = (await received.json()).view;
  assert.equal(restored.startAt, before.startAt);
  assert.ok(restored.drivers[guestId].ticks > before.drivers[guestId].ticks);
  await reconnecting.waitFor({ state: 'hidden' });
  await verifyTrack(guest);
  // Replay an actual accepted split from the old page after a fresh client
  // has resumed. It cannot score twice or rewind either driver's car.
  await guest.reload();
  await verifyTrack(guest);
  const next = (await (await checkpoint()).json()).view;
  const stale = await request(guest, code, '/live', 409, received.request().postDataJSON());
  assert.equal(stale.view.startAt, before.startAt);
  for (const { id } of before.players) {
    assert.ok(next.drivers[id].ticks >= restored.drivers[id].ticks);
    assert.ok(stale.view.drivers[id].ticks >= next.drivers[id].ticks);
  }
  await capture(guest, 'eko-circuit-recovered');
  console.log('PASS eko-circuit dropout, rejoin, mid-race refresh and duplicate checkpoint');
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
  let delayedResult = false;
  if (recovery) {
    await recoverRace(host, guest, code);
    // The first completed snapshot is slower than both poll intervals.
    // Faster refreshes must not repeatedly cancel the in-flight results.
    await host.route(app + '/api/rooms/' + code, async route => {
      const response = await route.fetch();
      if (response.status() === 200 && (await response.json()).room?.status === 'finished') {
        delayedResult = true;
        await sleep(5000);
      }
      await route.fulfill({ response });
    });
  }
  // Let the game's own synchronization drive both clients. Extra frame-by-frame
  // test requests would compete with driving updates on a dev server.
  await button(host, 'Rematch in a new room').waitFor({ timeout: 200_000 });
  if (recovery) assert.ok(delayedResult, 'Expected a delayed results snapshot');
  const { view } = await request(host, code, '/live');
  assert.ok(view.ended);
  assert.equal(view.startAt, green);
  assert.equal(view.forfeited, null);
  const podium = view.players.toSorted((a, b) => view.drivers[a.id].car.finish - view.drivers[b.id].car.finish);
  const times = podium.map(player => view.drivers[player.id].car.finish);
  assert.ok(times.every(Number.isFinite), 'Both drivers must finish');
  assert.ok(times[0] < times[1], 'Three seconds of braking should produce distinct times');
  const { room, players } = await request(host, code);
  assert.deepEqual(room.winner_ids, [podium[0].id], 'Fastest driver must win');
  for (const player of players) assert.equal(player.score, player.profile_id === podium[0].id ? 2 : 1);
  const labels = times.map(ms => Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(3).padStart(6, '0'));
  for (const page of [host, guest]) {
    await page.getByRole('link', { name: 'Pick another game' }).waitFor();
    const rows = page.getByRole('list', { name: 'Race times' }).getByRole('listitem');
    await rows.first().waitFor();
    assert.equal(await rows.count(), 2);
    assert.deepEqual(await rows.locator('span').allTextContents(), podium.map(player => player.name));
    assert.deepEqual(await rows.locator('b').allTextContents(), labels);
  }
  console.log('PASS eko-circuit race times and winner on both phones', times);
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

// Drop only the guest's incoming broadcast on one shot. Room HTTP traffic
// stays intact so the signed-in player can watch the server-confirmed shot.
async function lagoonLink(guest) {
  const signal = { muted: false, dropped: 0 };
  await guest.routeWebSocket(url => url.host === new URL(backend).host && url.pathname.endsWith('/realtime/v1/websocket'), socket => {
    const server = socket.connectToServer();
    server.onMessage(message => {
      if (signal.muted) {
        const packet = typeof message === 'string' ? JSON.parse(message) : null;
        const broadcast = packet ? (packet.event ?? packet[3]) === 'broadcast' : message[0] === 4;
        if (broadcast) { signal.dropped++; return; }
      }
      socket.send(message);
    });
  });
  return signal;
}

async function watchShot(page, turn, skill) {
  const flight = page.locator('[data-phase="spectating"]');
  await flight.locator('[data-renderer]').waitFor();
  assert.equal(await page.getByRole('application', { name: /^Slingshot/ }).count(), 0);
  assert.equal(await button(page, /^Use /).count(), 0, 'Only the active player controls a shot');
  if (skill) await flight.getByText(/Watching .* · Gust/).waitFor();
  if (turn === 0 || turn === 2) await capture(page, skill ? 'lagoon-launch-opponent-skill' : 'lagoon-launch-opponent-flight');
}

async function lagoon(pages, code, signal) {
  const [host, guest] = pages;
  const initial = (await request(host, code, '/live')).view;
  assert.equal(initial.series.length, scenes);
  assert.equal(initial.breeze, true);
  assert.deepEqual(initial.shots, []);
  const scores = [0, 0];
  for (let turn = 0; turn < scenes*2; turn++) {
    const actor = pages[turn % 2];
    const other = pages[1 - turn % 2];
    await actor.locator('[data-phase="aim"]').waitFor();
    await other.locator('[data-phase="waiting"]').waitFor();
    const skill = turn === 2 || turn === 3;
    signal.muted = turn === 4;
    const surface = webgl ? '[data-renderer="3d"]' : '[data-renderer="illustrated"]';
    await Promise.all([actor, other].map(page => page.locator(surface).waitFor()));
    if (turn === 0) await capture(other, 'lagoon-launch-waiting');
    if (turn === 1) await replayFirstShot(actor, code);
    if (turn % 2 === 0) await capture(actor, 'lagoon-launch-scene-' + (1 + turn / 2));
    const pigs = (scenes === 6 ? [3,4,4,5,5,6] : [3,4,6])[Math.floor(turn/2)];
    const sling = actor.getByRole('application', { name: new RegExp('^Slingshot.*' + pigs + ' sailor pigs') });
    await sling.waitFor();
    const testMove = { action: 'move', move: { turn, shot: { ammo: 'stone', angle: 35, power: .45 } } };
    await request(other, code, '/live', 409, testMove);
    const { x, y, width, height } = await sling.boundingBox();
    const startX = x + width * .35, startY = y + height * .48;
    await actor.mouse.move(startX, startY);
    await actor.mouse.down();
    const different = turn >= 6 && turn%2 === 1;
    await actor.mouse.move(startX - (different ? 54 : 37), startY + (different ? 10 : 26), { steps: 5 });
    if (turn === 0 || turn === 1) {
      await other.locator('[data-phase="waiting"] [data-pulling="true"]').waitFor();
      assert.equal(await other.getByRole('application', { name: /^Slingshot/ }).count(), 0);
      if (turn === 0) await capture(other, 'lagoon-launch-opponent-aim');
    }
    await actor.mouse.up();
    if (skill) {
      await actor.keyboard.press('Space');
      await actor.getByText('Gust activated').waitFor();
    }
    await Promise.all([watchShot(other, turn, skill), button(actor, 'Skip to result').click()]);
    if (signal.muted) assert.ok(signal.dropped > 0, 'Missed-shot recovery needs an actual dropped broadcast');
    const result = await until(async () => {
      const { view } = await request(actor, code, '/live');
      return view.shots.length === turn + 1 && view;
    }, 'Slingshot turn did not advance');
    assert.equal(result.ended, turn === scenes*2 - 1);
    const shot = result.shots[turn];
    if (skill) assert.ok(Number.isInteger(shot.move.abilityFrame), 'Missing confirmed ability');
    if (turn === 0) {
      await request(actor, code, '/live', 409, testMove);
      assert.deepEqual((await request(actor, code, '/live')).view, result, 'A duplicate launch changed the score');
    }
    scores[turn % 2] += shot.points;
    if (turn % 2 === 1 && !different) {
      const first = result.shots[turn-1];
      if (!skill || first.move.abilityFrame === shot.move.abilityFrame) {
        assert.deepEqual(first.move, shot.move);
        assert.equal(first.points, shot.points, 'Equal shots must have equal scores');
      }
      if (skill) console.log('PASS lagoon-launch both players watched Gust, verified frames', first.move.abilityFrame, shot.move.abilityFrame);
    }
  }
  for (const page of [host, guest]) {
    const table = page.getByRole('table', { name: 'Match scorecard' });
    await table.waitFor();
    assert.equal(await table.locator('tbody tr').count(), scenes);
    assert.deepEqual((await table.locator('tfoot td').allTextContents()).map(Number), scores);
  }
  const { room } = await request(host, code);
  const winners = people.slice(0, 2).filter((_, i) => scores[i] > 0 && scores[i] === Math.max(...scores)).map(p => p.id);
  assert.deepEqual([...room.winner_ids].sort(), winners.sort(), 'Expected winners by combined score');
  console.log('PASS lagoon-launch live aim, spectator flight, missing broadcast recovery and final shot', scenes, 'scenes', scores);
}

async function checkExit(pages, slug) {
  const [host, guest] = pages;
  const code = await startRoom(pages, slug);
  if (slug === 'eko-circuit') {
    await readyDrivers(pages, code);
    await host.getByText('Side by side', { exact:true }).waitFor();
    await capture(host,'eko-circuit-side-by-side');
    await Promise.all([host.keyboard.down('ArrowRight'),guest.keyboard.down('ArrowLeft')]);
    // Inspect the physical positions at contact. After the screenshot one
    // car may already have overtaken and changed lanes.
    const confirmed = until(async () => {
      const { view } = await request(host,code,'/live');
      const [a,b] = view.players.map(p=>view.drivers[p.id].car);
      const gap = Math.abs(a.distance-b.distance);
      if (gap >= 4.55) return false;
      const across = (b.x-a.x)*8.2;
      assert.ok(across >= 2.119, 'Cars must not pass through each other on contact');
      if (across > 2.18) return false;
      console.log('Side contact verified at',Math.round(across*100)/100,'m centre separation');
      return true;
    }, 'Expected both cars to touch on the server');
    await Promise.all([confirmed,...[host,guest].map(page => page.locator('[data-encounter="contact"]').waitFor())]);
    await Promise.all([host.keyboard.up('ArrowRight'),guest.keyboard.up('ArrowLeft')]);
    await capture(host,'eko-circuit-contact');
    await verifyTrack(guest);
    console.log('PASS eko-circuit two separate lanes and simultaneous side contact');
  } else {
    const surface = '[data-renderer="' + (webgl ? '3d' : 'illustrated') + '"]';
    await guest.locator('[data-phase="waiting"] ' + surface).waitFor();
    await host.locator('[data-phase="aim"] '+surface).waitFor();
    // Interrupt a flight before the score is accepted. A fresh page can
    // restart that turn without leaving a spectator stuck on the old shot.
    const endpoint = app + '/api/rooms/' + code + '/live';
    const offline = route => route.abort('internetdisconnected');
    await host.route(endpoint,offline);
    async function draw() {
      const sling = host.getByRole('application', { name:/^Slingshot/ });
      await sling.waitFor();
      const {x,y,width,height} = await sling.boundingBox();
      const left = x+width*.35, top = y+height*.48;
      await host.mouse.move(left,top);
      await host.mouse.down();
      await host.mouse.move(left-44,top+34,{steps:5});
      await guest.locator('[data-phase="waiting"] [data-pulling="true"]').waitFor();
    }
    await draw();
    await capture(guest,'lagoon-launch-draw-before-reload');
    await host.mouse.up();
    await guest.locator('[data-phase="spectating"]').waitFor();
    if (images) await sleep(450);
    await capture(guest,'lagoon-launch-flight-before-reload');
    await host.reload();
    await host.unroute(endpoint,offline);
    await host.locator('[data-phase="aim"] '+surface).waitFor();
    await draw();
    await capture(guest,'lagoon-launch-draw-after-reload');
    await host.keyboard.press('Escape');
    await host.mouse.up();
    assert.equal((await request(guest,code,'/live')).view.shots.length,0);
    console.log('PASS lagoon-launch opponent survived a mid-flight reload with no score added');
  }
  await button(guest, /^Leave room/).first().click();
  await guest.waitForURL(url => url.pathname === '/games');
  const { room } = await request(host, code);
  assert.equal(room.status, 'finished');
  if (slug === 'eko-circuit') {
    assert.deepEqual(room.winner_ids, [people[0].id]);
    assert.equal(room.round_state.view.forfeited, people[1].id);
    await host.getByText('Won by forfeit').waitFor();
    await host.getByText('Left the race').waitFor();
  } else assert.equal(room.round_state.closedReason, 'not_enough_players');
  console.log('PASS', slug, 'leave during play');
}

async function play(pages, slug) {
  const [host, guest] = pages;
  const signal = slug === 'lagoon-launch' ? await lagoonLink(guest) : undefined;
  const code = await startRoom(pages, slug);
  if (slug === 'eko-circuit') await race(pages, code);
  else await lagoon(pages, code, signal);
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
    if (!interactionsOnly) await checkLobby(pages, slug);
    if (lobbiesOnly) continue;
    await checkExit(pages, slug);
    if (!interactionsOnly) await play(pages, slug);
  }
  assert.deepEqual(failures, [], 'Unexpected browser errors');
} finally {
  await browser.close();
}
