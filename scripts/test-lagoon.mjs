// Runs entirely in two isolated guest browsers. No credentials or writes to GameHub.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.GAMEHUB_URL || 'http://127.0.0.1:3000';
const url = new URL('/games/local/lagoon-launch?mode=local', base).href;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--disable-webgl'] });
const errors = [];

async function open(width) {
  const page = await browser.newPage({
    viewport: { width, height: 850 }, isMobile: width < 600, hasTouch: width < 600, reducedMotion: 'reduce',
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  return page;
}

const button = (page, name) => page.getByRole('button', { name });

try {
  const phone = await open(320);
  const desktop = await open(1280);
  await button(phone, /The Jetty/).click();
  await button(phone, 'Play by link').click();
  await button(phone, 'Start duel').click();
  let link;
  for (let i = 0; i < 6; i++) {
    const player = i % 2 === 0 ? phone : desktop;
    if (link) {
      await player.goto(link);
      await button(player, 'Take your shot').click();
    }
    if (i === 1) await button(player, /Burst/).click();
    if (i === 4) await player.getByRole('application', { name: /^Slingshot/ }).press('ArrowUp');
    await player.getByRole('application', { name: /^Slingshot/ }).press('Enter');
    link = await player.getByLabel(i === 5 ? 'Result link' : 'Turn link').inputValue();
    assert.equal(new URL(link).hash.split('-').length, i + 3);
    assert.equal(await player.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  }
  await phone.goto(link);
  await button(phone, 'Play again').waitFor();
  const scores = page => page.getByLabel('Scoreboard').textContent();
  assert.equal(await scores(phone), await scores(desktop));
  assert.equal(await phone.locator('main h1').innerText(), await desktop.locator('main h1').innerText());
  const winner = await phone.locator('[aria-label="Scoreboard"] [data-active=true] span').innerText();
  assert.equal(await phone.locator('main h1').innerText(), winner + ' wins!');
  await phone.goto(url + '#v1-bad');
  await phone.getByText(/This turn link is incomplete/).waitFor();
  await button(phone, /The Arches/).click();
  await button(phone, 'Pass & play').click();
  await phone.getByLabel('Player 1').fill('Fola');
  await phone.getByLabel('Player 2').fill('Tobi');
  await button(phone, 'Start duel').click();
  for (let i = 0; i < 6; i++) {
    await phone.getByRole('application', { name: /^Slingshot/ }).press('Enter');
    if (i < 5) await button(phone, /Pass to/).click();
  }
  await phone.getByText('A draw!', { exact: true }).waitFor();
  assert.equal(await phone.locator('[aria-label="Scoreboard"] [data-active=true]').count(), 0);
  await button(phone, 'Watch shot').click();
  await button(phone, 'Skip replay').click();
  await button(phone, 'Play again').click();
  await phone.getByText('Fola to launch').waitFor();
  await desktop.goto(url + '#v2-b-s-s39039');
  await button(desktop, 'Take your shot').click();
  await desktop.getByText('Tailwind → 1.0 m/s²').waitFor();
  await desktop.getByRole('application', { name: /^Slingshot/ }).press('ArrowUp');
  await desktop.getByText('40° · ←→ 39%').waitFor();
  await desktop.getByRole('application', { name: /^Slingshot/ }).press('ArrowDown');
  await desktop.getByRole('application', { name: /^Slingshot/ }).press('Enter');
  const second = await desktop.getByLabel('Turn link').inputValue();
  assert.equal(new URL(second).hash, '#v2-b-s-s39039-s39039');
  await phone.goto(second);
  await button(phone, 'Take your shot').click();
  await phone.getByText('← Headwind 1.5 m/s²').waitFor();
  assert.deepEqual(errors, []);
  console.log('Lagoon Launch passed two-browser and shared-device duels, replay, draw, rematch, paired wind and invalid links.');
} finally {
  await browser.close();
}
