import { NextResponse } from 'next/server';
import { jsonError, type RoomContext } from './room-actions';
import { revealRound } from './round-scores';

/** Called under the room lock after authentication, membership and round checks. */
export async function voteOnChallenge(ctx: RoomContext, answer: unknown, actorId: unknown) {
  const { admin, userId, room, players } = ctx;
  const acting = userId === room.turn_player_id;
  if (acting && answer !== 'Skip') return jsonError('Only the other players can judge your challenge.', 403);
  if (!acting && answer === 'Skip') return jsonError('Only the performer can skip before the timer starts.', 403);
  if (actorId !== room.turn_player_id || !players.some(player => player.profile_id === actorId))
    return jsonError('The performer changed. Refresh the room.', 409);
  if (acting && room.round_state.challengeDeadline) return jsonError('The timer has started. The other players decide the result.', 409);
  if (!acting && !room.round_state.challengeDeadline) return jsonError('Wait for the timer to start.', 409);
  if (!acting && answer !== 'Approve' && answer !== 'Deny') return jsonError('Choose Approve or Deny.');

  // The unique row per seat can only be reused after the performer leaves.
  const { data: previous, error: readError } = await admin.from('round_answers')
    .select('answer').eq('room_id', room.id).eq('round_index', room.current_round).eq('profile_id', userId).maybeSingle();
  if (readError) return jsonError('Could not check your vote. Please retry.', 503);
  if (previous?.answer?.actorId === actorId) return jsonError('Your decision is already locked in.', 409);
  const { error } = await admin.from('round_answers').upsert({
    room_id: room.id, round_index: room.current_round, profile_id: userId,
    answer: { value: answer, actorId }, points: 0, is_correct: null,
  }, { onConflict: 'room_id,round_index,profile_id' });
  if (error) return jsonError('Could not record your decision. Please retry.', 503);
  await revealRound(ctx);
  return NextResponse.json({ ok: true });
}
