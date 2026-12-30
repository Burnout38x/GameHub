'use server';

import { words } from '@/lib/pairs/cards';
import { scramble } from '@/lib/pairs/engine';
import { shuffled } from '@/lib/live/types';
import { animalCards, dealAnimals } from '@/lib/server/animal-cards';

// Only deal a short, independent practice deck. No access to rooms or rankings.
export async function practiceDeck(slug: string, hard: boolean, length: number) {
  const count = [3, 5, 7].includes(length) ? length : 3;
  if (slug === 'animal-guess') {
    const names = dealAnimals(hard === true, count, Math.random);
    return { animals: names.map((name) => animalCards.find((c) => c.name === name)!), words: [] };
  }
  if (slug === 'word-vault')
    return {
      animals: [],
      words: shuffled(words, Math.random)
        .slice(0, count)
        .map(({ answer, category, clue }) => ({
          answer,
          category,
          clue,
          letters: scramble(answer, Math.random),
        })),
    };
  return { animals: [], words: [] };
}
