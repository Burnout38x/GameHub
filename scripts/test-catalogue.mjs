// Public, read-only catalogue check. No login or creation of rooms.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const base = process.env.GAMEHUB_URL || 'http://127.0.0.1:3000';
const dir = process.env.GAMEHUB_SHOTS;
if (dir) await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
try {
  for (const width of [320, 1366]) {
    const p = await browser.newPage({
      viewport: { width, height: 820 },
      isMobile: width < 600,
      hasTouch: width < 600,
      serviceWorkers: 'block',
    });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base + '/games', { waitUntil: 'domcontentloaded' });
    const cards = p.locator('article.library-card');
    await cards.nth(31).waitFor();
    assert.equal(await cards.count(), 32);
    const feature = p.locator('section.whot-feature');
    assert.equal(await feature.count(), 1);
    assert.equal(await feature.locator('h2').innerText(), 'Whot!');
    assert.ok(
      await feature.locator('img').evaluate(async (el) => {
        await el.decode();
        return el.naturalWidth > 0;
      }),
    );
    if (width === 320) {
      const menu = p.locator('details.site-menu');
      await menu.locator('summary').click();
      const links = menu.locator('.menu-panel a:visible');
      assert.ok(await links.count());
      for (const link of await links.all()) {
        await link.scrollIntoViewIfNeeded();
        const hit = await link.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        });
        assert.ok(hit, 'Menu link obscured: ' + (await link.innerText()));
      }
      if (dir) await p.screenshot({ path: dir + '/mobile-menu.jpg' });
      await menu.locator('summary').press('Escape');
      assert.equal(await menu.getAttribute('open'), null);
    }
    const launch = await p
      .locator('.library-actions a, .whot-links a')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    assert.equal(new Set(launch).size, launch.length);
    const roomLinks = launch.filter((s) => s.startsWith('/rooms/new?game='));
    assert.equal(roomLinks.length, 32);
    assert.equal(launch.filter((s) => s.startsWith('/games/local/') && !s.includes('mode=solo')).length, 13);
    assert.equal(launch.filter((s) => s.startsWith('/play/') || s.includes('mode=solo')).length, 10);
    for (const card of await cards.all()) {
      const info = card.locator('button.library-info');
      await info.click();
      await card.locator('.library-details:visible').waitFor();
      const name = await card.locator('h3').innerText();
      assert.ok(
        await card.locator('img').evaluate(async (el) => {
          await el.decode();
          return el.naturalWidth > 0;
        }),
        name + ' image',
      );
      assert.ok(
        await card.locator('a').evaluateAll((links) =>
          links.every((a) => {
            const r = a.getBoundingClientRect();
            return r.left >= -1 && r.right <= innerWidth + 1 && r.width > 5 && r.height >= 32;
          }),
        ),
        name + ' controls',
      );
      if (
        process.argv.includes('--check-copy') &&
        (await card.locator('a[href*="game=truth-or-dare"],a[href*="game=two-minute-challenge"]').count())
      ) {
        assert.match(await card.locator('.library-summary').innerText(), /other players/i);
      }
      await info.click();
    }
    assert.deepEqual(errors, []);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    console.log(
      'PASS',
      width,
      '33 covers, 32 detail panels and featured Whot, 32 rooms, 13 pass & play and 10 solo links',
    );
    await p.close();
  }
} finally {
  await browser.close();
}
