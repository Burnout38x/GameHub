import { NextResponse } from 'next/server';
import { jsonError, type RoomContext } from './room-actions';

interface Move {
  state: object;
  turn?: string | null;
  round?: number;
  secret?: object;
  finish?: boolean;
  leaving?: string;
}

/** Commit the board and its side effects against the exact position that was played. */
export async function commitPuzzleMove({ admin, room }: RoomContext, move: Move, reply: object = {}) {
  const { data, error } = await admin.rpc('commit_puzzle_move', {
    target_room_id: room.id,
    expected_round: room.current_round,
    expected_turn: room.turn_player_id,
    expected_state: room.round_state,
    next_state: move.state,
    next_turn: move.turn === undefined ? room.turn_player_id : move.turn,
    next_round: move.round ?? room.current_round,
    next_secret: move.secret ?? null,
    settle_result: move.finish ?? false,
    departing_player: move.leaving ?? null,
  });
  if (error) return jsonError('Could not save the move. Please retry.', 503);
  if (!data) return jsonError('The board changed. Refresh the room before playing.', 409);
  return NextResponse.json({ ok: true, ...reply, ...(move.finish ? { finished: true } : {}) });
}
