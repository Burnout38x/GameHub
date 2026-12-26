// GAMEHUB_URL=http://127.0.0.1:3000 node scripts/test-lagoon-series.mjs
// Two isolated guest profiles. Set GAMEHUB_WEBKIT=1 to play against WebKit
// instead of a second Chromium tab. GAMEHUB_NO_GL=1 disables GL on Chromium.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright-core';
import { tsImport } from 'tsx/esm/api';

const { decodeChallenge } = await tsImport('../src/lib/lagoon/challenge.ts', import.meta.url);
const { SCENES, validSeries } = await tsImport('../src/lib/lagoon/series.ts', import.meta.url);
const url = new URL('/games/local/lagoon-launch?mode=local', process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
const shots = process.env.GAMEHUB_SHOTS;
const fallback = process.env.GAMEHUB_NO_GL === '1';
const crossBrowser = process.env.GAMEHUB_WEBKIT === '1';
const errors = [];
const birds = ['Kingfisher', 'Hornbill', 'Sunbird'];
const button = (page, name) => page.getByRole('button', { name });
const board = page => page.getByLabel('Scoreboard');
const scores = async page => (await board(page).locator('strong').allTextContents()).map(Number);
const phase = (page, name) => page.locator(`[data-phase="${name}"]`).waitFor();

async function capture(page, name) {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `series-${name}.png`), animations: 'disabled' });
}

async function replay(page, nextPhase, before, after) {
  await button(page, 'Watch shot').click();
  await phase(page, 'replay');
  assert.equal(await button(page, /^Use /).count(), 0, 'Replays must be read only');
  assert.deepEqual(await scores(page), before);
  await button(page, 'Skip replay').click();
  await phase(page, nextPhase);
  assert.deepEqual(await scores(page), after, 'Replay changed the total');
}

async function scorecard(page, players, titles, turns, totals) {
  const table = page.getByRole('table', { name: 'Match scorecard' });
  const rows = await table.evaluate(el => Array.from(el.rows, row =>
    Array.from(row.cells, cell => cell.textContent.trim())));
  assert.deepEqual(rows[0], ['Scene', ...players]);
  assert.deepEqual(rows.at(-1), ['Total', ...totals.map(String)]);
  assert.equal(rows.length, titles.length + 2);
  const sums = [0, 0];
  for (const [i, title] of titles.entries()) {
    const points = turns.slice(i * 2, i * 2 + 2);
    assert.deepEqual(rows[i + 1], [title, ...points.map(String)]);
    sums[0] += points[0];
    sums[1] += points[1];
  }
  assert.deepEqual(sums, await scores(page), 'Scorecard sum differs from the scoreboard');
  const winner = sums[0] === sums[1] ? null : players[Number(sums[1] > sums[0])];
  const active = board(page).locator('[data-active=true] span');
  assert.deepEqual(await active.allTextContents(), winner ? [winner] : []);
  assert.equal(await page.locator('[data-phase=result] h1').textContent(), winner ? winner + ' wins!' : 'A draw!');
}

