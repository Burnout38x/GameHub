import { AFTER_DARK_NOTICE, RETIRED_AFTER_DARK } from '@/lib/game-visibility';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { deckKind, uniqueCards } from '@/lib/server/multiplayer-rules';
import { roomCapacity, generateRoomCode, spotlightEligible, spotlightRoundCount } from '@/lib/game-utils';
import { jsonError } from '@/lib/server/room-actions';
import { isSameOriginRequest } from '@/lib/server/request-origin';
import { roomPace } from '@/lib/room-settings';
import { isRecord } from '@/lib/live/types';
import { engineFor } from '@/lib/live/registry';

/** POST /api/rooms — create a room and add the host as first player. */
export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return jsonError('Request origin not allowed', 403);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonError('Not logged in', 401);

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonError('Invalid room settings');
  const {
    gameId,
    difficulty = 'mixed',
    totalRounds = 10,
    mode = 'classic',
    isPublic = false,
    answerSeconds = null,
    rematchOf,
    setup,
  } = body;
  if (typeof gameId !== 'string' || !gameId) return jsonError('gameId is required');
  if (!['easy', 'hard', 'mixed'].includes(difficulty)) return jsonError('Bad difficulty');
  if (typeof isPublic !== 'boolean') return jsonError('Choose private or public visibility');
  if (!Number.isInteger(totalRounds) || totalRounds < 1) return jsonError('Choose a valid game length');
  if (answerSeconds !== null && (!Number.isInteger(answerSeconds) || answerSeconds < 1))
    return jsonError('Choose a valid timer');
  const rounds = Math.min(100, totalRounds);
  const timer = answerSeconds === null ? null : Math.min(120, Math.max(5, answerSeconds));

  const admin = createAdminClient();
  const { data: game, error: gameError } = await admin
    .from('games')
    .select('id, slug, type, is_active, config')
    .eq('id', gameId)
    .maybeSingle();
  if (gameError) return jsonError('Could not load this game. Try again.', 503);
  if (game?.slug === RETIRED_AFTER_DARK) return jsonError(AFTER_DARK_NOTICE, 410);
  if (game?.type === 'solo') return jsonError('Open this game from the solo library');
  if (!game || !game.is_active) return jsonError('Game not found', 404);
  const isBattle = game.type === 'battle';
  // Battles default to a head-to-head duel when a client sends the generic mode.
  const roomMode = isBattle && mode === 'classic' ? 'duel' : mode;
  if (!(isBattle ? ['duel', 'coop'] : ['classic', 'spotlight']).includes(roomMode)) return jsonError('Bad mode');
  if (mode === 'spotlight' && !spotlightEligible(game.slug, game.type))
    return jsonError('Spotlight mode is not available for this game');
  const max = roomCapacity(game.type, game.slug);
  const adjustable = game.type === 'guess' || (game.type === 'duet' && max > 2);
  const seats = body.seatLimit === undefined ? max : body.seatLimit;
  if (adjustable && (!Number.isInteger(seats) || seats < 2 || seats > max))
    return jsonError(`Choose a room limit of 2 to ${max} players.`);
  const live = engineFor(game.type, game.slug);
  if (timer && game.type !== 'quiz' && game.type !== 'chain' && !live)
    return jsonError('Timers are not available for this game');

  const pace = roomPace(game.type, rounds, timer);
  const theme = game.type === 'memory' && isRecord(setup) ? setup.theme : undefined;
  if (theme !== undefined && (typeof theme !== 'string' || !Array.isArray(game.config?.themes?.[theme]) ||
      game.config.themes[theme].length < pace.total_rounds)) {
    return jsonError('Choose a card theme with enough pairs for this board.');
  }
  const roomDifficulty = game.type === 'guess' && difficulty !== 'hard' ? 'easy'
    : game.config?.pickTruthOrDare && body.difficulty === undefined ? 'easy' : difficulty;
  if (['quiz', 'prompt', 'predict'].includes(game.type)) {
    let query = admin.from('prompts').select('content').eq('game_id', gameId);
    if (roomDifficulty !== 'mixed') query = query.eq('difficulty', roomDifficulty);
    const { data, error } = await query;
    if (error) return jsonError('Could not check the deck. Try again.', 503);
    const count = uniqueCards(deckKind(game), data ?? []).length;
    if (!count) return jsonError('No playable cards in this deck. Try another difficulty or game.', 409);
    if (game.type === 'predict' && count < 2)
      return jsonError('Partner games need two distinct questions. Try another deck.', 409);
    pace.total_rounds = game.type === 'predict'
      ? spotlightRoundCount(pace.total_rounds, 2, count)
      : Math.min(count, pace.total_rounds);
  }

  // Only a completed match owned by this host can advertise a follow-up room.
  const previous = typeof rematchOf === 'string' ? (await admin.from('rooms')
    .select('id, round_state').eq('id', rematchOf).eq('host_id', user.id)
    .eq('game_id', gameId).eq('status', 'finished').maybeSingle()).data : null;
  if (rematchOf != null && (!previous || previous.round_state?.closedReason))
    return jsonError('This game cannot be rematched.', 409);
  if (previous?.round_state?.nextRoomCode) {
    const { data: existing } = await admin.from('rooms').select('code').eq('code', previous.round_state.nextRoomCode)
      .eq('host_id', user.id).eq('game_id', gameId).eq('status', 'lobby').maybeSingle();
    if (existing) return NextResponse.json({ code: existing.code });
  }

  const { data: profile } = await admin
    .from('profiles')
    .select('username')
    .eq('id', user.id)
    .single();

  // Retry on the (rare) code collision.
  let room = null;
  for (let attempt = 0; attempt < 5 && !room; attempt++) {
    const { data, error } = await admin
      .from('rooms')
      .insert({
        code: generateRoomCode(),
        host_id: user.id,
        game_id: gameId,
        difficulty: roomDifficulty,
        mode: roomMode,
        is_public: isPublic,
        ...(adjustable ? { seat_limit: seats } : {}),
        ...pace,
        ...(live ? { round_state: { setup: live.parseSetup(setup) } } : {}),
        ...(theme ? { round_state: { theme } } : {}),
      })
      .select()
      .single();
    if (!error) room = data;
    else if (!error.message.includes('duplicate')) return jsonError(error.message, 500);
  }
  if (!room) return jsonError('Could not create room, try again', 500);

  const { error: hostError } = await admin.from('room_players').insert({
    room_id: room.id,
    profile_id: user.id,
    display_name: profile?.username ?? 'Host',
  });

  if (hostError) {
    await admin.from('rooms').delete().eq('id', room.id);
    return jsonError('Could not add you to the room. Please try again.', 500);
  }

  // Rematch: stamp the old room so everyone still on its end screen can follow along.
  if (previous) {
    // Only one of two simultaneous host requests may publish its room.
    const oldCode = previous.round_state?.nextRoomCode;
    const stamp = admin.from('rooms')
      .update({ round_state: { ...previous.round_state, nextRoomCode: room.code } })
      .eq('id', previous.id).eq('status', 'finished');
    const { data, error } = await (oldCode
      ? stamp.eq('round_state->>nextRoomCode', oldCode)
      : stamp.is('round_state->>nextRoomCode', null)).select('id');
    if (error || !data?.length) {
      await admin.from('rooms').delete().eq('id', room.id);
      if (!error) {
        const { data: current } = await admin.from('rooms').select('round_state')
          .eq('id', previous.id).maybeSingle();
        const code = current?.round_state?.nextRoomCode;
        if (code && code !== oldCode) return NextResponse.json({ code });
      }
      return jsonError('Could not share the rematch. Please try again.', 503);
    }
  }

  return NextResponse.json({ code: room.code });
}
