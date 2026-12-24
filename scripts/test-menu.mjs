// GAMEHUB_URL=http://127.0.0.1:3000 node scripts/test-menu.mjs
// Optional GAMEHUB_MENU_USERS points to a local QA fixture array of { cookie }.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.GAMEHUB_URL || 'http://127.0.0.1:3000');
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname);
assert.ok(local || base.origin === 'https://naijagamehub.vercel.app', 'Use a GameHub server.');
const accounts = [['guest', null]];
if (process.env.GAMEHUB_MENU_USERS) {
  assert.ok(local, 'Test accounts may only be used on the local server.');
  const users = JSON.parse(await readFile(process.env.GAMEHUB_MENU_USERS, 'utf8'));
  assert.ok(users[0]?.cookie, 'Missing local test cookie');
  accounts.push(['signed in', users[0].cookie]);
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
const errors = [];

// A visible dropdown can still sit beneath a hero or game canvas. Test the
// browser's pointer targets and scroll only the panel, never the page, to fit.
function inspect(nav) {
  const panel = nav.querySelector('.menu-panel');
  const rect = panel.getBoundingClientRect();
  const issues = [];
  const outside = box => box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1;
  if (outside(rect)) issues.push(`panel outside viewport, ends at ${Math.round(rect.right)}×${Math.round(rect.bottom)}`);
  if (document.documentElement.scrollWidth > innerWidth + 1 || panel.scrollWidth > panel.clientWidth + 1) issues.push('horizontal overflow');
  if (panel.scrollHeight > panel.clientHeight + 1 && !['auto', 'scroll'].includes(getComputedStyle(panel).overflowY)) issues.push('items clipped without scrolling');
  for (const control of nav.querySelectorAll('a, button, summary')) {
    if (!control.getClientRects().length) continue;
    const label = control.getAttribute('href') || control.getAttribute('aria-label') || control.textContent;
    const inside = panel.contains(control);
    if (inside) panel.scrollTop += control.getBoundingClientRect().top - rect.top - 5;
    const box = control.getBoundingClientRect();
    if (box.width < 24 || box.height < 24) issues.push(`${label} target smaller than 24px`);
    if (outside(box) || (inside && (box.top < rect.top - 1 || box.bottom > rect.bottom + 1
        || box.left < rect.left - 1 || box.right > rect.right + 1))) {
      issues.push(`${label} clipped`);
      continue;
    }
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    for (const [px, py] of [[x,y], [box.left + 8,y], [box.right - 8,y], [x,box.top + 8], [x,box.bottom - 8]]) {
      const receiver = document.elementFromPoint(px, py);
      if (!control.contains(receiver)) {
        issues.push(`${label} blocked by ${receiver?.tagName || 'viewport'}`);
        break;
      }
    }
  }
  panel.scrollTop = 0;
  return issues;
}

async function check(page, path, width, height, signedIn) {
  await page.setViewportSize({ width, height });
  const response = await page.goto(new URL(path, base).href, { timeout: 60000 });
  assert.ok(response.ok(), `${path} returned HTTP ${response.status()}`);
  assert.equal(new URL(page.url()).pathname, path);
  const nav = page.locator('body > header nav');
  const trigger = nav.locator('summary');
  const panel = nav.locator('.menu-panel');
  await trigger.tap();
  await panel.waitFor();
  const links = ['/rooms/join', '/leaderboard', '/themes', '/report'];
  if (width <= 600) links.push('/games', '/rooms');
  if (signedIn) links.push('/friends', '/profile');
  for (const href of links) assert.ok(await panel.locator(`a[href="${href}"]`).isVisible(), `missing ${href}`);
  assert.equal(await panel.getByRole('button', { name: 'Sign out' }).isVisible(), signedIn);
  assert.equal(await nav.getByRole('link', { name: 'Log in' }).isVisible(), !signedIn);
  assert.deepEqual(await nav.evaluate(inspect), []);

  await page.touchscreen.tap(4, 6); // Empty margin outside the dropdown.
  await panel.waitFor({ state: 'hidden' });
  await trigger.press('Enter');
  await panel.waitFor();
  await page.keyboard.press('Tab');
  assert.ok(await panel.evaluate(el => el.contains(document.activeElement)), 'Tab missed the open menu');
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  assert.ok(await trigger.evaluate(el => document.activeElement === el), 'Escape lost menu focus');

  await trigger.tap();
  const target = path === '/' && width <= 600 ? '/games' : '/themes';
  await panel.locator(`a[href="${target}"]`).tap();
  await page.waitForURL(url => url.pathname === target, { timeout: 30000 });
  await panel.waitFor({ state: 'hidden' });
}

try {
  for (const [role, cookie] of accounts) {
    const page = await browser.newPage({ isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    if (cookie) await page.context().addCookies([cookie]);
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error.message));
    for (const [width, height] of [[320, 568], [568, 320], [390, 844], [1024, 768]]) {
      for (const path of ['/', '/games', '/games/local/lagoon-launch', '/games/local/eko-circuit']) {
        const label = `${role} ${width}×${height} ${path}`;
        try {
          await check(page, path, width, height, !!cookie);
          console.log('PASS', label);
        } catch (error) {
          errors.push(`${label}: ${error.message}`);
        }
      }
    }
    await page.close();
  }
  assert.equal(errors.length, 0, errors.join('\n'));
} finally {
  await browser.close();
}
