// Run with node --import tsx on a local server. All turns go through the app's authenticated endpoints.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { fixture } from './qa-room-fixture.mjs';
import { marketDestinations, applyMarketDay, marketOutcome } from '../src/lib/market-day.ts';
import { cardById, canPlay } from '../src/lib/whot/cards.ts';
import { planAiShot } from '../src/lib/fortress/ai.ts';
import { activePlayer, activePlayerIndex } from '../src/lib/fortress/match.ts';
import { settleSiege } from '../src/lib/fortress/online.ts';

const { api, open, visit, button, id, seat, tap, snap, close, pages, result } = await fixture(2, 8);

async function market() {
  const start = await open('market-day');
  await visit(0, 1);
  await button(0, /Move to/)
    .first()
    .waitFor();
  await snap('market-start');
  await api(
    1,
    '/market',
    { type: 'move', destination: marketDestinations(start.room.round_state)[0], expectedVersion: 0 },
    409,
  );
  await tap(0, button(0, /Move to/).first(), 'market');
  await tap(0, /Buy this/, 'market');
  await pages[0].locator('summary').filter({ hasText: 'Offer a trade' }).tap();
  await pages[0].getByRole('group', { name: 'You give' }).getByLabel('Coins').fill('1');
  await pages[0].getByRole('group', { name: 'You receive' }).getByLabel('Supplies').fill('1');
  await tap(0, /Send this offer/, 'market');
  await button(1, /Accept trade/).waitFor();
  await snap('market-trade', 1);
  await tap(1, /Accept trade/, 'market');
  let current = (await api(1)).room.round_state;
  assert.deepEqual(
    current.players.map((p) => p.supplies),
    [3, 1],
  );
  const firstTurn = current.version;
  for (let i = 0; i < 75 && current.phase !== 'finished'; i++) {
    const actor = current.players[current.turnIndex].id;
    const action =
      current.phase === 'move'
        ? { type: 'move', destination: marketDestinations(current)[0] }
        : current.phase === 'business'
          ? { type: 'pass' }
          : { type: 'end' };
    const cmd = { ...action, expectedVersion: current.version };
    await api(seat(actor), '/market', cmd);
    if (current.version === firstTurn) await api(seat(actor), '/market', cmd, 409);
    current = applyMarketDay(current, actor, cmd);
  }
  assert.equal(current.phase, 'finished');
  const expected = marketOutcome(current);
  const end = await result([0, 1], [expected.scores[id(0)], expected.scores[id(1)]]);
  assert.deepEqual(new Set(end.room.winner_ids), new Set(expected.winnerIds));
  await pages[0].getByRole('region', { name: 'Final market outcome' }).waitFor();
  await snap('market-end');
}

async function whot() {
  await open('whot', 2, { answerSeconds: 45 });
  await visit(0, 1);
  for (const p of pages) await p.getByRole('group', { name: /Your hand/ }).waitFor();
  const get = async (i) => (await api(i, '/live')).view;
  let v = await get(0);
  assert.equal(v.hands, 1);
  assert.equal(v.seats.filter((s) => s.cards).length, 1);
  await snap('whot-hand', 1);
  const start = v.turn;
  await tap(start, /Go to market/, 'live');
  await tap(1 - start, /Go to market/, 'live');
  v = await get(start);
  for (let i = 0; i < 380 && v.phase !== 'between'; i++) {
    const actor = v.turn;
    if (actor !== v.me) v = await get(actor);
    assert.equal(v.seats.filter((s) => s.cards).length, 1);
    const cards = v.seats[v.me].cards.map(cardById);
    const next = cards.find((c) => canPlay(c, cardById(v.pile.at(-1)), v.called));
    const move = next
      ? {
          type: 'play',
          card: next.id,
          step: v.step,
          ...(next.suit === 'whot' ? { call: cards.find((c) => c.suit !== 'whot')?.suit || 'circle' } : {}),
        }
      : { type: 'draw', step: v.step };
    const request = { action: 'move', move };
    if (!i) await api(1 - actor, '/live', request, 409);
    v = (await api(actor, '/live', request)).view;
    if (!i) await api(actor, '/live', request, 409);
  }
  assert.equal(v.phase, 'between');
  assert.ok(v.winners.length > 0);
  await wait(Math.max(1, v.deadline - Date.now() + 250));
  await api(0, '/live', { action: 'advance' });
  await result([0, 1]);
  await pages[0].reload();
  await pages[0].getByText('Results', { exact: true }).first().waitFor();
  await snap('whot-end');
  console.log('PASS Whot complete hand in', v.step, 'moves');
}
async function battle(mode) {
  await open('fortress-feud', 2, { mode });
  await visit(0, 1);
  await button(0, /Lock in (?:my|our) fortress/).waitFor();
  await button(1, /Lock in (?:my|our) fortress/).waitFor();
  await snap(mode + '-build');
  await tap(0, /Lock in (?:my|our) fortress/, 'battle');
  if (mode === 'duel') {
    const other = (await api(1, '/battle')).siege;
    assert.deepEqual(other.designs, []);
    await tap(1, /Lock in (?:my|our) fortress/, 'battle');
  }
  await button(0, /Launch/).waitFor();
  await snap(mode + '-turn');
  const before = (await api(0, '/battle')).siege;
  const cmd = {
    action: 'order',
    order: { type: 'fire', angle: 45, power: 0.55, ammo: 'stone' },
    expectedVersion: before.version,
  };
  await api(1, '/battle', cmd, 409);
  await api(0, '/battle', { ...cmd, expectedVersion: before.version - 1 }, 409);
  await tap(0, /Launch/, 'battle');
  const seen = await api(1, '/battle?since=-1');
  assert.equal(seen.siege.version, before.version + 1);
  await pages[1].getByText(/Your turn .*drag back on the field to aim/).waitFor({ timeout: 55000 });
  await snap(mode + '-reply', 1);
  await tap(1, /Launch/, 'battle');
  let siege = (await api(1, '/battle')).siege;
  for (let i = 0; i < 90 && !siege.result; i++) {
    const m = siege.match;
    const actor = activePlayer(m);
    if (actor.ai) {
      await wait(900);
      siege = (await api(0, '/battle', { action: 'advance' })).siege;
      continue;
    }
    const player = activePlayerIndex(m) === 0 ? 0 : 1;
    const { angle, power, ammo } = planAiShot(m.world, actor.side, m.wind, 3, actor, (m.seed + m.turn * 7919) >>> 0);
    const shot = { action: 'order', order: { type: 'fire', angle, power, ammo }, expectedVersion: siege.version };
    siege = (await api(player, '/battle', shot)).siege;
  }
  assert.ok(siege.result);
  const expected = settleSiege(siege);
  const end = await result([0, 1], [expected.scores[id(0)], expected.scores[id(1)]]);
  assert.deepEqual(new Set(end.room.winner_ids), new Set(expected.winners));
  console.log('PASS Fortress', mode, 'settled after', siege.match.turn, 'turns');
}
const tests = { 'market-day': market, whot, duel: () => battle('duel'), coop: () => battle('coop') };
try {
  for (const [name, run] of Object.entries(tests)) {
    if (process.argv.length > 2 && !process.argv.includes(name)) continue;
    console.log('PLAY', name);
    await run();
  }
} catch (e) {
  for (const p of pages) console.log((await p.locator('body').innerText()).slice(0, 520));
  throw e;
} finally {
  await close();
}
