import { animalCards, animalHints, matchesAnimal } from '@/lib/server/animal-cards';
import { guessRange, numberPoints } from '@/lib/round-rules';
import { isCurrentRound, nextPuzzleOpener } from '@/lib/server/multiplayer-rules';
import { withRoomLock } from '@/lib/server/room-lock';
export const maxDuration = 30;
import { NextRequest, NextResponse } from 'next/server';
import { loadRoomContext, jsonError, finishGame, nextTurnPlayer } from '@/lib/server/room-actions';

/** POST /api/rooms/[code]/guess — Number and Animal Guess Battle. Secret lives server-side only. */
async function handlePost(req: NextRequest, { params }: { params: { code: string } }) {
  const ctx = await loadRoomContext(params.code);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId, room, game, players, me } = ctx;

  if (!me) return jsonError('You are not in this room', 403);
  if (game.type !== 'guess') return jsonError('Wrong endpoint');
  if (room.status !== 'playing') return jsonError('Game is not running', 409);
  const body = (await req.json().catch(() => null)) ?? {};
  if (!isCurrentRound(body.fromRound, room.current_round)) return jsonError('The round has changed. Refresh the room before acting.', 409);

  if (room.turn_player_id !== userId) return jsonError('Not your turn', 403);

  const state = room.round_state as {
    min: number;
    max: number;
    guesses: { by: string; name: string; value: number | string; dir: string }[];
    guessRound: number;
    turnCount?: number;
    openerId?: string;
    puzzleScores?: Record<string, number>;
  };
  const animal = game.slug === 'animal-guess';
  const hard = room.difficulty === 'hard';
  const turn = state.turnCount ?? state.guesses.length;
  if ((animal || hard || body.turn !== undefined) && body.turn !== turn)
    return jsonError('The turn has changed. Try again.', 409);
  // If score settlement failed after the last move, retry it without awarding twice.
  if (state.guesses.at(-1)?.dir === 'correct' && state.guessRound + 1 === room.total_rounds) {
    await finishGame(ctx);
    return NextResponse.json({ ok: true, dir: 'correct', finished: true });
  }
  const history = hard ? state.guesses.filter(g => g.by === userId) : state.guesses;
  const value = typeof body.value === 'string' ? body.value.trim().replace(/\s+/g, ' ') : body.value;
  if (animal) {
    if (typeof value !== 'string' || !/^[a-zA-Z][a-zA-Z -]{0,44}$/.test(value))
      return jsonError('Enter an animal name using letters, spaces or hyphens.');
    if (history.some(g => String(g.value).toLowerCase() === value.toLowerCase()))
      return jsonError('Already tried. Think of another animal.');
  } else {
    const { low, high } = guessRange({ ...state, guesses: history.map(g => ({ value: Number(g.value), dir: g.dir })) });
    if (typeof value !== 'number' || !Number.isInteger(value) || value < low || value > high)
      return jsonError(`Choose a whole number from ${low} to ${high}.`);
  }
  const { data: secretRow } = await admin
    .from('room_secrets')
    .select('secret')
    .eq('room_id', room.id)
    .single();
  const deck = secretRow?.secret?.deck;
  const secret = deck ? deck[state.guessRound] : secretRow?.secret?.value;
  const card = animal ? animalCards.find(a => a.name === secret) : null;
  if (animal ? !card : typeof secret !== 'number') return jsonError('Secret missing', 500);

  const dir = card ? (matchesAnimal(card, String(value)) ? 'correct' : 'miss')
    : value === secret ? 'correct' : value < secret ? 'higher' : 'lower';
  const log = [...state.guesses, { by: userId, name: me.display_name, value, dir }];
  // Free text has no natural turn limit. Keep at least ten attempts per seat for scoring.
  const guesses = animal ? log.slice(-Math.max(32, players.length * 12)) : log;

  if (dir !== 'correct') {
    const { error } = await admin
      .from('rooms')
      .update({
        round_state: { ...state, guesses, turnCount: turn + 1,
          ...(card ? animalHints(card, turn + 1, hard, players.length) : {}) },
        turn_player_id: nextTurnPlayer(players, userId),
      })
      .eq('id', room.id);
    if (error) return jsonError(error.message, 500);
    return NextResponse.json({ ok: true, dir });
  }

  // Correct: only count guesses the player could see (min 1, max 10).
  const points = numberPoints(history.length + 1);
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
    await finishGame(ctx);
    return NextResponse.json({ ok: true, dir, finished: true });
  }

  // An immutable deck makes retrying a failed room update safe, even for legacy rooms.
  if (!deck) {
    const numbers = Array.from({ length: room.total_rounds }, () => Math.floor(Math.random() * (state.max - state.min + 1)) + state.min);
    numbers[state.guessRound] = secret;
    const { error } = await admin.from('room_secrets').update({ secret: { value: secret, deck: numbers } }).eq('room_id', room.id);
    if (error) return jsonError('Could not prepare the next number. Please retry.', 503);
  }
  const openerId = nextPuzzleOpener(players, state.openerId, userId);
  const { error } = await admin
    .from('rooms')
    .update({
      round_state: {
        ...state,
        guesses: [],
        turnCount: 0,
        ...(animal ? animalHints(animalCards.find(a => a.name === deck[nextRound])!, 0, hard, players.length) : {}),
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
