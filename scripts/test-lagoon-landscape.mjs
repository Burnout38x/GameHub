// GAMEHUB_URL=http://127.0.0.1:3000 node scripts/test-lagoon-landscape.mjs
// Fresh guest sessions only. No accounts, online rooms, or shared links.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const url = new URL('/games/local/lagoon-launch?mode=local', process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
const failures = [];

// A scene can keep reporting three pigs after the first rebuild accidentally
// detaches their meshes. Check the stage itself, away from the HUD's pig icon.
async function checkPigs(stage) {
  const { data, info: { width, height } } = await sharp(await stage.screenshot({ scale: 'css' }))
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let pink = 0;
  for (let y = Math.floor(height * .12); y < height * .95; y++) {
    for (let x = Math.floor(width * .15); x < width * .85; x++) {
      const i = (y * width + x) * 3;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r > 160 && g > 57 && b > 70 && r - g > 40 && b >= g * .94 && b < g * 1.42) pink++;
    }
  }
  assert.ok(pink > width * height * .0007, `Missing piglets in tower view (${pink} pink pixels)`);
}

// Check before tapping. Playwright's automatic scrolling can otherwise hide a
// control below the viewport or one clipped by an intermediate container.
function inspect(duel) {
  const issues = [];
  const bounds = box => box.left >= -1 && box.top >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1;
  if (document.documentElement.scrollWidth > innerWidth + 1 || duel.scrollWidth > duel.clientWidth + 1) {
    issues.push('Horizontal overflow');
  }
  const scoreboard = duel.querySelector('[aria-label="Scoreboard"]');
  for (const points of scoreboard.querySelectorAll('strong')) {
    const box = points.getBoundingClientRect();
    if (box.height > parseFloat(getComputedStyle(points).fontSize) * 1.8 || box.bottom > Math.max(62,innerHeight*.2) || box.bottom > scoreboard.getBoundingClientRect().bottom) {
      issues.push('Score wraps or clips outside the top HUD');
    }
  }
  for (const el of duel.querySelectorAll('button, a, input, [aria-label="Scoreboard"], [data-renderer]')) {
    if (!el.getClientRects().length) continue;
    const label = el.getAttribute('aria-label') || el.getAttribute('data-renderer') || el.innerText;
    const r = el.getBoundingClientRect();
    if (!bounds(r)) issues.push(`${label} outside viewport at ${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)}`);
    if (!el.matches('button, a, input')) continue;
    if (r.width < 24 || r.height < 24) issues.push(`${label} target is ${r.width}×${r.height}`);
    if (el.disabled) continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    for (const [u, v] of [[x,y], [r.left+8,y], [r.right-8,y], [x,r.top+8], [x,r.bottom-8]]) {
      const hit = document.elementFromPoint(u, v);
      if (!el.contains(hit)) {
        issues.push(`${label} blocked by ${hit?.tagName || 'viewport'}`);
        break;
      }
    }
  }
  return issues;
}

