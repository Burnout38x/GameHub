import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
const root = process.env.GAMEHUB_URL || 'http://127.0.0.1:3000';
const shots = process.env.GAMEHUB_SHOTS;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const errors = [];
if (shots) await mkdir(shots, { recursive: true });
try {
  const p = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const btn = (name) => p.getByRole('button', { name });
  const snap = async (tag) => {
    if (shots) await p.screenshot({ path: shots + '/' + tag + '.jpg', quality: 93 });
  };
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.stack?.slice(0, 500));
  });
  await p.goto(root + '/games/local/lagoon-launch?mode=solo');
  await btn(/The Jetty/).tap();
  await btn('Start game').tap();
  await p.locator('[data-renderer="3d"]').waitFor();
  await btn('Inspect pig towers').tap();
  await p.waitForTimeout(1300);
  await p.touchscreen.tap(421, 211);
  await p.locator('[data-marked=true]').waitFor({ timeout: 6000 });
  await snap('marked');
  await btn('Aim here').tap();
  await p.waitForTimeout(1000);
  await snap('overview');
  for (const [name, skill] of [
    ['Kingfisher', 'Reef dive'],
    ['Hornbill', 'Gust'],
    ['Sunbird', 'Sun flare'],
  ]) {
    await btn(new RegExp('^' + name)).tap();
    await p.getByRole('application', { name: /^Slingshot/ }).press('Enter');
    await btn('Use ' + skill).waitFor();
    await p.touchscreen.tap(300, 147);
    await p.getByText(skill + ' activated').waitFor({ timeout: 7500 });
    await snap(name);
    await btn('Skip to result').tap();
    if (name === 'Kingfisher') {
      await btn('Retry shot').tap();
      await p.waitForTimeout(500);
      await snap('retry');
      assert.equal(await p.getByLabel('Scoreboard').locator('strong').first().innerText(), '0');
      assert.equal(await btn(/^Kingfisher/).isDisabled(), false);
      await p.getByRole('application', { name: /^Slingshot/ }).press('Enter');
      await btn('Skip to result').tap();
    }
    assert.equal(await btn('Retry shot').count(), 0);
    if (name !== 'Sunbird') await btn('Next shot').tap();
  }
  await p.getByLabel('Match scorecard').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS target marking, solo retry, three powers and final scorecard');
} finally {
  await browser.close();
}
