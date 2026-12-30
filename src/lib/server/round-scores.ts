import { challengeDecision, approvalPoints, peerJudged } from '@/lib/two-minute';
import { deadlinePassed, isTurnBased } from '@/lib/game-utils';
import type { RoomPlayer, RoundAnswer } from '@/lib/types';
import { activeAnswers } from './multiplayer-rules';
import type { RoomContext } from './room-actions';

export function openingScores(players: RoomPlayer[]) {
  return Object.fromEntries(players.map(p => [p.profile_id, p.score]));
}

/** Resolve the same way after an answer, a timeout or a departure. */
export function scoreRound(
  { room, game, players }: Pick<RoomContext, 'room' | 'game' | 'players'>,
  answers: Pick<RoundAnswer, 'profile_id' | 'answer' | 'points'>[],
) {
  if (peerJudged(game.slug)) {
    const verdict = challengeDecision(room, players, answers,game.slug);
    if (!verdict) return null;
    const scores = players.map(player => {
      const start = room.round_state.openingScores?.[player.profile_id] ?? player.score;
      const approved = verdict.result === 'Approved' && player.profile_id === room.turn_player_id;
      return start + (approved ? approvalPoints(room,game.slug) : 0);
    });
    return { scores, consensus: false, verdict };
  }
  const active = activeAnswers(answers, players);
  const turnBased = isTurnBased(game.slug, game.type, room.mode);
  const ready = turnBased ? active.some(a => a.profile_id === room.turn_player_id) : active.length === players.length;
  const expired = game.type === 'quiz' && room.answer_seconds && deadlinePassed(room.round_state?.deadline);
  if (!ready && !expired) return null;
  const consensus = !!game.config?.optionsFromContent && !turnBased && players.length > 1 &&
    active.length === players.length && new Set(active.map(a => a.answer.value)).size === 1;
  const scores = players.map(player => {
    const answer = active.find(a => a.profile_id === player.profile_id);
    const base = room.round_state?.openingScores?.[player.profile_id];
    // Rooms started before this version already credited individual answers at submission.
    if (typeof base !== 'number') return player.score + (consensus ? 1 : 0);
    return base + (consensus ? 1 : answer?.points ?? 0);
  });
  return { scores, consensus };
}

/** Wait for all score writes before releasing the shared room lock. */
export async function saveScores({ admin, players }: RoomContext, scores: number[]) {
  const writes = await Promise.all(players.map((player, i) => {
    if (scores[i] === player.score) return;
    return admin.from('room_players').update({ score: scores[i] }).eq('id', player.id);
  }));
  if (writes.some(write => write?.error)) throw new Error('Could not save round scores.');
}

/** Called under the room lock. Absolute scores make a retry safe after a partial write. */
export async function revealRound(ctx: RoomContext) {
  const { admin, room, game } = ctx;
  const { data, error } = await admin.from('round_answers')
    .select('profile_id, answer, points').eq('room_id', room.id).eq('round_index', room.current_round);
  if (error) throw new Error('Could not check answers.');
  const result = scoreRound(ctx, data ?? []);
  if (!result) return false;
  await saveScores(ctx, result.scores);
  const { error: revealError } = await admin.from('rooms').update({
    round_phase: 'revealed',
    ...(result.verdict ? { round_state: { ...room.round_state, challengeVerdict: result.verdict } } : {}),
    ...(game.config?.optionsFromContent ? { round_state: { ...room.round_state, consensus: result.consensus } } : {}),
  }).eq('id', room.id).eq('current_round', room.current_round).eq('round_phase', 'answering');
  if (revealError) throw new Error('Could not reveal the round.');
  return true;
}
