import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright-core';

const app = new URL(process.env.QA_APP_URL || 'http://127.0.0.1:3000');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(app.hostname), 'Use a local test server');
const output = process.env.QA_OUTPUT_DIR || '.forge';
const screenshots = join(output, 'screenshots');
mkdirSync(screenshots, { recursive: true });
const checks = [];
const errors = [];
const widths = [320, 375, 717, 820, 1440];
const engines = [[chromium, process.env.QA_CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)]];
if (process.env.QA_WEBKIT_PATH || existsSync(webkit.executablePath())) engines.push([webkit, process.env.QA_WEBKIT_PATH]);

for (const [type, executablePath] of engines) {
  const engine = type.name();
  const browser = await type.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push({ engine, message: error.message }));
    const button = name => page.getByRole('button', { name });
    const plot = index => page.locator('[data-pocket-cell="' + index + '"]');
    const build = button(/^Build .* ·/);
    const mark = (check, options = {}) => checks.push({ engine, check, ...options, passed: true });
    const checkWidth = async (width, height = 812) => {
      await page.setViewportSize({ width, height });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.equal(overflow, 0, 'Horizontal overflow at ' + width);
    };
    const finish = async first => {
      for (let i = first; i < 20; i++) {
        await plot(i).click();
        await build.click();
      }
      await page.getByText('20/20 built', { exact: true }).waitFor();
    };

    await page.goto(new URL('/play/pocket-paradise', app).href);
    await button(/Build my neighborhood/).click();
    await plot(0).click();
    assert.ok(await build.isEnabled());
    await button('Cancel').click();
    assert.ok(await button('Choose a plot above').isDisabled());
    await plot(0).click();
    await build.click();
    await page.reload();
    await page.getByText('1/20 built', { exact: true }).waitFor();
    mark('save, resume, preview and cancel');

    await plot(1).click();
    for (const width of widths) {
      await checkWidth(width);
      await build.scrollIntoViewIfNeeded();
      const box = await build.boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height <= 813, 'Build control unreachable');
      mark('reachable preview controls', { width });
      if (width === 375 && type === chromium) await page.screenshot({ path: join(screenshots, 'pocket-dimensional-preview.png') });
    }
    await button('Cancel').click();
    await finish(1);
    await page.getByText(/Sign in to save this game/).waitFor();
    const download = page.waitForEvent('download');
    await button(/Keep my .*postcard/).click();
    assert.match((await download).suggestedFilename(), /\.svg$/);
    mark('20-turn guest completion and postcard');
    await button('Miniatures').click();
    await page.reload();
    await button('Flat pieces').waitFor();
    mark('flat preference survives reload');

    for (const theme of ['dark', 'light', 'arcade', 'ocean']) {
      await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
      for (const width of widths) {
        await checkWidth(width, width === 717 ? 512 : 900);
        mark('no horizontal overflow', { theme, width });
        if (type === chromium && width === 375) await page.screenshot({ path: join(screenshots, 'pocket-' + theme + '.png'), fullPage: true });
      }
    }
    await page.getByText('Grow a different neighborhood', { exact: true }).click();
    await button('Practice').click();
    await plot(5).click();
    await build.click();
    await button('Undo last build').click();
    await page.getByText('0/20 built', { exact: true }).waitFor();
    await finish(0);
    await page.getByText(/Practice stays on this device/).waitFor();
    await button('Retry this exact challenge').click();
    await page.getByText('0/20 built', { exact: true }).waitFor();
    mark('practice undo, completion and retry');
  } finally {
    await browser.close();
  }
}
writeFileSync(join(output, 'pocket-browser.json'), JSON.stringify({ checks, errors }, null, 2));
console.log(JSON.stringify({ engines: engines.map(([engine]) => engine.name()), checks: checks.length, errors }));
assert.deepEqual(errors, []);
