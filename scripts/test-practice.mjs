// No account, room or database access. Run with node --import tsx scripts/test-practice.mjs
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { animalCards } from '../src/lib/server/animal-cards.ts';
import { words } from '../src/lib/pairs/cards.ts';

const base = process.env.GAMEHUB_URL || 'http://127.0.0.1:3000';
const dir = process.env.GAMEHUB_SHOTS;
if (dir) await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
  serviceWorkers: 'block',
});
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const button = (name) => page.getByRole('button', { name, exact: true });
async function snap(name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ' overflow');
  if (dir) await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 89, fullPage: true });
}
const games = ['word-vault', 'tidebound', 'animal-guess', 'number-guess', 'bank-shot-bay'];
try {
  await page.goto(base + '/games#solo');
  for (const slug of games)
    await page
      .locator('a[href="/play/' + slug + '"]')
      .first()
      .waitFor();
  await snap('solo-library');
  for (const slug of games) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(slug)) continue;
    await page.goto(base + '/play/' + slug);
    await button('Start practice').waitFor();
    if (slug.endsWith('guess') || slug === 'tidebound') await button('Hard').tap();
    await snap('setup-' + slug);
    await button('Start practice').tap();
    if (slug === 'word-vault') {
      for (let round = 0; round < 3; round++) {
        const input = page.getByLabel('Your word');
        await input.waitFor();
        const buttons = page.locator('[data-length] button');
        const letters = (await buttons.allTextContents()).join('').split('').sort().join('');
        const word = words.find((w) => w.answer.split('').sort().join('') === letters);
        assert.ok(word);
        await button('Clue −1').tap();
        if (!round) await snap('practice-' + slug);
        await input.fill(word.answer);
        await button('Unlock').tap();
        if (round < 2) await button('Next word').tap();
      }
      await page.getByText('15 pts', { exact: true }).first().waitFor();
    } else if (slug === 'tidebound') {
      for (let move = 0; move < 3; move++) {
        const choice = page.locator('[data-cell]:enabled').first();
        await choice.waitFor();
        if (!move) {
          await snap('practice-' + slug);
          await button('Use ferry').tap();
        }
        await choice.tap();
      }
      await page.locator('[data-owner="1"]').nth(3).waitFor();
    } else if (slug.endsWith('guess')) {
      for (let round = 0; round < 3; round++) {
        const input = page.locator('#number-guess');
        await input.waitFor();
        if (!round) await snap('practice-' + slug);
        if (slug === 'animal-guess') {
          const text = await page.locator('[role=status] ol').innerText();
          const animal = animalCards.find((a) => text.includes(a.hints[0]));
          assert.ok(animal);
          await input.fill('unicorn');
          await button('Guess').tap();
          await input.fill(animal.name);
          await button('Guess').tap();
        } else {
          for (let t = 0; t < 11 && (await input.count()); t++) {
            const lo = Number(await input.getAttribute('min')),
              hi = Number(await input.getAttribute('max'));
            await input.fill(String(Math.floor((lo + hi) / 2)));
            await button('Guess').tap();
          }
        }
        if (round < 2) await button('Next round').tap();
      }
    } else {
      for (let round = 0; round < 3; round++) {
        await button('Shoot').waitFor();
        if (!round) await snap('practice-' + slug);
        await button('Shoot').tap();
        await button('Skip replay').tap();
      }
    }
    await button('Play again').waitFor();
    await snap('result-' + slug);
    await button('Play again').tap();
    await button('Play again').waitFor({ state: 'hidden' });
    await button(slug === 'bank-shot-bay' ? 'Exit practice' : 'Change settings').tap();
    await button('Start practice').waitFor();
    console.log('PASS', slug, 'complete, replay, settings');
  }
  assert.deepEqual(errors, []);
} catch (e) {
  console.error('Page', page.url(), (await page.locator('body').innerText()).slice(0, 700), errors);
  await snap('practice-issue');
  throw e;
} finally {
  await browser.close();
}
