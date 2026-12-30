import { commitPuzzleMove } from '@/lib/server/puzzle-move';
import { codePoints } from '@/lib/round-rules';
import { isCurrentRound, nextPuzzleOpener } from '@/lib/server/multiplayer-rules';
import { withRoomLock } from '@/lib/server/room-lock';
export const maxDuration = 30;
import { NextRequest, NextResponse } from 'next/server';
import { loadRoomContext, jsonError, nextTurnPlayer } from '@/lib/server/room-actions';
import { shuffle } from '@/lib/game-utils';
import { codeFeedback } from '@/lib/local-games/logic';

/** POST /api/rooms/[code]/crack — Code Crackers. The secret code lives server-side only. */
async function handlePost(req: NextRequest, { params }: { params: { code: string } }) {
  const ctx = await loadRoomContext(params.code);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId, room, game, players, me } = ctx;

  if (!me) return jsonError('You are not in this room', 403);
  if (game.type !== 'code') return jsonError('Wrong endpoint');
  if (room.status !== 'playing') return jsonError('Game is not running', 409);
  const body = (await req.json().catch(() => null)) ?? {};
  if (!isCurrentRound(body.fromRound, room.current_round)) return jsonError('The round has changed. Refresh the room before acting.', 409);
  const { guess } = body;
  if (room.turn_player_id !== userId) return jsonError('Not your turn', 403);

  const state = room.round_state as {
    length: number;
    guesses: { by: string; name: string; guess: string; exact: number; misplaced: number }[];
    guessRound: number;
    openerId?: string;
    puzzleScores?: Record<string, number>;
    turnCount: number;
    maxTurns: number;
  };
  if (typeof guess !== 'string' || !new RegExp(`^\\d{${state.length}}$`).test(guess))
    return jsonError(`Enter exactly ${state.length} digits`);
  if (state.guesses.some(entry => entry.guess === guess)) return jsonError('That code was already tried.');
  const digits = guess.split('').map(Number);
  if (new Set(digits).size !== digits.length) return jsonError('No repeated digits in this code');

  const { data: secretRow } = await admin
    .from('room_secrets')
    .select('secret')
    .eq('room_id', room.id)
    .single();
  const secret: number[] = secretRow?.secret?.code;
  if (!Array.isArray(secret)) return jsonError('Secret missing', 500);

  const result = codeFeedback(digits, secret);
  const turnCount = state.turnCount + 1;
  const guesses = [
    { by: userId, name: me.display_name, guess, ...result },
    ...state.guesses,
  ];
  const cracked = result.exact === state.length;
  const outOfTurns = !cracked && turnCount >= state.maxTurns;

  if (!cracked && !outOfTurns) {
    return commitPuzzleMove(ctx, {
      state: { ...state, guesses, turnCount }, turn: nextTurnPlayer(players, userId),
    }, result);
  }

  // The price of a correct guess stays the same for a full pass around the table.
  const points = cracked ? codePoints(turnCount, players.length) : 0;
  const score = (state.puzzleScores?.[userId] ?? me.score) + points;
  const puzzleScores = { ...state.puzzleScores, [userId]: score };
  const lastResult = { name: cracked ? me.display_name : null, code: secret.join(''), points };
  const nextRound = state.guessRound + 1;
  if (nextRound >= room.total_rounds) {
    return commitPuzzleMove(ctx, {
      state: { ...state, guesses, turnCount, lastResult, puzzleScores }, finish: true,
    }, { ...result, points });
  }

  const newSecret = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, state.length);
  const openerId = nextPuzzleOpener(players, state.openerId, userId);
  return commitPuzzleMove(ctx, {
    state: { ...state, guesses: [], guessRound: nextRound, turnCount: 0, lastResult, openerId, puzzleScores },
    secret: { code: newSecret }, turn: openerId, round: nextRound,
  }, { ...result, points });
}

export async function POST(req: Request, context: { params: Promise<{ code: string }> }) {
  const params = await context.params;
  return withRoomLock(params.code, () => handlePost(req as never, { params }));
}
