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
export const codePoints = (attempt: number) => Math.max(1, 10 - Math.floor((attempt - 1) / 2));