async function check(page, renderer, width, height, mobile) {
  const button = name => page.getByRole('button', { name });
  const activate = locator => mobile ? locator.tap() : locator.click();
  const stage = page.locator('[data-renderer]');
  const image = stage.getByRole('application', { name: /3 sailor pigs/i });
  const duel = page.locator('[data-phase]');
  async function checkPhase(phase) {
    await page.locator(`[data-phase="${phase}"]`).waitFor();
    // CSS transitions can still be in flight when the DOM changes phase.
    // Wait for layout to settle without scrolling a failing target into view.
    const deadline = Date.now() + 2000;
    let issues;
    do {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
      issues = await duel.evaluate(inspect);
    } while (issues.length && Date.now() < deadline);
    assert.equal(await stage.getAttribute('data-renderer'), renderer);
    assert.deepEqual(issues, [], `${phase} layout`);
  }

  const response = await page.goto(url.href, { timeout: 60000 });
  assert.ok(response?.ok(), `HTTP ${response?.status()}`);
  assert.equal(new URL(page.url()).pathname, url.pathname);
  await activate(button(/^The Arches/));
  await activate(button(/^Sea breeze/));
  if (mobile) await page.getByPlaceholder('Coral').fill('Oluwafunmilayomi');
  await activate(button(/^Start duel/));
  await page.locator('[data-phase="aim"]').waitFor();
  await page.locator(`[data-renderer="${renderer}"]`).waitFor({ timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await stage.locator('canvas').evaluate(el => !!el.getContext('webgl2')), renderer === '3d');
  if (mobile) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => matchMedia('(orientation: landscape)').matches);
  }
  await checkPhase('aim');
  assert.match(await page.getByLabel('Scoreboard').innerText(), /The Arches/i);
  await image.waitFor();
  const kingfisher = button(/^Kingfisher/);
  const hornbill = button(/^Hornbill/);
  const sunbird = button(/^Sunbird/);
  assert.equal(await page.getByRole('slider').count(), 0);
  assert.equal(await kingfisher.getAttribute('aria-pressed'), 'true');
  await activate(sunbird);
  assert.equal(await sunbird.getAttribute('aria-pressed'), 'true');
  await activate(hornbill);
  assert.equal(await hornbill.getAttribute('aria-pressed'), 'true');
  assert.equal(await sunbird.getAttribute('aria-pressed'), 'false');
  await image.press('ArrowUp');
  await image.press('ArrowRight');
  await page.getByText('40° · ←→ 40%').waitFor();
  await image.press('Escape');
  assert.equal(await stage.getAttribute('data-pulling'), 'false');
  const wide = await image.getAttribute('viewBox');
  await activate(button('Inspect pig towers'));
  const back = button('Return to the slingshot');
  await back.waitFor();
  assert.equal(await back.getAttribute('aria-pressed'), 'true');
  if (renderer === 'illustrated') assert.notEqual(await image.getAttribute('viewBox'), wide);
  await checkPhase('aim');
  if (renderer === '3d') await checkPigs(stage);
  await activate(back);
  assert.equal(await button('Inspect pig towers').getAttribute('aria-pressed'), 'false');
  assert.equal(await image.getAttribute('viewBox'), wide);
  assert.equal(await hornbill.getAttribute('aria-pressed'), 'true');

  const x = Math.round(width * .21), y = Math.round(height * .55);
  const pull = async () => {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-43,y+25,{steps:3});
    await page.locator('[data-pulling=true]').waitFor();
  };
  await pull();
  await page.mouse.move(x,y);
  await page.mouse.up();
  await checkPhase('aim');
  assert.equal(await stage.getAttribute('data-pulling'), 'false');
  await pull();
  await page.mouse.up();
  await checkPhase('handoff');
  await activate(button(/^Pass to Teal/));
  await checkPhase('aim');
  assert.equal(await kingfisher.getAttribute('aria-pressed'), 'true');
  await activate(button('Exit duel'));
  await activate(button('Keep playing'));
  await checkPhase('aim');
  await activate(button('Exit duel'));
  await activate(button('Leave duel'));
  await button(/^Start duel/).waitFor();
  assert.equal(await duel.count(), 0);
}

for (const renderer of ['3d', 'illustrated']) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: renderer === '3d' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-webgl'],
  });
  try {
    for (const [width, height, mobile] of [[568, 320, true], [812, 375, true], [1366, 900, false]]) {
      // Keep normal entry animation in the rotation matrix. A transformed
      // ancestor can unexpectedly contain the otherwise fixed game layer.
      const reducedMotion = width === 812 ? 'no-preference' : 'reduce';
      const label = `${renderer} ${width}×${height} ${reducedMotion}`;
      const page = await browser.newPage({
        viewport: mobile ? { width: height, height: width } : { width, height },
        isMobile: mobile, hasTouch: mobile, reducedMotion,
      });
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => failures.push(`${label}: ${error.message}`));
      try {
        await check(page, renderer, width, height, mobile);
        console.log('PASS', label);
      } catch (error) {
        console.error('FAIL', label, error.message);
        failures.push(`${label}: ${error.message}`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
assert.equal(failures.length, 0, failures.join('\n'));
