import { TWO_MINUTE } from '@/lib/two-minute';
import { voteOnChallenge } from '@/lib/server/challenge-vote';
import { revealRound } from '@/lib/server/round-scores';
import { withRoomLock } from '@/lib/server/room-lock';
export const maxDuration = 30;
import { NextRequest, NextResponse } from 'next/server';
import { loadRoomContext, jsonError } from '@/lib/server/room-actions';
import { allowedAnswers, isCurrentRound } from '@/lib/server/multiplayer-rules';
import { isTurnBased, deadlinePassed } from '@/lib/game-utils';
import { hasPicked, pickPoints } from '@/lib/truth-or-dare';

/** POST /api/rooms/[code]/answer — submit an answer for the current round (quiz + prompt games). */
async function handlePost(req: NextRequest, { params }: { params: { code: string } }) {
  const ctx = await loadRoomContext(params.code);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId, room, game, me } = ctx;

  if (!me) return jsonError('You are not in this room', 403);
  if (room.status !== 'playing') return jsonError('Game is not running', 409);
  const body = (await req.json().catch(() => null)) ?? {};
  if (!isCurrentRound(body.fromRound, room.current_round)) return jsonError('The round has changed. Refresh the room before acting.', 409);
  const { answer } = body;
  if (room.round_phase !== 'answering') return jsonError('Round already revealed', 409);
  if (game.type !== 'quiz' && game.type !== 'prompt') return jsonError('Wrong endpoint for this game');

  if (game.slug === TWO_MINUTE) return voteOnChallenge(ctx, answer, body.actorId);

  const turnBased = isTurnBased(game.slug, game.type, room.mode);
  if (turnBased && room.turn_player_id !== userId) return jsonError('Not your turn', 403);
  const picking = !!game.config?.pickTruthOrDare;
  if (picking && !hasPicked(room.round_state, room.current_round)) return jsonError('Pick truth or dare first', 409);

  // Timed rooms: late answers are rejected and the round reveals as-is.
  if (room.answer_seconds && deadlinePassed(room.round_state?.deadline)) {
    await revealRound(ctx);
    return jsonError('Time is up — round is over', 409);
  }

  if (typeof answer !== 'string' || answer.length === 0 || answer.length > 200)
    return jsonError('Bad answer');

  const promptId = room.prompt_ids[room.current_round];
  const { data: prompt } = await admin.from('prompts').select('content').eq('id', promptId).single();
  if (!prompt) return jsonError('Prompt missing', 500);
  if (!allowedAnswers(game.type, game.config ?? {}, prompt.content).includes(answer))
    return jsonError('Pick one of the available options');

  // Scoring
  let isCorrect: boolean | null = null;
  let points = 0;
  if (game.type === 'quiz') {
    isCorrect = answer === prompt.content.answer;
    points = isCorrect ? 1 : 0;
  } else {
    const cfg = game.config ?? {};
    // The countdown is shared. Players may still report a completed task when time runs out.
    if (Number(cfg.timerSeconds) > 0 && answer === cfg.scoreChoice && !room.round_state?.challengeDeadline)
      return jsonError('Start the timer before marking the challenge complete.', 409);
    if (cfg.scoreChoice) points = answer === cfg.scoreChoice ? (picking ? pickPoints(room.round_state.pick.kind) : 1) : 0; // Truth-or-Dare and custom prompts
    else if (cfg.countLabel) points = answer === cfg.countLabel ? 1 : 0; // Never Have I Ever counts "I Have"
    // Would You Rather: match bonus handled below once everyone answered
  }

  const { error: insErr } = await admin.from('round_answers').insert({
    room_id: room.id,
    round_index: room.current_round,
    profile_id: userId,
    answer: { value: answer },
    is_correct: isCorrect,
    points,
  });
  if (insErr) {
    if (insErr.message.includes('duplicate')) return jsonError('Already answered', 409);
    return jsonError(insErr.message, 500);
  }
  // Keep in-progress rooms that predate deferred scoring compatible.
  if (points > 0 && !room.round_state?.openingScores) {
    const { error } = await admin.from('room_players').update({ score: me.score + points }).eq('id', me.id);
    if (error) return jsonError('Could not save your score. Please retry.', 503);
  }
  const revealed = await revealRound(ctx);
  return NextResponse.json(revealed ? { ok: true, isCorrect, points } : { ok: true });
}

export async function POST(req: Request, context: { params: Promise<{ code: string }> }) {
  const params = await context.params;
  return withRoomLock(params.code, () => handlePost(req as never, { params }));
}
