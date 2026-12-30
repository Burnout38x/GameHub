import { commitPuzzleMove } from '@/lib/server/puzzle-move';
import { isCurrentRound } from '@/lib/server/multiplayer-rules';
import { withRoomLock } from '@/lib/server/room-lock';
export const maxDuration = 30;
import { NextRequest, NextResponse } from 'next/server';
import { loadRoomContext, jsonError, nextTurnPlayer } from '@/lib/server/room-actions';

/** POST /api/rooms/[code]/memory — flip a card (turn player only). */
async function handlePost(req: NextRequest, { params }: { params: { code: string } }) {
  const ctx = await loadRoomContext(params.code);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId, room, game, players, me } = ctx;

  if (!me) return jsonError('You are not in this room', 403);
  if (game.type !== 'memory') return jsonError('Wrong endpoint');
  if (room.status !== 'playing') return jsonError('Game is not running', 409);
  const body = (await req.json().catch(() => null)) ?? {};
  if (!isCurrentRound(body.fromRound, room.current_round)) return jsonError('The round has changed. Refresh the room before acting.', 409);
  const { index } = body;
  if (room.turn_player_id !== userId) return jsonError('Not your turn', 403);

  const state = room.round_state as {
    theme: string;
    cards: { emoji: string; name: string; matched: boolean }[];
    flipped: number[];
    lastPair: { a: number; b: number; matched: boolean } | null;
    moves: number;
    matched: number;
    puzzleScores?: Record<string, number>;
  };

  if (
    typeof index !== 'number' ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= state.cards.length
  )
    return jsonError('Bad card index');
  if (body.fromFlip !== undefined && body.fromFlip !== state.moves * 2 + state.flipped.length)
    return jsonError('The board has changed. Choose a card again.', 409);
  if (state.cards[index].matched || state.flipped.includes(index)) return jsonError('Card not flippable', 409);
  if (state.flipped.length >= 2) return jsonError('Two cards already flipped', 409);

  const { data: secretRow } = await admin.from('room_secrets').select('secret').eq('room_id', room.id).single();
  // Legacy rooms keep their deck in state; new rooms store it only server-side.
  const deck = secretRow?.secret?.cards ?? state.cards;
  if (!Array.isArray(deck) || !deck[index]?.name) return jsonError('Memory board missing', 500);
  const secret = !secretRow?.secret?.cards ? { ...secretRow?.secret, cards: deck } : undefined;
  const flipped = [...state.flipped, index];
  if (flipped.length < 2) {
    return commitPuzzleMove(ctx, { state: { ...state, flipped, lastPair: null }, secret });
  }

  const [a, b] = flipped;
  const isMatch = deck[a].name === deck[b].name;
  const cards = state.cards.map((c, i) => ({ matched: c.matched || (isMatch && (i === a || i === b)) }));
  const matched = state.matched + Number(isMatch);
  const score = (state.puzzleScores?.[userId] ?? me.score) + Number(isMatch);
  return commitPuzzleMove(ctx, {
    state: {
      ...state, cards, puzzleScores: { ...state.puzzleScores, [userId]: score }, flipped: [],
      // Allow a full poll interval plus the brief client-side peek.
      lastPair: { a, b, matched: isMatch, ...(!isMatch ? { hideAt: Date.now() + 2800 } : {}) },
      moves: state.moves + 1, matched,
    },
    secret,
    turn: isMatch ? userId : nextTurnPlayer(players, userId),
    finish: matched >= room.total_rounds,
  });
}

export async function POST(req: Request, context: { params: Promise<{ code: string }> }) {
  const params = await context.params;
  return withRoomLock(params.code, () => handlePost(req as never, { params }));
}
