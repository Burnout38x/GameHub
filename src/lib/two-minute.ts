import type { Room, RoomPlayer, RoundAnswer } from './types';

export const TWO_MINUTE = 'two-minute-challenge';
export type ChallengeDecision = {
  result: 'Approved' | 'Denied' | 'Tie' | 'Skipped';
  approvals: number;
  denials: number;
};
type Seat = Pick<RoomPlayer, 'profile_id'>;
type Ballot = Pick<RoundAnswer, 'profile_id' | 'answer'>;
type Turn = Pick<Room, 'turn_player_id' | 'round_state'>;

export function majority(judges: number) {
  return Math.floor(judges / 2) + 1;
}

/** A new performer can inherit the same round after a departure. Old votes do not follow them. */
export function challengeBallots<T extends Ballot>(room: Turn, players: Seat[], answers: T[]) {
  const actor = room.turn_player_id;
  const active = new Set(players.map(p => p.profile_id));
  const seen = new Set<string>();
  return answers.filter(({ profile_id, answer }) => {
    if (!active.has(profile_id) || answer.actorId !== actor || seen.has(profile_id)) return false;
    seen.add(profile_id);
    if (profile_id === actor) return !room.round_state.challengeDeadline && answer.value === 'Skip';
    return !!room.round_state.challengeDeadline && (answer.value === 'Approve' || answer.value === 'Deny');
  });
}

/** Only the other seats can award a point. Votes remain open after the clock
 * reaches zero so the group can judge whether the act was finished in time. */
export function challengeDecision(room: Turn, players: Seat[], answers: Ballot[]): ChallengeDecision | null {
  if (!players.some(p => p.profile_id === room.turn_player_id)) return null;
  const votes = challengeBallots(room, players, answers);
  if (votes.some(v => v.answer.value === 'Skip')) return { result: 'Skipped', approvals: 0, denials: 0 };
  const judges = players.length - 1;
  const approvals = votes.filter(v => v.answer.value === 'Approve').length;
  const denials = votes.length - approvals;
  const needed = majority(judges);
  if (approvals >= needed) return { result: 'Approved', approvals, denials };
  if (denials >= needed) return { result: 'Denied', approvals, denials };
  if (judges > 0 && votes.length === judges) return { result: 'Tie', approvals, denials };
  return null;
}
