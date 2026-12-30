import { peerJudged } from '@/lib/two-minute';
import { isSameOriginRequest } from '@/lib/server/request-origin';
import { withRoomLock } from '@/lib/server/room-lock';
export const maxDuration = 30;
import { NextResponse } from 'next/server';
import { loadRoomContext, jsonError, finishGame, nextTurnPlayer } from '@/lib/server/room-actions';
import { tallyChain, type ChainState } from '@/lib/server/chain-vote';
import { commitPuzzleMove } from '@/lib/server/puzzle-move';
import { revealRound } from '@/lib/server/round-scores';
import { isTurnBased, roundDeadline } from '@/lib/game-utils';
import { forfeitSiege, parseOnlineSiege } from '@/lib/fortress/online';
import { engineFor } from '@/lib/live/registry';
import type { LiveBase } from '@/lib/live/types';
import { finalCardResolved, resolvedLiveResult } from '@/lib/server/exit-results';
import { saveLive } from '@/lib/server/live-room';

/** POST /api/rooms/[code]/leave — leave the room; closes it if too few players remain. */
async function handlePost(_req: Request, { params }: { params: { code: string } }) {
  const ctx = await loadRoomContext(params.code);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId, room, game, players, me } = ctx;

  if (!me) return jsonError('You are not in this room', 403);
  if (room.status === 'finished') return NextResponse.json({ ok: true });

  if (room.status === 'lobby') {
    if (room.host_id === userId) {
      await admin
        .from('rooms')
        .update({
          status: 'finished',
          round_phase: 'revealed',
          round_state: { ...(room.round_state ?? {}), closedReason: 'host_left' },
        })
        .eq('id', room.id)
        .eq('status', 'lobby');
      return NextResponse.json({ ok: true, closed: true });
    }
    await admin.from('room_players').delete().eq('id', me.id);
    return NextResponse.json({ ok: true });
  }

  if (finalCardResolved(game.type, room)) {
    await finishGame(ctx);
    return NextResponse.json({ ok: true, finished: true });
  }

  if (game.type === 'market') {
    const { data, error } = await admin.rpc('leave_market_match', { target_room_id: room.id, actor_id: userId });
    if (error) return jsonError('Could not leave the market. Please retry.', 500);
    if (!data) return jsonError('This room changed. Please refresh.', 409);
    return NextResponse.json({ ok: true, closed: true });
  }

  // Walking out of a duel concedes it, so rage-quitting cannot protect a streak.
  if (game.type === 'battle') {
    const siege = parseOnlineSiege(room.round_state);
    const settled = siege ? forfeitSiege(siege, userId) : null;
    if (siege && settled) {
      const { data, error } = await admin.rpc('finish_battle_room', {
        target_room_id: room.id, expected_version: siege.version, next_state: settled.siege,
        scores: settled.scores, winners: settled.winners,
      });
      if (error) return jsonError('Could not leave the battle. Please retry.', 500);
      if (!data) return jsonError('This battle changed. Please refresh.', 409);
      return NextResponse.json({ ok: true, closed: true });
    }
  }

  // Playing: remove the player (their answers/score history stays), then keep the game sane.
  const remaining = players.filter((p) => p.profile_id !== userId);

  // Recount any votes before removing the seat. A departure can settle the final word.
  if (game.type === 'chain' && remaining.length >= 2) {
    const state = room.round_state as unknown as ChainState;
    const next = state.challenge ? tallyChain(state, remaining, room.answer_seconds) : { ...state };
    const finish = !!state.finalReview && !next.challenge &&
      (!!state.challenge || remaining.length < 3 || state.chain.at(-1)?.by === userId);
    const pass = room.turn_player_id === userId;
    if (pass && room.answer_seconds && !state.finalReview) next.deadline = roundDeadline(room.answer_seconds);
    return commitPuzzleMove(ctx, {
      leaving: userId, state: next, finish,
      turn: pass ? nextTurnPlayer(players, userId) : room.turn_player_id,
    });
  }

  // Live games drop the player from the match itself, so turns and rounds carry on without them.
  const live = engineFor(game.type, game.slug);
  const liveState = live?.parse(room.round_state);
  if (live && liveState) {
    const liveCtx = { engine: live, state: liveState };
    const finish = async (state: LiveBase, winners?: string[]) => {
      const saved = await saveLive(ctx, liveCtx, state, winners);
      if (saved === 'error') return jsonError('Could not leave the game. Please retry.', 500);
      if (saved === 'conflict') return jsonError('This game changed. Please refresh.', 409);
      return NextResponse.json({ ok: true, closed: true });
    };
    const resolved = resolvedLiveResult(liveCtx);
    if (resolved) return finish(resolved);
    const update = live.remove(liveState, userId, Date.now());
    if ('error' in update) return jsonError(update.error, 409);
    if (remaining.length < 2) {
      // Walking out of a match that is properly under way concedes it; an early exit just closes the room.
      if (remaining.length === 1 && live.progressed(liveState)) {
        return finish({ ...update.state, ended: true }, [remaining[0].profile_id]);
      }
    } else {
      // The room lock serialises every live move, so this save cannot race another one.
      // If that was the final round, the result is recorded for everyone, the leaver included.
      const saved = await saveLive(update.state.ended ? ctx : { ...ctx, players: remaining }, liveCtx, update.state);
      if (saved === 'error') return jsonError('Could not leave the game. Please retry.', 500);
      if (saved === 'conflict') return jsonError('This game changed. Please refresh.', 409);
      // A departure can finish the final shared word or skip the last unplayed turn.
      // Keep the rematch button available to a player still in the room.
      if (room.host_id === userId) await admin.from('rooms').update({ host_id: remaining[0].profile_id }).eq('id', room.id);
      if (saved === 'finished') return NextResponse.json({ ok: true, closed: true });
      await admin.from('room_players').delete().eq('id', me.id);
      return NextResponse.json({ ok: true });
    }
  }
  await admin.from('room_players').delete().eq('id', me.id);

  if (remaining.length < 2) {
    // Aborted game: close without finishGame() so no stats/achievements are recorded.
    await admin
      .from('rooms')
      .update({
        status: 'finished',
        round_phase: 'revealed',
        winner_ids: [],
        round_state: { ...(room.round_state ?? {}), closedReason: 'not_enough_players' },
      })
      .eq('id', room.id)
      .eq('status', 'playing');
    return NextResponse.json({ ok: true, closed: true });
  }

  const updates: Record<string, any> = {};
  if (room.host_id === userId) updates.host_id = remaining[0].profile_id;
  const cards = game.type === 'quiz' || game.type === 'prompt';
  const turnBased = isTurnBased(game.slug, game.type, room.mode);
  if (cards && turnBased && room.round_phase === 'revealed') {
    // The old turn is over. Advancing again must not skip the incoming player.
    if ((room.round_state?.nextTurn ?? room.turn_player_id) === userId)
      updates.round_state = { ...room.round_state, nextTurn: nextTurnPlayer(players, userId) };
  } else if (room.turn_player_id === userId) {
    updates.turn_player_id = nextTurnPlayer(players, userId);
    if (cards && turnBased) {
      updates.round_state = {
        ...room.round_state,
        ...(room.answer_seconds ? { deadline: roundDeadline(room.answer_seconds) } : {}),
        ...(game.config?.timerSeconds ? { challengeDeadline: null } : {}),
        ...(game.config?.pickTruthOrDare ? { pick: null } : {}),
      };
    }
    if (game.type === 'memory') updates.round_state = { ...room.round_state, flipped: [], lastPair: null };
  }
  if (Object.keys(updates).length > 0) {
    // current_round guard: a concurrent advance already set a fresh turn — let it win.
    const { error } = await admin.from('rooms').update(updates).eq('id', room.id).eq('current_round', room.current_round);
    if (error) return jsonError('Could not update this room.', 503);
  }
  // A departing judge can change the majority. Re-evaluate with only the seats still present.
  if (cards && (!turnBased || (peerJudged(game.slug) && room.turn_player_id !== userId)) && room.round_phase === 'answering')
    await revealRound({ ...ctx, players: remaining });
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request, context: { params: Promise<{ code: string }> }) {
  if (!isSameOriginRequest(req)) return jsonError('Request origin not allowed', 403);
  const params = await context.params;
  return withRoomLock(params.code, () => handlePost(req as never, { params }));
}
