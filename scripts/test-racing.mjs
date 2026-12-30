// Two isolated browsers, using only the public game and its challenge link.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = process.env.GAMEHUB_URL || 'http://127.0.0.1:3000';
const url = new URL('/games/local/eko-circuit', base).href;
const shots = process.env.GAMEHUB_SHOTS;
const canvasOnly = process.env.GAMEHUB_CANVAS === '1';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: canvasOnly ? ['--disable-webgl'] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
const errors = [];
async function shot(page, label) {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: shots + '/' + label + '.jpg', fullPage: !(await page.locator('dialog[open]').count()), quality: 92 });
}
const btn = (page, name) => page.getByRole('button', { name });
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.getByRole('link', { name: /Pass & play/i }).click();
  await page.waitForURL(url + '?mode=local');
  await btn(page, 'Start sprint').waitFor();
  await shot(page, 'grid');
  await btn(page, 'Start sprint').tap();
  await page.getByText('Turn your phone sideways').waitFor();
  await page.locator('dialog[data-renderer="'+(canvasOnly?'canvas':'3d')+'"]').waitFor();
  assert.equal(await page.locator('dialog[open]').getAttribute('data-circuit'),'4');
  await shot(page, 'portrait');
  await page.setViewportSize({ width: 568, height: 320 });
  await btn(page, 'Start countdown').tap();
  await page.getByText('GO!', { exact: true }).waitFor();
  await btn(page, 'Leave race').waitFor();
  assert.equal(await page.locator('dialog canvas[aria-hidden="true"]').isVisible(),!canvasOnly);
  const box = await btn(page, 'Steer right').boundingBox();
  const nitro = await btn(page, 'Nitro').boundingBox();
  assert.ok(box.width >= 44 && nitro.x + nitro.width <= 568);
  const cdp = await page.context().newCDPSession(page);
  const touchPoints = [box, nitro].map((b, id) => ({ id, x: b.x + b.width / 2, y: b.y + b.height / 2 }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
  await page.getByText('ACTIVE', { exact: true }).waitFor();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1000);
  await shot(page, 'sprint');
  await btn(page, 'Pause race').tap();
  await btn(page, 'Resume race').waitFor();
  const clock = page.locator('dialog progress');
  const mark = await clock.getAttribute('value');
  await page.waitForTimeout(250);
  assert.equal(await clock.getAttribute('value'), mark);
  await btn(page, 'Resume race').tap();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByText('Turn your phone sideways').waitFor();
  await page.setViewportSize({ width: 844, height: 390 });
  await btn(page, 'Resume race').tap();
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(520);
  await page.keyboard.up('ArrowRight');
  await shot(page, 'bend');
  const link = page.getByLabel('Race link');
  if(!canvasOnly) {
    await btn(page, 'Use bumper camera').tap();
    await btn(page, 'Use chase camera').waitFor();
    await page.waitForTimeout(650);
    await shot(page, 'bumper');
    await page.keyboard.press('c');
    await btn(page, 'Use bumper camera').waitFor();
  }
  for (const marker of [300, 900, 1500, 2100, 2700, 3300, 3900, 4500]) {
    await page.waitForFunction(m=> {
      const progress = document.querySelector('dialog progress');
      return (progress && progress.value >= m) || !!document.querySelector('dialog h2,input[aria-label="Race link"]');
    }, marker, { timeout:40000 });
    if (await page.locator('dialog h2').count()) {
      await shot(page,'unexpected-stop');
      assert.fail('Unexpected pause before '+marker+' m at '+await clock.getAttribute('value'));
    }
    console.log('Crossed '+marker+' metres.');
    if (marker===300) {
      await shot(page,'turn');
      await page.getByLabel('Boost pads').waitFor();
      assert.match(await page.getByLabel('Boost pads').innerText(),/^\d+\/14$/);
    }
  }
  await link.waitFor({ timeout: 26000 });
  const href = await link.inputValue();
  assert.match(href, /#eko4-/);
  await page.getByText('Best streak', {exact:false}).waitFor();
  const time = await page.locator('main b').first().innerText();
  await shot(page, 'result');
  await btn(page, 'Pass to the next driver').tap();
  await page.getByText('Last run', { exact: true }).waitFor();
  await btn(page, 'Pause race').tap();
  await btn(page, 'Back to grid').tap();
  await btn(page, 'Change game mode').tap();
  await page.getByRole('link', { name: /Single player/i }).click();
  await page.waitForURL(url + '?mode=solo');
  await btn(page, 'Chase your best').waitFor();
  await btn(page, 'Pro').tap();
  assert.equal(await btn(page, 'Pro').getAttribute('aria-pressed'),'true');
  await btn(page, 'Start sprint').tap();
  await page.getByText('/ 6', { exact: true }).waitFor();
  await btn(page, 'Leave race').tap();
  await btn(page, 'Start sprint').waitFor();
  const friend = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  friend.on('pageerror', error => errors.push(error.message));
  await friend.goto(href);
  await btn(friend, 'Race a friend · ' + time).click();
  await friend.getByText('Friend', { exact: true }).waitFor();
  await friend.getByText('GO!', { exact: true }).waitFor();
  await friend.waitForTimeout(1750);
  await shot(friend, 'friend');
  await friend.keyboard.press('p');
  await btn(friend, 'Back to grid').click();
  await friend.goto(url + '#eko1-bad');
  await friend.getByText(/challenge is incomplete/).waitFor();
  assert.deepEqual(errors, []);
  console.log('Eko Circuit passed portrait, rotation, simultaneous touch, keyboard, pause, finish, best, handoff and cross-browser replay at', time);
} finally { await browser.close(); }
