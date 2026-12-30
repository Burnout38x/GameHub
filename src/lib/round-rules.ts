/** The room and the server must agree on which numbers are still possible. */
export function guessRange(state: {
  min: number;
  max: number;
  guesses: { value: number; dir: string }[];
}) {
  let low = state.min;
  let high = state.max;
  for (const guess of state.guesses) {
    if (guess.dir === 'higher') low = Math.max(low, guess.value + 1);
    if (guess.dir === 'lower') high = Math.min(high, guess.value - 1);
  }
  return { low, high };
}

export const numberPoints = (attempt: number) => Math.max(1, 11 - attempt);
export const codePoints = (attempt: number, players = 2) =>
  Math.max(1, 10 - Math.floor((attempt - 1) / Math.max(2, players)));

/** If nobody cracks the code, every seat should have had the same number of guesses. */
export function codeTurnLimit(configured: unknown, players: number) {
  const turns = typeof configured === 'number' && Number.isSafeInteger(configured) && configured > 0 ? configured : 18;
  return Math.ceil(turns / players) * players;
}

/** A new test must add evidence, even if a player changes case or writes a leading zero. */
export function priorRuleExample<T extends { value: string }>(kind: string, evidence: readonly T[], input: string): T | undefined {
  const value = input.trim();
  if (!value) return undefined;
  return evidence.find(item => kind === 'number'
    ? Number(item.value) === Number(value)
    : item.value.trim().toLowerCase() === value.toLowerCase());
}
