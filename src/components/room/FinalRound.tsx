import type { RoomBundle } from './RoomClient';

/** These games go directly from the final move to the scores, without a reveal screen. */
export default function FinalRound({ room, game }: Pick<RoomBundle, 'room' | 'game'>) {
  const state = room.round_state;
  if (room.status !== 'finished' || !state || state.closedReason) return null;
  const result = state.lastResult;
  const earned = (name: string, points: number) =>
    `${name} earned ${points} ${points === 1 ? 'point' : 'points'}.`;
  let heading: string;
  let value: string;
  let detail: string;

  if (game.type === 'guess' && state.lastWin) {
    heading = game.slug === 'animal-guess' ? 'Final animal' : 'Final number';
    value = String(state.lastWin.secret);
    detail = earned(state.lastWin.name, state.lastWin.points);
  } else if (game.type === 'code' && result) {
    heading = 'Final code';
    value = result.code;
    detail = result.name ? earned(result.name, result.points) : 'No one cracked the last code.';
  } else if (game.type === 'rule' && result) {
    heading = 'Final rule';
    value = result.ruleName;
    detail = earned(result.name, result.points);
  } else if (game.type === 'memory' && state.matched) {
    heading = state.theme;
    value = `${state.matched} ${state.matched === 1 ? 'pair' : 'pairs'} in ${state.moves} ${state.moves === 1 ? 'move' : 'moves'}`;
    detail = '';
  } else if (game.type === 'chain' && state.chain?.length) {
    const last = state.chain.at(-1);
    const challenge = state.lastChallenge;
    heading = state.chain.length > 1 ? 'Final word' : 'Starting word';
    value = last.word;
    detail = challenge
      ? `“${challenge.word}” ${challenge.succeeded ? 'was removed' : 'survived the challenge'}.`
      : state.skipped ? 'The final turn timed out.' : last.name ? `Added by ${last.name}.` : 'No words were added.';
  } else return null;

  return (
    <section aria-labelledby="final-round-heading" className="glass-sm w-full min-w-0 p-4 [overflow-wrap:anywhere]">
      <h2 id="final-round-heading" className="text-sm font-semibold text-white/70">{heading}</h2>
      <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: 'var(--accent-cool)' }}>{value}</p>
      {detail && <p className="mt-1 text-sm text-white/75">{detail}</p>}
    </section>
  );
}
