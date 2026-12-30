import { hasPicked, pickPoints } from './truth-or-dare';
import type { Room, RoomPlayer, RoundAnswer } from './types';

export const TWO_MINUTE = 'two-minute-challenge';
export const TRUTH_OR_DARE = 'truth-or-dare';
export const peerJudged = (slug?: string) => slug === TWO_MINUTE || slug === TRUTH_OR_DARE;
export type ChallengeDecision = {
  result: 'Approved' | 'Denied' | 'Tie' | 'Skipped';
  approvals: number;
  denials: number;
};
type Seat = Pick<RoomPlayer, 'profile_id'>;
type Ballot = Pick<RoundAnswer, 'profile_id' | 'answer'>;
type Turn = Pick<Room, 'turn_player_id' | 'round_state' | 'current_round'>;

/** The clock opens voting in a timed challenge. The dealt card opens voting in Truth or Dare. */
export function judgingOpen(room: Turn, slug: string) {
  return slug === TWO_MINUTE
    ? !!room.round_state.challengeDeadline
    : slug === TRUTH_OR_DARE && hasPicked(room.round_state, room.current_round);
}

export function approvalPoints(room: Turn, slug: string) {
  if (!judgingOpen(room, slug)) return 0;
  return slug === TRUTH_OR_DARE ? pickPoints(room.round_state.pick.kind) : 1;
}

export function majority(judges: number) {
  return Math.floor(judges / 2) + 1;
}

/** A new performer can inherit the same round after a departure. Old votes do not follow them. */
export function challengeBallots<T extends Ballot>(room: Turn, players: Seat[], answers: T[], slug: string) {
  const actor = room.turn_player_id;
  const open = judgingOpen(room, slug);
  const active = new Set(players.map((p) => p.profile_id));
  const seen = new Set<string>();
  return answers.filter(({ profile_id, answer }) => {
    if (!active.has(profile_id) || answer?.actorId !== actor || seen.has(profile_id)) return false;
    const valid =
      profile_id === actor
        ? answer.value === 'Skip' && (slug === TRUTH_OR_DARE ? open : !open)
        : open && (answer.value === 'Approve' || answer.value === 'Deny');
    if (valid) seen.add(profile_id);
    return valid;
  });
}

/** Only the other seats can award a point. Votes remain open after the clock
 * reaches zero so the group can judge whether the act was finished in time. */
export function challengeDecision(
  room: Turn,
  players: Seat[],
  answers: Ballot[],
  slug: string,
): ChallengeDecision | null {
  if (!players.some((p) => p.profile_id === room.turn_player_id)) return null;
  const votes = challengeBallots(room, players, answers, slug);
  if (votes.some((v) => v.answer.value === 'Skip')) return { result: 'Skipped', approvals: 0, denials: 0 };
  const judges = players.length - 1;
  const approvals = votes.filter((v) => v.answer.value === 'Approve').length;
  const denials = votes.length - approvals;
  const needed = majority(judges);
  if (approvals >= needed) return { result: 'Approved', approvals, denials };
  if (denials >= needed) return { result: 'Denied', approvals, denials };
  if (judges > 0 && votes.length === judges) return { result: 'Tie', approvals, denials };
  return null;
}
