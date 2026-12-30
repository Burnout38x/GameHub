export type Animal = { name: string; aliases: string[]; hints: string[] };
const normalize = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/^(an?|the)\s+/, '')
    .replace(/[\s-]+/g, '');
export function matchesAnimal(animal: Animal, guess: string) {
  const key = normalize(guess);
  return [animal.name, ...animal.aliases].some((name) => normalize(name) === key || normalize(name) + 's' === key);
}
export function animalHints(animal: Animal, misses: number, hard: boolean, seats: number) {
  const pass = Math.floor(misses / Math.max(1, seats));
  const count = Math.min(animal.hints.length, (hard ? 1 : 2) + pass);
  const letters = animal.name.toUpperCase();
  const reveal = Math.max(0, pass - (hard ? 3 : 2));
  const mask =
    hard && !reveal ? '' : letters.replace(/[A-Z]/g, (c, i) => (i < Math.min(letters.length - 1, reveal) ? c : '_'));
  return { clues: animal.hints.slice(0, count), mask };
}
