import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { loadRoomContext, jsonError } from '@/lib/server/room-actions';
import { sanitizeSnapshot } from '@/lib/server/room-snapshot';

export const dynamic = 'force-dynamic';

/** The only player-facing room read: hidden answers never leave the server. */
export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  const params = await context.params;
  const ctx = await loadRoomContext(params.code);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, room, game, players, me, userId } = ctx;
  if (!me && room.status !== 'lobby') return jsonError('This room is for its players. Ask the host for a new game.', 403);
  const promptId = room.status === 'playing' ? room.prompt_ids?.[room.current_round] : null;
  const [answers, deck, prompt] = await Promise.all([
    room.status !== 'lobby'
      ? admin.from('round_answers').select('*').eq('room_id', room.id).eq('round_index', room.current_round)
      : null,
    game.type === 'memory' && Array.isArray(room.round_state?.cards)
      ? admin.from('room_secrets').select('secret').eq('room_id', room.id).maybeSingle()
      : null,
    promptId ? admin.from('prompts').select('*').eq('id', promptId).single() : null,
  ]);
  if (answers?.error || deck?.error || prompt?.error) return jsonError('Could not load the room. Please retry.', 503);
  const body = JSON.stringify(sanitizeSnapshot({
    room, game, players, answers: answers?.data ?? [], prompt: prompt?.data ?? null,
  }, userId, deck?.data?.secret));
  // Hash the authenticated player's redacted view, including time-dependent reveals.
  const tag = `W/"${createHash('sha256').update(body).digest('base64url')}"`;
  // Keep timing out of the ETag so a cached board can still re-sync the countdown.
  const headers = { 'Cache-Control': 'private, no-store', ETag: tag, 'X-Room-Time': String(Date.now()) };
  if (request.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers });
  return new Response(body, { headers: { ...headers, 'Content-Type': 'application/json' } });
}
