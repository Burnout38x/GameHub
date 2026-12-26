// Visit all 15 forts via real, scoreless turn links. Set GAMEHUB_SHOTS to
// capture both the view from the launcher and the zoomed inspection view.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { tsImport } from 'tsx/esm/api';

const { encodeChallenge } = await tsImport('../src/lib/lagoon/challenge.ts', import.meta.url);
const { SCENES } = await tsImport('../src/lib/lagoon/series.ts', import.meta.url);
const url = new URL('/games/local/lagoon-launch?mode=local', process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
const dir = process.env.GAMEHUB_SHOTS;
if (dir) await mkdir(dir, { recursive: true });
const fallback = process.env.GAMEHUB_NO_GL === '1';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: fallback ? ['--disable-webgl'] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
    serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', { name });
  const capture = async name => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    if (dir) await page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' });
  };
  await page.goto(url.href, { timeout: 60000 });
  await button(/^Start duel/).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const seen = new Set();
  for (const series of [[0,10,14,15,19,23], [3,11,12,16,20,21], [6,9,13,17,18,22]]) {
    const challenge = { course: SCENES[series[0]].course, series, throws: [] };
    for (const [i,id] of series.entries()) {
      url.hash = encodeChallenge(challenge);
      await page.goto(url.href);
      if (i) await button(/^Take your shot/).tap();
      const stage = page.locator(`[data-phase=aim] [data-renderer="${fallback ? 'illustrated' : '3d'}"]`);
      await stage.waitFor();
      const title = SCENES[id].name;
      await page.getByLabel('Scoreboard').getByText(title, { exact:true }).waitFor();
      const pigs = [3,4,4,5,5,6][i];
      const app = stage.getByRole('application', { name: new RegExp(pigs+' sailor pigs') });
      await app.waitFor();
      assert.deepEqual(await page.getByLabel('Scoreboard').locator('strong').allTextContents(), ['0','0']);
      await capture('aim-'+id);
      await button('Inspect pig towers').tap();
      await stage.locator('[aria-label^="Tower view"]').waitFor();
      await capture('inspect-'+id);
      await button('Return to the slingshot').tap();
      assert.equal(await stage.getAttribute('data-inspect'), 'false');
      console.log('PASS', id, title, pigs, 'pigs');
      if (i) seen.add(id);
      const move = { ammo: ['stone','iron','bomb'][i%3], angle:85, power:0 };
      challenge.throws.push(move, move);
    }
  }
  assert.equal(seen.size,15);
  // The final, timed airburst clears the citadel. Restore both players from
  // a fresh single-course link, cancel once, then check the scores agree.
  const shots = [
    { ammo: 'iron', angle: 9, power: .80 },
    { ammo: 'stone', angle: 33, power: .65 },
    { ammo: 'bomb', angle: 67, power: .69, abilityFrame: 123 },
  ];
  url.hash = encodeChallenge({ course: 'spire', fortified: true, throws: shots.flatMap(s => [s,s]) });
  await page.goto(url.href);
  await button('Cancel').tap();
  await button(/^Start duel/).waitFor();
  await page.goto(url.href);
  await page.getByText('A draw!', { exact: true }).waitFor();
  const rows = await page.locator('tbody tr').evaluateAll(rows => rows.map(row =>
    Array.from(row.cells).slice(1).map(cell => Number(cell.textContent))));
  assert.deepEqual(rows, [[793,793],[454,454],[623,623]], 'Browser scoring must match the server on every shot');
  assert.deepEqual(await page.locator('tfoot td').allTextContents(), ['1870','1870']);
  await capture('spire-finish');
  console.log('PASS Spire restore, cancellation and paired three-shot clear');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
