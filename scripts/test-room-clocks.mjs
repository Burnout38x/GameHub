import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { fixture } from './qa-room-fixture.mjs';

const { api, open, visit, tap, button, close, pages, snap } = await fixture(2, 3);
try {
  await open('two-minute-challenge');
  await visit(0, 1);
  await button(0, /Start/).waitFor();
  for (const [i, page] of pages.entries()) {
    await page.getByRole('timer').waitFor();
    await page.evaluate(
      (ms) => {
        const now = Date.now.bind(Date);
        Date.now = () => now() + ms;
      },
      (i === 0 ? 1 : -1) * 15 * 60_000,
    );
  }
  await tap(0, /Start/, 'timer');
  await button(1, 'Approve').waitFor();
  await pause(3800);
  const room = (await api(1)).room;
  const remaining = Math.ceil((Date.parse(room.round_state.challengeDeadline) - Date.now()) / 1000);
  const clocks = await Promise.all(
    pages.map(async (page) => Number.parseInt(await page.getByRole('timer').getAttribute('aria-label'), 10)),
  );
  console.log('Two phones with clocks 30 minutes apart', clocks, 'server', remaining);
  await snap('fast-clock', 0);
  await snap('slow-clock', 1);
  assert.ok(
    clocks.every((seconds) => Math.abs(seconds - remaining) <= 2),
    'countdowns must track the server',
  );
  await tap(1, 'Approve', 'answer');
  await tap(0, /Next/, 'advance');
  await tap(1, /Skip challenge/, 'answer');
  await tap(0, /Finish game/, 'advance');
  console.log('PASS both clocks track the same deadline');
} finally {
  await close();
}
