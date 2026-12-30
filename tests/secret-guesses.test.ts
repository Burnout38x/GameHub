import test from 'node:test';
import assert from 'node:assert/strict';
import { animalCards, animalHints, dealAnimals, matchesAnimal } from '../src/lib/server/animal-cards';
import { sanitizeSnapshot } from '../src/lib/server/room-snapshot';
import { seeded } from '../src/lib/live/types';
import { skillWindow, targetAt } from '../src/lib/lagoon/target';
import { lagoonPosition } from '../src/lib/lagoon/engine';
import { REPLAY_FPS } from '../src/lib/fortress/physics';

test('Both animal decks are distinct. Articles, capitals and aliases work, partial guesses never match', () => {
  const a = dealAnimals(false, 24, seeded(9)),
    b = dealAnimals(true, 24, seeded(9));
  assert.equal(new Set([...a, ...b]).size, 48);
  for (const card of animalCards) {
    for (const name of [card.name, ...card.aliases]) {
      assert.ok(matchesAnimal(card, '  THE ' + name.toUpperCase() + ' '));
      assert.ok(!matchesAnimal(card, name[0]));
    }
    assert.equal(card.hints.length, 4);
    assert.equal(animalHints(card, 0, false, 2).clues.length, 2);
    assert.equal(animalHints(card, 2, true, 3).clues.length, 1);
    assert.equal(animalHints(card, 3, true, 3).clues.length, 2);
    assert.equal(animalHints(card, 9, true, 3).mask, '');
    assert.ok(animalHints(card, 999, true, 3).mask.endsWith('_'));
  }
});
test('Private clues and numeric ranges stay per player during a match, after a reload, and after a result', () => {
  for (const status of ['playing', 'finished'])
    for (const slug of ['animal-guess', 'number-guess']) {
      const guesses = [
        { by: 'a', value: slug === 'animal-guess' ? 'rabbit' : 93, dir: 'lower' },
        { by: 'b', value: slug === 'animal-guess' ? 'otter' : 62, dir: 'higher' },
      ];
      const snapshot = (difficulty: string, userId: string) =>
        sanitizeSnapshot(
          {
            room: { status, difficulty, round_state: { guesses } },
            game: { type: 'guess', slug },
            players: [],
            answers: [],
            prompt: null,
          } as unknown as Parameters<typeof sanitizeSnapshot>[0],
          userId,
          { value: 'secret', deck: ['future'] },
        ).room.round_state;
      assert.deepEqual(snapshot('hard', 'a'), { guesses: [guesses[0]] });
      assert.deepEqual(snapshot('hard', 'b'), { guesses: [guesses[1]] });
      assert.deepEqual(snapshot('hard', 'c'), { guesses: [] });
      assert.deepEqual(snapshot('easy', 'a'), { guesses });
    }
});
test('Lagoon marks and power guides stay on the playable side and never suggest taps beyond contact', () => {
  assert.equal(targetAt(NaN, 4), null);
  assert.equal(targetAt(0, 2), null);
  const shot = { power: 0.8, angle: 32, ammo: 'bomb' as const };
  const mark = lagoonPosition(shot, 1, 31 / REPLAY_FPS);
  const hit = skillWindow(shot, 1, mark, 31);
  assert.ok(hit && hit.best === 30 && hit.to <= 31 && hit.from >= 0);
  assert.equal(skillWindow(shot, 1, mark, -1), null);
  assert.equal(skillWindow({ ...shot, abilityFrame: 10 }, 1, mark, 31), null);
});
