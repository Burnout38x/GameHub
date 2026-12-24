import { guessRange, numberPoints } from '@/lib/round-rules';
import { isCurrentRound, nextPuzzleOpener } from '@/lib/server/multiplayer-rules';
import { withRoomLock } from '@/lib/server/room-lock';
export const maxDuration = 30;
import { NextRequest, NextResponse } from 'next/server';
import { loadRoomContext, jsonError, finishGame, nextTurnPlayer } from '@/lib/server/room-actions';

/** POST /api/rooms/[code]/guess — Number Guess Battle. Secret lives server-side only. */
async function handlePost(req: NextRequest, { params }: { params: { code: string } }) {
  const ctx = await loadRoomContext(params.code);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId, room, game, players, me } = ctx;

  if (!me) return jsonError('You are not in this room', 403);
  if (game.type !== 'guess') return jsonError('Wrong endpoint');
  if (room.status !== 'playing') return jsonError('Game is not running', 409);
  const body = (await req.json().catch(() => null)) ?? {};
  if (!isCurrentRound(body.fromRound, room.current_round)) return jsonError('The round has changed. Refresh the room before acting.', 409);
  const { value } = body;
  if (room.turn_player_id !== userId) return jsonError('Not your turn', 403);

  const state = room.round_state as {
    min: number;
    max: number;
    guesses: { by: string; name: string; value: number; dir: string }[];
    guessRound: number;
    openerId?: string;
    puzzleScores?: Record<string, number>;
  };
  const { low, high } = guessRange(state);
  if (typeof value !== 'number' || !Number.isInteger(value) || value < low || value > high)
    return jsonError(`Choose a whole number from ${low} to ${high}.`);
  const n = value;

  const { data: secretRow } = await admin
    .from('room_secrets')
    .select('secret')
    .eq('room_id', room.id)
    .single();
  const secret = secretRow?.secret?.value;
  if (typeof secret !== 'number') return jsonError('Secret missing', 500);

  const dir = n === secret ? 'correct' : n < secret ? 'higher' : 'lower';
  const guesses = [...state.guesses, { by: userId, name: me.display_name, value: n, dir }];

  if (dir !== 'correct') {
    const { error } = await admin
      .from('rooms')
      .update({
        round_state: { ...state, guesses },
        turn_player_id: nextTurnPlayer(players, userId),
      })
      .eq('id', room.id);
    if (error) return jsonError(error.message, 500);
    return NextResponse.json({ ok: true, dir });
  }

  // Correct: fewer total guesses in the round = more points (min 1, max 10).
  const points = numberPoints(guesses.length);
  const score = (state.puzzleScores?.[userId] ?? me.score) + points;
  const { error: scoreError } = await admin.from('room_players').update({ score }).eq('id', me.id);
  if (scoreError) return jsonError('Could not save your points. Please retry.', 503);

  const nextRound = state.guessRound + 1;
  if (nextRound >= room.total_rounds) {
    const { error: saveError } = await admin
      .from('rooms')
      .update({ round_state: { ...state, guesses, lastWin: { name: me.display_name, secret, points } } })
      .eq('id', room.id);
    if (saveError) return jsonError('Could not save the last round. Please retry.', 503);
    const { data: fresh } = await admin
      .from('room_players')
      .select('*')
      .eq('room_id', room.id)
      .order('joined_at');
    await finishGame({ ...ctx, players: fresh ?? players });
    return NextResponse.json({ ok: true, dir, finished: true });
  }

  const newSecret = Math.floor(Math.random() * (state.max - state.min + 1)) + state.min;
  const { error: secretError } = await admin.from('room_secrets').update({ secret: { value: newSecret } }).eq('room_id', room.id);
  if (secretError) return jsonError('Could not prepare the next number. Please retry.', 503);
  const openerId = nextPuzzleOpener(players, state.openerId, userId);
  const { error } = await admin
    .from('rooms')
    .update({
      round_state: {
        ...state,
        guesses: [],
        guessRound: nextRound,
        openerId,
        puzzleScores: { ...state.puzzleScores, [userId]: score },
        lastWin: { name: me.display_name, secret, points },
      },
      turn_player_id: openerId,
      current_round: nextRound,
    })
    .eq('id', room.id);
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ ok: true, dir, points });
}

export async function POST(req: Request, context: { params: Promise<{ code: string }> }) {
  const params = await context.params;
  return withRoomLock(params.code, () => handlePost(req as never, { params }));
}
