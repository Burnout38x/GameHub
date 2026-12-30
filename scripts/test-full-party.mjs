import assert from 'node:assert/strict';
import { fixture } from './qa-room-fixture.mjs';

const { api, open, button, pages, tap, visit, snap, result, id, close } = await fixture(10);
const seats = pages.map((_, i) => i);
try {
  for (const timed of [false, true]) {
    const slug = timed ? 'two-minute-challenge' : 'truth-or-dare';
    const start = await open(slug, 10, { totalRounds: 10 });
    assert.equal(start.room.total_rounds, 10);
    await visit(0, 1);
    const prompts = new Set();
    const expected = [];
    for (const round of seats) {
      const voters = seats.filter((i) => i !== round);
      const verdict = round % 2 ? 'Deny' : 'Approve';
      const answer = (i, value, expect = 200) =>
        api(i, '/answer', { fromRound: round, answer: value, actorId: id(round) }, expect);
      const action = timed ? 'timer' : 'pick';
      const kind = round % 3 ? 'truth' : 'dare';
      if (!round) await tap(0, timed ? /Start/ : /Dare.*2/, action);
      else await api(round, '/' + action, { fromRound: round, ...(timed ? { action: 'start' } : { kind }) });
      await answer(round, 'Approve', 403);
      const s = await api(1);
      assert.equal(s.room.turn_player_id, id(round));
      assert.equal(s.answers.length, 0);
      assert.ok(s.prompt?.content.text);
      assert.ok(!prompts.has(s.prompt.content.text));
      prompts.add(s.prompt.content.text);
      if (!round) {
        await button(1, 'Approve').waitFor();
        assert.equal(await button(0, /Approve|Deny|Complete/).count(), 0);
        await snap(slug + '-full-vote', 1);
        await snap(slug + '-full-performer', 0);
        const scorePanel = pages[1].getByRole('button', { name: /Show all 10 scores/ });
        if (await scorePanel.count()) {
          await scorePanel.tap();
          await pages[1].getByRole('button', { name: /Show fewer scores/ }).waitFor();
          await snap(slug + '-expanded-scores', 1);
        }
      }
      await Promise.all(voters.slice(0, 4).map((i) => answer(i, verdict)));
      const pending = await api(round);
      assert.equal(pending.room.round_phase, 'answering');
      assert.ok(pending.answers.every((a) => Object.keys(a.answer).length === 0));
      assert.equal(pending.players[round].score, 0);
      // Race the remaining five judges against each other. Only one can close the ballot.
      const last = await Promise.all(voters.slice(4).map((i) => answer(i, verdict, [200, 409])));
      assert.equal(last.filter((response) => response.ok).length, 1);
      assert.ok(last.every((response) => response.ok || response.error === 'Round already revealed'));
      const settled = await api(round);
      expected.push(round % 2 ? 0 : timed || kind === 'truth' ? 1 : 2);
      assert.equal(settled.room.round_phase, 'revealed');
      assert.equal(settled.answers.length, 5);
      assert.equal(settled.players[round].score, expected[round]);
      await api(voters[1], '/advance', { fromRound: round });
    }
    const end = await result(seats, expected);
    const winners = seats.filter((i) => expected[i] === Math.max(...expected)).map(id);
    assert.deepEqual(new Set(end.room.winner_ids), new Set(winners));
    console.log('PASS', slug, 'ten unique cards and ten performers, fifth ballot required');
  }
} finally {
  await close();
}