async function duel(phone, partner) {
  const linked = !!partner;
  const count = linked ? 6 : 3;
  const players = linked ? ['Coral', 'Teal'] : ['Nneka', 'Ayo'];
  const mode = linked ? 'link' : 'local';
  await phone.goto(url.href, { timeout: 60_000 });
  for (const name of ['3 scenes', 'Pass & play', 'Calm']) {
    assert.equal(await button(phone, name).getAttribute('aria-pressed'), 'true', name);
  }
  if (linked) {
    for (const name of ['6 scenes', 'Play by link', 'Sea breeze']) await button(phone, name).tap();
    assert.equal(await phone.getByLabel('Player 1').count(), 0);
  } else {
    for (const [i, name] of players.entries()) await phone.getByLabel('Player ' + (i + 1)).fill(name);
  }
  await button(phone, 'Start duel').tap();
  let totals = [0, 0], hash = '', forecast = '';
  const titles = [], turns = [];
  // Equal inputs should draw locally. Over the link, Teal chooses a different
  // flock order and aims high so an accidental seat swap is easy to detect.
  const orders = [[0, 1, 2], linked ? [1, 2, 0] : [0, 1, 2]];
  for (let turn = 0; turn < count * 2; turn++) {
    const seat = turn % 2, round = Math.floor(turn / 2), pick = round % 3;
    const page = linked && seat ? partner : phone;
    const other = linked && !seat ? partner : phone;
    const final = turn === count * 2 - 1;
    const nextPhase = final ? 'result' : 'handoff';
    await phase(page, 'aim');
    // WebKit chooses its own supported renderer. Check Chromium's explicit mode.
    const stage = crossBrowser && page === partner ? page.locator('[data-renderer]')
      : page.locator(`[data-renderer="${fallback ? 'illustrated' : '3d'}"]`);
    await stage.waitFor({ timeout: 30_000 });
    await page.getByText(players[seat] + ' to launch', { exact: true }).waitFor();
    assert.equal(await board(page).locator('[data-active=true] span').textContent(), players[seat]);
    assert.deepEqual(await scores(page), totals);
    const progress = board(page).locator('p');
    assert.ok((await progress.textContent()).startsWith(`Scene ${round + 1} / ${count}`));
    const title = await progress.locator('b').textContent();
    assert.equal(await stage.getAttribute('data-course'), SCENES.find(scene => scene.name === title)?.course);
    if (!seat) titles.push(title);
    else assert.equal(title, titles[round], 'Players must share a scene');
    if (linked) {
      const wind = await page.getByText(/m\/s²/).textContent();
      if (!seat) forecast = wind;
      else assert.equal(wind, forecast, 'Players must share the forecast');
    }
    for (const [index, name] of birds.entries()) {
      const used = orders[seat].slice(0, pick).includes(index);
      assert.equal(await button(page, new RegExp('^' + name)).isDisabled(), used, `${name} on turn ${turn + 1}`);
    }
    const bird = orders[seat][pick];
    await button(page, new RegExp('^' + birds[bird])).click();
    const sling = page.getByRole('application', { name: /^Slingshot/ });
    if (linked && seat) {
      for (let step = 0; step < 10; step++) await sling.press('Shift+ArrowUp');
      for (let step = 0; step < 8; step++) await sling.press('Shift+ArrowLeft');
    }
    const angle = !linked ? 35 : seat ? 85 : 39;
    const power = !linked ? .45 : seat ? 0 : .39;
    if (!seat) await capture(page, `${mode}-scene-${round + 1}`);
    await sling.press('Enter');
    if (linked && turn === 1) await button(page, 'Use Gust').click();
    else await button(page, 'Skip to result').click();
    await phase(page, nextPhase);
    const before = totals;
    totals = await scores(page);
    assert.equal(totals[1 - seat], before[1 - seat], 'Inactive seat gained points');
    const earned = totals[seat] - before[seat];
    assert.ok(Number.isInteger(earned) && earned >= 0);
    if (linked && seat && turn > 1) assert.equal(earned, 0, 'A short shot drifted into the fort');
    turns.push(earned);
    if (!final) {
      await page.getByText('+' + earned, { exact: true }).waitFor();
      await page.getByText(players[1 - seat] + ' up next', { exact: true }).waitFor();
    }
    if (linked) {
      const link = new URL(await page.getByLabel(final ? 'Result link' : 'Turn link').inputValue());
      assert.equal(link.origin + link.pathname, url.origin + url.pathname);
      assert.match(link.hash, /^#v5-b-[0-9a-n]{6}-/);
      if (hash) assert.ok(link.hash.startsWith(hash + '-'), 'Turn link rewrote earlier moves');
      hash = link.hash;
      const challenge = decodeChallenge(hash);
      assert.equal(challenge?.throws.length, turn + 1);
      const { abilityFrame, ...move } = challenge.throws.at(-1);
      assert.deepEqual(move, { ammo: ['stone', 'iron', 'bomb'][bird], angle, power });
      assert.equal(Number.isInteger(abilityFrame), turn === 1);
      assert.equal(SCENES[challenge.series[round]].name, title);
      await other.goto(link.href);
      await phase(other, nextPhase);
      if (!final) await button(other, /Take your shot/).waitFor();
      assert.deepEqual(await scores(other), totals, 'Guest reconstructed a different score');
      if (turn === 1 || final) await replay(other, nextPhase, before, totals);
    }
    if (final) {
      await scorecard(page, players, titles, turns, totals);
      if (linked) await scorecard(other, players, titles, turns, totals);
      await capture(phone, `${mode}-scorecard`);
    } else {
      await button(other, linked ? /Take your shot/ : 'Pass to ' + players[1 - seat]).click();
    }
  }
  assert.ok(validSeries(titles.map(name => SCENES.findIndex(scene => scene.name === name))));
  if (linked) {
    // Reconstruct all twelve moves from the URL alone after a document reload.
    await phone.reload();
    await phase(phone, 'result');
    await scorecard(phone, players, titles, turns, totals);
    assert.ok(totals[0] > totals[1], 'Expected a decisive match');
    await partner.goto(url.href + hash + '-s35045');
    await partner.getByText(/This turn link is incomplete or invalid/).waitFor();
  } else {
    assert.equal(totals[0], totals[1]);
    await button(phone, 'Play again').tap();
    await phase(phone, 'aim');
    assert.deepEqual(await scores(phone), [0, 0]);
  }
  console.log(`${mode}: ${count} scenes, ${turns.length} turns, ${totals.join(' vs ')}`);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: fallback ? ['--disable-webgl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
let partnerBrowser = browser;
try {
  if (crossBrowser) partnerBrowser = await webkit.launch({ executablePath: webkit.executablePath() });
  const phone = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const desktop = await partnerBrowser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  for (const page of [phone, desktop]) {
    page.setDefaultTimeout(15_000);
    page.on('pageerror', error => errors.push(error.message));
  }
  await duel(phone);
  await duel(phone, desktop);
  assert.deepEqual(errors, []);
  console.log('Lagoon series passed scorecards, flock resets, paired scenes and wind, v5 transfers and read-only replays.');
} finally {
  if (partnerBrowser !== browser) await partnerBrowser.close();
  await browser.close();
}
