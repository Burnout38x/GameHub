import { priorRuleExample } from '@/lib/round-rules';
import { isCurrentRound, nextPuzzleOpener } from '@/lib/server/multiplayer-rules';
import { withRoomLock } from '@/lib/server/room-lock';
export const maxDuration = 30;
import { NextRequest, NextResponse } from 'next/server';
import { loadRoomContext, jsonError, finishGame, nextTurnPlayer } from '@/lib/server/room-actions';
import { buildRuleRound } from '@/lib/server/rule-round';
import { RULES, ruleAccepts, validRuleExample } from '@/lib/local-games/rule-bank';

/**
 * POST /api/rooms/[code]/rule — Rule Discoverer. The hidden rule id lives in
 * room_secrets. On your turn: test one example ({ test }) or identify the rule
 * ({ guessId }). Correct guess +5, wrong guess -1 and the turn passes.
 */
async function handlePost(req: NextRequest, { params }: { params: { code: string } }) {
  const ctx = await loadRoomContext(params.code);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId, room, game, players, me } = ctx;

  if (!me) return jsonError('You are not in this room', 403);
  if (game.type !== 'rule') return jsonError('Wrong endpoint');
  if (room.status !== 'playing') return jsonError('Game is not running', 409);
  if (room.turn_player_id !== userId) return jsonError('Not your turn', 403);

  const body = (await req.json().catch(() => null)) ?? {};
  if (!isCurrentRound(body.fromRound, room.current_round)) return jsonError('The round has changed. Refresh the room before acting.', 409);
  const state = room.round_state as {
    kind: string;
    evidence: { value: string; accepted: boolean; system: boolean; by?: string }[];
    choices: { id: string; name: string; desc: string }[];
    ruledOut?: string[];
    ruleRound: number;
    openerId?: string;
    puzzleScores?: Record<string, number>;
  };

  const { data: secretRow } = await admin
    .from('room_secrets')
    .select('secret')
    .eq('room_id', room.id)
    .single();
  const rule = RULES.find((r) => r.id === secretRow?.secret?.ruleId);
  if (!rule) return jsonError('Rule missing', 500);

  // ----- Test an example -----
  if (typeof body.test === 'string') {
    const value = body.test.trim();
    if (!value || value.length > 30) return jsonError('Enter a short word or number to test');
    if (!validRuleExample(rule.kind, value))
      return jsonError(rule.kind === 'number' ? 'Use a whole number between −1 billion and 1 billion.' : 'Use one word with letters A–Z.');
    const previous = priorRuleExample(rule.kind, state.evidence, value);
    if (previous) return jsonError(`Already ${previous.accepted ? 'accepted' : 'rejected'}. Try a new example.`, 409);
    const accepted = ruleAccepts(rule, value);
    const { error } = await admin
      .from('rooms')
      .update({
        round_state: {
          ...state,
          evidence: [...state.evidence, { value, accepted, system: false, by: me.display_name }],
          lastGuess: null,
        },
        turn_player_id: nextTurnPlayer(players, userId),
      })
      .eq('id', room.id);
    if (error) return jsonError(error.message, 500);
    return NextResponse.json({ ok: true, accepted });
  }

  // ----- Guess the rule -----
  if (typeof body.guessId !== 'string') return jsonError('Test an example or guess the rule');
  const picked = state.choices.find((c) => c.id === body.guessId);
  if (!picked) return jsonError('Pick one of the listed rules');

  if (state.ruledOut?.includes(picked.id)) return jsonError('That rule was already ruled out.', 409);

  const correct = picked.id === rule.id;
  const points = 5;
  const before = state.puzzleScores?.[userId] ?? me.score;
  const score = correct ? before + points : Math.max(0, before - 1);
  const puzzleScores = { ...state.puzzleScores, [userId]: score };
  const { error: scoreError } = await admin.from('room_players').update({ score }).eq('id', me.id);
  if (scoreError) return jsonError('Could not save the score. Please retry.', 503);
  if (!correct) {
    const { error } = await admin
      .from('rooms')
      .update({
        round_state: {
          ...state,
          puzzleScores,
          ruledOut: [...(state.ruledOut ?? []), picked.id],
          lastGuess: { name: me.display_name, ruleName: picked.name, lostPoint: before > 0 },
        },
        turn_player_id: nextTurnPlayer(players, userId),
      })
      .eq('id', room.id);
    if (error) return jsonError(error.message, 500);
    return NextResponse.json({ ok: true, correct: false });
  }

  const lastResult = { name: me.display_name, ruleName: rule.name, ruleDesc: rule.desc, points };

  const nextRound = state.ruleRound + 1;
  if (nextRound >= room.total_rounds) {
    const { error: saveError } = await admin
      .from('rooms')
      .update({ round_state: { ...state, lastResult, lastGuess: null } })
      .eq('id', room.id);
    if (saveError) return jsonError('Could not save the last rule. Please retry.', 503);
    const { data: fresh } = await admin
      .from('room_players')
      .select('*')
      .eq('room_id', room.id)
      .order('joined_at');
    await finishGame({ ...ctx, players: fresh ?? players });
    return NextResponse.json({ ok: true, correct: true, finished: true });
  }

  const next = buildRuleRound(secretRow?.secret?.usedRuleIds ?? []);
  const { error: secretError } = await admin.from('room_secrets').update({ secret: { ruleId: next.ruleId, usedRuleIds: next.usedRuleIds } }).eq('room_id', room.id);
  if (secretError) return jsonError('Could not prepare the next rule. Please retry.', 503);
  const openerId = nextPuzzleOpener(players, state.openerId, userId);
  const { error } = await admin
    .from('rooms')
    .update({
      round_state: { ...next.state, ruleRound: nextRound, lastResult, lastGuess: null, openerId, puzzleScores },
      turn_player_id: openerId,
      current_round: nextRound,
    })
    .eq('id', room.id);
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ ok: true, correct: true, points });
}

export async function POST(req: Request, context: { params: Promise<{ code: string }> }) {
  const params = await context.params;
  return withRoomLock(params.code, () => handlePost(req as never, { params }));
}
