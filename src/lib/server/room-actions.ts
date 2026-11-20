import { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Game, Room, RoomPlayer } from '@/lib/types';

export interface RoomContext {
  admin: SupabaseClient;
  userId: string;
  room: Room;
  game: Game;
  players: RoomPlayer[];
  me: RoomPlayer | undefined;
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Authenticates the caller and loads room + game + players. */
export async function loadRoomContext(code: string): Promise<RoomContext | NextResponse> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonError('Not logged in', 401);

  const admin = createAdminClient();
  const { data, error } = await admin.from('rooms')
    .select('*, games(*), room_players(*)')
    .eq('code', code.toUpperCase())
    .order('joined_at', { referencedTable: 'room_players' })
    .maybeSingle();
  if (error) return jsonError('Could not load the room. Please retry.', 503);
  if (!data) return jsonError('Room not found', 404);
  const { games, room_players, ...room } = data;
  if (!games) return jsonError('Game not found', 404);
  const list = room_players as RoomPlayer[];
  return {
    admin,
    userId: user.id,
    room: room as Room,
    game: games as Game,
    players: list,
    me: list.find((p) => p.profile_id === user.id),
  };
}

export { nextTurnPlayer } from '@/lib/game-utils';

/** Ends the game: winners, match history, lifetime stats, streaks, achievements. */
export async function finishGame(ctx: RoomContext) {
  const { error } = await ctx.admin.rpc('finish_room_game', { target_room_id: ctx.room.id });
  if (error) throw new Error('Could not save the game result. Please retry.');
}
