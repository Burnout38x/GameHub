// Public solo games. No account required.
import { chromium } from 'playwright-core';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const base = process.env.GAMEHUB_URL || 'http://127.0.0.1:3000';
const dest = process.env.GAMEHUB_SHOTS;
if (dest) await mkdir(dest, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--disable-webgl'] });
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
  serviceWorkers: 'block',
});
page.setDefaultTimeout(25000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const btn = (name) => page.getByRole('button', { name });
async function shot(name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ' overflow');
  if (dest) await page.screenshot({ path: dest + '/' + name + '.jpg', quality: 85, fullPage: true });
}
async function whot() {
  await page.goto(base + '/play/whot');
  await btn(/One hand/).tap();
  await btn(/Deal me in/).tap();
  const hand = page.getByRole('group', { name: /Your hand/ });
  await hand.waitFor();
  await shot('whot-solo');
  const call = page.getByRole('dialog', { name: /I need/ });
  const end = page.locator('[aria-labelledby="whot-hand-title"]');
  const playable = hand.getByRole('button', { name: /playable/ }).first();
  const draw = btn(/^Go to market/);
  const stop = Date.now() + 300000;
  while (Date.now() < stop && !(await end.isVisible())) {
    if (await call.isVisible()) await call.getByRole('button', { name: /Circle/ }).tap();
    else if (await playable.isVisible()) await playable.tap();
    else if ((await draw.isVisible()) && (await draw.isEnabled())) await draw.tap();
    await wait(220);
  }
  await end.waitFor();
  await shot('whot-solo-result');
  console.log('PASS Whot solo', (await end.innerText()).slice(0, 85));
}
async function fortress() {
  await page.goto(base + '/play/fortress-feud');
  await page.getByRole('heading', { name: 'Quick battle vs the Machine' }).waitFor();
  await btn(/^Machine King Rarely misses$/).tap();
  await btn(/To battle/).tap();
  await page.getByRole('application', { name: 'Fortress Feud siege' }).waitFor();
  await shot('solo-fortress');
  const end = page.getByRole('dialog', { name: /Defeat|Victory|Stalemate/ });
  const skip = btn('Skip to the result');
  const fire = btn(/Launch/);
  const stop = Date.now() + 360000;
  while (Date.now() < stop && !(await end.isVisible())) {
    if (await skip.isVisible()) await skip.tap({ timeout: 1500 }).catch(() => {});
    else if ((await fire.isVisible()) && (await fire.isEnabled())) await fire.tap({ timeout: 2500 }).catch(() => {});
    await wait(320);
  }
  await end.waitFor();
  await shot('solo-fortress-result');
  await btn(/Back to the war room/).tap();
  await page.getByRole('heading', { name: 'Fortress Feud', level: 1 }).waitFor();
  console.log('PASS Fortress solo, Machine replies, battle result and exit');
}
async function circuit() {
  await page.setViewportSize({ width: 812, height: 375 });
  await page.goto(base + '/games/local/eko-circuit?mode=solo');
  await btn('Start sprint').waitFor();
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 20000);
  await btn('Start sprint').tap();
  await page.locator('dialog[data-renderer=canvas]').waitFor();
  const link = page.getByLabel('Race link');
  for (let i = 0; i < 42 && !(await link.count()); i++) {
    if (i === 1) await page.keyboard.down('Space');
    if (i === 2) await page.keyboard.up('Space');
    for (let j = 0; j < 10; j++) await page.clock.fastForward(500);
    if (i === 3) await shot('solo-circuit');
  }
  await link.waitFor();
  await page.getByText(/Six-car sprint/).waitFor();
  assert.match(await page.locator('main').innerText(), /[1-6] \/ 6/);
  await shot('solo-circuit-result');
  await btn('Back to grid').tap();
  await btn('Chase your best').waitFor();
  console.log('PASS solo Eko Circuit, five rivals, finish placement and personal best');
}
try {
  if (!process.argv[2] || process.argv[2] === 'whot') await whot();
  if (!process.argv[2] || process.argv[2] === 'fortress-feud') await fortress();
  if (!process.argv[2] || process.argv[2] === 'eko-circuit') await circuit();
  assert.deepEqual(errors, []);
} catch (e) {
  console.log((await page.locator('body').innerText()).slice(-530));
  throw e;
} finally {
  await browser.close();
}
