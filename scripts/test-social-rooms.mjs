import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { fixture } from './qa-room-fixture.mjs';

const { open, api, visit, button, tap, snap, close, pages, result } = await fixture(2, 5);
const get = async (i = 0) => (await api(i, '/live')).view;
const invalid = (i, move) => api(i, '/live', { action: 'move', move }, 409);
async function live(i, loc) {
  return (await tap(i, loc, 'live')).view;
}
async function checkSecret() {
  const other = await get(1);
  assert.equal(other.mine, null);
  assert.equal(other.reveal, null);
}
async function either(name) {
  for (const i of [0, 1]) await live(i, name);
}

async function which() {
  for (const mode of ['predict', 'sync']) {
    await open('which-of-us', 2, { totalRounds: 6, setup: { mode } });
    await visit(0, 1);
    const n = (await get()).total;
    for (let round = 0; round < n; round++) {
      if (round === 1) await live(1, 'Pass this card');
      else {
        for (const i of [0, 1]) {
          const radios = pages[i].getByRole('radio');
          const choice = mode === 'predict' ? i : 0;
          await radios.nth(choice).check();
          if (mode === 'predict') await radios.nth(2 + 1 - i).check();
          await live(i, /Lock my pick/);
          if (i === 0) {
            await checkSecret();
            await invalid(0, { type: 'pick', choice: 1, guess: 0, round });
          }
        }
      }
      await button(1, /Next card|See results/).waitFor();
      if (!round) await snap('which-' + mode, 1);
      await either(/Next card|See results/);
    }
    const end = await get();
    assert.equal(end.summary.skipped, 1);
    assert.equal(end.summary.answered, n - 1);
    const finished = await result([0, 1], [n - 1, n - 1]);
    assert.equal(finished.room.winner_ids.length, mode === 'predict' ? 2 : 0);
  }
}

async function postcards() {
  await open('postcards-for-two', 2, { totalRounds: 2 });
  await visit(0, 1);
  const entries = [];
  for (let round = 0; round < 2; round++) {
    const v = await get();
    const i = v.lead,
      j = 1 - i;
    assert.equal(i, round);
    const ticket = v.tickets[0];
    await invalid(j, { type: 'open', ticket: ticket.id, round, phase: 'choose' });
    await live(i, pages[i].getByRole('button').filter({ hasText: ticket.clue }));
    const line = 'Our train crosses the lake at sunset ' + round;
    await pages[i].getByLabel('Your line for the postcard').fill(line);
    await live(i, 'Send to my partner');
    await pages[j].getByText(line, { exact: true }).waitFor();
    await pages[j].getByLabel('Your line for the postcard').fill('We spot a heron in the reeds.');
    if (round === 0) await snap('postcard-building', j);
    await live(j, 'Finish the scene');
    const note = 'I remember the heron ' + round;
    await pages[i].getByLabel('Your note for the album (optional)').fill(note);
    await live(i, 'Stamp postcard');
    assert.ok(!JSON.stringify(await get(j)).includes(note));
    const done = await live(j, 'Stamp postcard');
    assert.equal(done.album.length, round + 1);
    entries.push({ title: done.album.at(-1).title, line, note });
  }
  await pages[1].reload();
  for (const entry of entries) {
    await pages[1].getByText(entry.title, { exact: true }).tap();
    await pages[1].getByText(entry.line, { exact: true }).waitFor();
    await pages[1].getByText(entry.note, { exact: true }).waitFor();
  }
  await snap('travel-album', 1);
  const end = await result([0, 1]);
  assert.equal(end.room.winner_ids.length, 0);
}

async function dilemma() {
  for (const mode of ['classic', 'spotlight']) {
    await open('what-would-you-do', 2, { totalRounds: 4, mode, answerSeconds: 45 });
    await visit(0, 1);
    const n = (await get()).total;
    for (let round = 0; round < n; round++) {
      for (const i of [0, 1]) {
        if (mode === 'classic') {
          await button(i, /^Your answer/)
            .nth(i)
            .tap();
          await button(i, /^Your prediction/)
            .nth(1 - i)
            .tap();
        } else {
          await pages[i]
            .getByRole('group', { name: /Your honest answer|Your guess for/ })
            .getByRole('button')
            .first()
            .tap();
        }
        await live(i, /Lock it in/);
        if (i === 0) await checkSecret();
      }
      const view = await get();
      assert.equal(view.phase, 'reveal');
      assert.equal(view.reveal.picks.length, 2);
      if (!round) {
        await button(0, /Next situation/).waitFor();
        await snap('dilemma-' + mode);
      }
      await either(/Next situation|See final results/);
    }
    const points = mode === 'classic' ? n * 100 : n * 75;
    const final = await get();
    assert.deepEqual(
      final.standings.map((s) => s.points),
      [points, points],
    );
    const end = await result([0, 1], [Math.round(points / 100), Math.round(points / 100)]);
    assert.equal(end.room.winner_ids.length, 2);
  }
}

async function bowl() {
  await open('brain-bowl', 2, { totalRounds: 5, answerSeconds: 30, setup: { section: 'naija' } });
  await visit(0, 1);
  const n = (await get()).total;
  const options = (i) => pages[i].getByRole('group', { name: 'Answers' }).getByRole('button');
  let points;
  for (let index = 0; index < n; index++) {
    await options(0).first().waitFor();
    await button(0, /50\/50/).waitFor();
    const view = await get();
    assert.equal(view.index, index);
    assert.equal(view.question.double, index === n - 1);
    if (!index) {
      await live(0, /50\/50/);
      const narrowed = await get();
      assert.equal(narrowed.cut.length, 2);
      assert.equal((await get(1)).cut.length, 0);
      await snap('brain-bowl-hint');
      await live(0, options(0).nth([0, 1, 2, 3].find((k) => !narrowed.cut.includes(k))));
    } else await live(0, options(0).nth(0));
    assert.equal((await get(1)).mine, null);
    const shown = await live(1, options(1).nth(1));
    assert.equal(shown.phase, 'reveal');
    assert.equal(shown.reveal.results.length, 2);
    points = shown.standings;
    if (index === n - 1) await snap('brain-bowl-double', 1);
    await wait(Math.max(0, shown.deadline - Date.now() + 180));
    await api(0, '/live', { action: 'advance' });
    if (index + 1 < n) await wait(1200);
  }
  const end = await result([0, 1]);
  await pages[0].getByText(/Match points decide the winner/).waitFor();
  await snap('brain-bowl-results');
  for (const p of end.players) assert.equal(p.score, points.find((x) => x.id === p.profile_id).correct);
  const best = Math.max(...points.map((p) => p.points));
  assert.deepEqual(
    new Set(end.room.winner_ids),
    new Set(points.filter((p) => best > 0 && p.points === best).map((p) => p.id)),
  );
}

const tests = {
  'which-of-us': which,
  'postcards-for-two': postcards,
  'what-would-you-do': dilemma,
  'brain-bowl': bowl,
};
try {
  for (const [slug, test] of Object.entries(tests)) {
    if (process.argv.length > 2 && !process.argv.includes(slug)) continue;
    console.log('PLAY', slug);
    await test();
  }
} catch (e) {
  for (const p of pages) console.log((await p.locator('body').innerText()).slice(0, 520));
  throw e;
} finally {
  await close();
}
