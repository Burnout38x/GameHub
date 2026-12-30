import { AFTER_DARK_NOTICE, RETIRED_AFTER_DARK } from '@/lib/game-visibility';
import { withRoomLock } from '@/lib/server/room-lock';
export const maxDuration = 30;
import { NextResponse } from 'next/server';
import { loadRoomContext, jsonError } from '@/lib/server/room-actions';
import { codeTurnLimit } from '@/lib/round-rules';
import { deckKind, uniqueCards } from '@/lib/server/multiplayer-rules';
import { openingScores } from '@/lib/server/round-scores';
import { shuffle, chainTurnCount, ruleRoundCount, spotlightRoundCount, roundDeadline, isTurnBased, minimumRoomPlayers, roomCapacity } from '@/lib/game-utils';
import { createMarketDay } from '@/lib/market-day';
import { animalCards, animalHints, dealAnimals } from '@/lib/server/animal-cards';
import { randomInt } from 'node:crypto';
import { buildRuleRound } from '@/lib/server/rule-round';
import { createOnlineSiege } from '@/lib/fortress/online';
import { battleAiLevel } from '@/lib/fortress/rooms';
import { isUntimedPairGame } from '@/lib/live/types';
import { engineFor } from '@/lib/live/registry';

/** POST /api/rooms/[code]/start — host starts the game. */
async function handlePost(_req: Request, { params }: { params: { code: string } }) {
  const ctx = await loadRoomContext(params.code);
  if (ctx instanceof NextResponse) return ctx;
  const { admin, userId, room, game, players } = ctx;

  if (room.host_id !== userId) return jsonError('Only the host can start', 403);
  if (room.status !== 'lobby') return jsonError('Already started', 409);
  if (game.slug === RETIRED_AFTER_DARK) return jsonError(AFTER_DARK_NOTICE, 410);
  if (players.length < 1) return jsonError('No players');
  if (game.type === 'predict' && players.length !== 2)
    return jsonError('This game needs exactly 2 players', 409);
  if (players.length < minimumRoomPlayers(game.type, game.slug))
    return jsonError('This game needs at least 2 players', 409);

  if (players.length > roomCapacity(game.type, game.slug, room.seat_limit))
    return jsonError('The room has more players than available seats.', 409);
  if (game.type === 'solo') return jsonError('This is a solo game', 409);
  if (game.type === 'market' && (players.length < 2 || players.length > 4)) return jsonError('Market Day needs 2–4 players', 409);
  if (game.type === 'battle' && players.length !== 2) return jsonError('Fortress Feud needs exactly 2 players', 409);

  // In a shared puzzle, opening can help or hurt depending on the board.
  const randomOpener = ['memory', 'guess', 'code', 'rule'].includes(game.type);
  const firstTurn = players[randomOpener ? randomInt(players.length) : 0].profile_id;
  const update: Record<string, any> = {
    status: 'playing',
    current_round: 0,
    round_phase: 'answering',
    turn_player_id: firstTurn,
  };

  const live = engineFor(game.type, game.slug);
  if (live) {
    if (players.length < live.minPlayers || players.length > live.maxPlayers)
      return jsonError(live.minPlayers === live.maxPlayers ? `This game needs exactly ${live.minPlayers} players` : `This game needs ${live.minPlayers}–${live.maxPlayers} players`, 409);
    let setup = room.round_state?.setup;
    if (players.length === 2 && isUntimedPairGame(game.type) && !['bank-shot-bay', 'tidebound'].includes(game.slug)) {
      // Read only deck history for these same two people, including games in a fresh room.
      const { data: previous, error } = await admin.from('rooms')
        .select('seen:round_state->seen, first:room_players!inner(profile_id), second:room_players!inner(profile_id)')
        .eq('game_id', game.id).eq('status', 'finished').eq('round_state->>ended', 'true')
        .eq('first.profile_id', players[0].profile_id).eq('second.profile_id', players[1].profile_id)
        .order('created_at', { ascending: false }).order('id').limit(1).maybeSingle();
      if (error) return jsonError('Could not deal your cards. Please try again.', 503);
      setup = { mode: setup?.mode, seen: previous?.seen ?? [] };
    }
    const created = live.create({
      players: players.map(p => ({ id: p.profile_id, name: p.display_name })),
      setup: live.parseSetup(setup),
      difficulty: room.difficulty, mode: room.mode, rounds: room.total_rounds, seconds: room.answer_seconds,
      seed: randomInt(1, 2147483647), now: Date.now(),
    });
    if ('error' in created) return jsonError(created.error, 409);
    update.round_state = game.type === 'racing' || game.type === 'lagoon'
      ? { ...created, stream: crypto.randomUUID() } : created;
    update.total_rounds = live.rounds(created);
  } else if (game.type === 'battle') {
    update.total_rounds = 1;
    update.round_state = createOnlineSiege(room.mode === 'coop' ? 'coop' : 'duel', battleAiLevel(room.difficulty), players.map(p => p.profile_id), randomInt(1, 2147483647), Date.now());
  } else if (game.type === 'market') {
    update.total_rounds = 10;
    update.round_state = createMarketDay(players.map(p => p.profile_id), randomInt(1, 2147483647));
  } else if (game.type === 'quiz' || game.type === 'prompt' || game.type === 'predict') {
    let q = admin.from('prompts').select('id,content').eq('game_id', game.id);
    if (room.difficulty !== 'mixed') q = q.eq('difficulty', room.difficulty);
    const { data, error: deckError } = await q;
    if (deckError) return jsonError('Could not load the deck. Please try again.', 503);
    const prompts = uniqueCards(deckKind(game), data ?? []);
    if (!prompts.length)
      return jsonError('No playable cards in this deck. Choose another difficulty or ask the host to add cards.', 409);
    const equalTurns = isTurnBased(game.slug, game.type, room.mode) && players.length > 1;
    if (equalTurns && prompts.length < players.length)
      return jsonError(`Only ${prompts.length} distinct ${prompts.length === 1 ? 'card is' : 'cards are'} available. ${room.difficulty !== 'mixed' ? 'Try Mixed difficulty or invite fewer players.' : 'Use a smaller group or add more cards.'}`, 409);
    const target = equalTurns
        ? spotlightRoundCount(room.total_rounds, players.length, prompts.length) // equal turns each
        : room.total_rounds;
    const deck = shuffle(prompts.map((p) => p.id));
    const ids = deck.slice(0, target);
    update.prompt_ids = ids;
    update.total_rounds = ids.length;
    // Truth or Dare keeps the rest of the deck so each pick can draw the chosen kind.
    update.round_state = game.type === 'predict'
      ? { openingScores: openingScores(players), stage: game.config?.freeText ? 'collect' : 'subject' }
      : {
          openingScores: openingScores(players),
          ...(game.config?.pickTruthOrDare ? { reserve: deck.slice(target, target + 200) } : {}),
          ...(room.answer_seconds ? { deadline: roundDeadline(room.answer_seconds) } : {}),
        };
  } else if (game.type === 'memory') {
    const themes: Record<string, [string, string][]> = game.config?.themes ?? {};
    const themeNames = Object.keys(themes);
    if (themeNames.length === 0) return jsonError('Memory game has no themes configured', 409);
    const selected = room.round_state?.theme;
    const fullSize = themeNames.filter(name => Array.isArray(themes[name]) && themes[name].length >= room.total_rounds);
    const pool = fullSize.length ? fullSize : themeNames;
    const theme = typeof selected === 'string' && themeNames.includes(selected)
      ? selected : pool[Math.floor(Math.random() * pool.length)];
    if (!Array.isArray(themes[theme]) || themes[theme].length < 1) return jsonError('Memory theme needs at least one pair', 409);
    const pairCount = Math.min(Math.max(room.total_rounds, 4), 20, themes[theme].length);
    const chosen = shuffle(themes[theme]).slice(0, pairCount);
    const cards = shuffle(
      chosen.flatMap(([emoji, name]) => [
        { emoji, name, matched: false },
        { emoji, name, matched: false },
      ])
    );
    const { error: deckError } = await admin.from('room_secrets').upsert({ room_id: room.id, secret: { cards } });
    if (deckError) return jsonError('Could not prepare the memory board', 500);
    update.total_rounds = pairCount;
    update.round_state = { theme, cards: cards.map(() => ({ matched: false })), flipped: [], lastPair: null, moves: 0, matched: 0, puzzleScores: openingScores(players) };
  } else if (game.type === 'guess') {
    const min = game.config?.min ?? 1;
    const hard = room.difficulty === 'hard';
    const animal = game.slug === 'animal-guess';
    const max = hard ? 1000 : game.config?.max ?? 100;
    const count = Math.min(10, room.total_rounds);
    const deck = animal ? dealAnimals(hard, count, Math.random)
      : Array.from({ length: count }, () => randomInt(min, max + 1));
    update.total_rounds = count;
    update.round_state = {
      min, max, guesses: [], turnCount: 0, guessRound: 0, openerId: firstTurn, puzzleScores: openingScores(players),
      ...(animal ? animalHints(animalCards.find(a => a.name === deck[0])!, 0, hard, players.length) : {}),
    };
    const { error: secretError } = await admin
      .from('room_secrets')
      .upsert({ room_id: room.id, secret: { value: deck[0], deck } });
    if (secretError) return jsonError('Could not prepare the round. Please try again.', 500);
  } else if (game.type === 'code') {
    // Code length comes from the difficulty choice: easy=4, mixed=5, hard=6 digits.
    const length = room.difficulty === 'easy' ? 4 : room.difficulty === 'hard' ? 6 : 5;
    const digits = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, length);
    update.total_rounds = Math.min(room.total_rounds, 5);
    update.round_state = {
      length,
      guesses: [],
      guessRound: 0,
      turnCount: 0,
      maxTurns: codeTurnLimit(game.config?.maxTurns, players.length),
      openerId: firstTurn,
      puzzleScores: openingScores(players),
    };
    const { error: secretError } = await admin.from('room_secrets').upsert({ room_id: room.id, secret: { code: digits } });
    if (secretError) return jsonError('Could not prepare the round. Please try again.', 500);
  } else if (game.type === 'rule') {
    const { ruleId, state, usedRuleIds } = buildRuleRound([]);
    update.total_rounds = ruleRoundCount(room.total_rounds, players.length);
    update.round_state = { ...state, ruleRound: 0, openerId: firstTurn, puzzleScores: openingScores(players) };
    const { error: secretError } = await admin.from('room_secrets').upsert({ room_id: room.id, secret: { ruleId, usedRuleIds } });
    if (secretError) return jsonError('Could not prepare the round. Please try again.', 500);
  } else if (game.type === 'chain') {
    const starters: string[] = game.config?.starters ?? ['ocean', 'music', 'fire', 'dream', 'travel'];
    if (!starters.length) return jsonError('Word Chain needs a starter word', 409);
    update.total_rounds = chainTurnCount(room.total_rounds, players.length);
    update.round_state = {
      chain: [{ word: starters[Math.floor(Math.random() * starters.length)], by: null, name: null }],
      turnIndex: 0,
      challenge: null,
      puzzleScores: openingScores(players),
      ...(room.answer_seconds ? { deadline: roundDeadline(room.answer_seconds) } : {}),
    };
  }

  const { error } = await admin.from('rooms').update(update).eq('id', room.id).eq('status', 'lobby');
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request, context: { params: Promise<{ code: string }> }) {
  const params = await context.params;
  return withRoomLock(params.code, () => handlePost(req as never, { params }));
}
