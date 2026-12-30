import { chainLink } from './multiplayer-rules';
import type { RoomPlayer } from '../types';

export interface ChainState {
  chain: { word: string; by: string | null; name: string | null }[];
  turnIndex: number;
  challengedTurn?: number;
  rejectedLinks?: string[];
  skipped?: boolean;
  finalReview?: boolean;
  puzzleScores?: Record<string, number>;
  challenge: {
    remainingMs?: number;
    word: string;
    prev: string;
    submitterId: string;
    submitterName: string;
    challengerId: string;
    challengerName: string;
    votes: Record<string, 'weak' | 'strong'>;
  } | null;
  deadline?: string | null;
  lastChallenge?: Record<string, unknown> | null;
}

type Seat = Pick<RoomPlayer, 'profile_id' | 'score'>;

/** A challenge pauses the word timer. Only seated bystanders have a ballot. */
export function tallyChain(state: ChainState, players: Seat[], seconds?: number | null, now = Date.now()) {
  const ch = state.challenge;
  if (!ch) throw new Error('No challenge in progress');
  const eligible = players.filter((p) => p.profile_id !== ch.submitterId && p.profile_id !== ch.challengerId);
  const votes = Object.fromEntries(
    eligible.flatMap(({ profile_id: id }) => {
      const vote = ch.votes[id];
      return vote === 'weak' || vote === 'strong' ? [[id, vote] as const] : [];
    }),
  );
  const submitter = players.find((p) => p.profile_id === ch.submitterId);
  const challenger = players.find((p) => p.profile_id === ch.challengerId);
  const timeLeft = challenger ? (ch.remainingMs ?? (seconds ?? 0) * 1000) : (seconds ?? 0) * 1000;
  const resumed: ChainState = {
    ...state,
    challenge: null,
    deadline: seconds && !state.finalReview ? new Date(now + timeLeft).toISOString() : null,
  };
  if (!submitter || !challenger || !eligible.length) return resumed;
  if (Object.keys(votes).length < eligible.length) return { ...state, challenge: { ...ch, votes } };
  const succeeded = Object.values(votes).filter((v) => v === 'weak').length > eligible.length / 2;
  const loser = succeeded ? submitter : challenger;
  const winner = succeeded ? challenger : submitter;
  const before = (p: Seat) => state.puzzleScores?.[p.profile_id] ?? p.score;
  const puzzleScores = {
    ...state.puzzleScores,
    [loser.profile_id]: Math.max(0, before(loser) - 1),
    [winner.profile_id]: before(winner) + 1,
  };
  return {
    ...resumed,
    puzzleScores,
    chain: succeeded ? state.chain.slice(0, -1) : state.chain,
    ...(succeeded ? { rejectedLinks: [...(state.rejectedLinks ?? []), chainLink(ch.prev, ch.word)] } : {}),
    lastChallenge: {
      word: ch.word,
      succeeded,
      challengerName: ch.challengerName,
      submitterName: ch.submitterName,
      lostPoint: before(loser) > 0,
    },
  };
}
