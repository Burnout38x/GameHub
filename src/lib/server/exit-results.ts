import type { Room, GameType } from '@/lib/types';
import type { LiveBase } from '@/lib/live/types';
import type { LiveContext } from './live-room';

/** Leaving after the last card has been scored is equivalent to pressing Finish. */
export function finalCardResolved(type: GameType, room: Pick<Room, 'status' | 'round_phase' | 'current_round' | 'total_rounds'>) {
  return ['quiz', 'prompt', 'predict'].includes(type) && room.status === 'playing' &&
    room.round_phase === 'revealed' && room.current_round + 1 === room.total_rounds;
}

/** A result already shown to players takes precedence over normal forfeit rules. */
export function resolvedLiveResult({ engine, state }: LiveContext): LiveBase | null {
  if (state.kind === 'racing' && !state.ended) {
    const update = engine.advance(state, Date.now());
    return 'state' in update && update.state.ended ? update.state : null;
  }
  if (state.ended || !('phase' in state)) return null;
  // Both predictions have been compared. The two remaining Next presses only dismiss the reveal.
  if (state.kind === 'duet' && state.phase === 'reveal' && 'mode' in state && state.mode === 'predict' &&
      'index' in state && state.index === engine.rounds(state) - 1) {
    return { ...state, ended: true, version: state.version + 1 };
  }
  // Ask the engine whether the end of this display interval settles the match.
  // Never fast-forward a playable turn or a private choice.
  if ((state.phase !== 'reveal' && state.phase !== 'between') ||
      !('deadline' in state) || typeof state.deadline !== 'number') return null;
  const next = engine.advance(state, state.deadline);
  return 'state' in next && next.state.ended ? next.state : null;
}
