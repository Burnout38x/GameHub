import { challengeBallots, challengeDecision, peerJudged } from '@/lib/two-minute';
import type { Game, Prompt, Room, RoomPlayer, RoundAnswer } from '@/lib/types';
import { activeAnswers } from './multiplayer-rules';
import { hasPicked } from '@/lib/truth-or-dare';
import { parseOnlineSiege, publicSiege } from '@/lib/fortress/online';
import { engineFor } from '@/lib/live/registry';

export function sanitizeSnapshot(
  input: { room: Room; game: Game; players: RoomPlayer[]; answers: RoundAnswer[]; prompt: Prompt | null },
  userId: string,
  secret: Record<string, any> = {},
) {
  const { game, players } = input;
  const room = { ...input.room, round_state: { ...input.room.round_state } };
  // Legacy rooms may still have this field; redact it too.
  delete room.round_state.usedRuleIds;
  delete room.round_state.reserve;
  delete room.round_state.openingScores;
  delete room.round_state.puzzleScores;
  delete room.round_state.nextTurn;
  if (room.status === 'finished' && room.round_state.closedReason) {
    // Closing a room does not count as consent to share unfinished private answers.
    room.round_state = { closedReason: room.round_state.closedReason };
    return { room, game, players, answers: [], prompt: null };
  }
  if (game.type === 'guess' && room.difficulty === 'hard') {
    const history = room.round_state.guesses;
    room.round_state.guesses = Array.isArray(history) ? history.filter(entry => entry.by === userId) : [];
  }
  if (game.type === 'chain' && room.round_state.challenge) {
    const challenge = room.round_state.challenge;
    // Other voters can see participation, but cannot copy a vote.
    room.round_state.challenge = {
      ...challenge,
      votes: Object.fromEntries(Object.keys(challenge.votes ?? {}).map(id => [id, true])),
    };
  }
  // Fortress Feud: replays are large (phones fetch them from the battle poll) and designs stay secret.
  if (game.type === 'battle') {
    const siege = parseOnlineSiege(room.round_state);
    if (siege) room.round_state = publicSiege(siege);
    else delete room.round_state.replay;
  }
  // Live games: each phone sees only its own view (no trivia answers, no other Whot hands).
  const live = engineFor(game.type, game.slug);
  if (live) {
    const state = room.status === 'lobby' ? null : live.parse(room.round_state);
    const { closedReason, nextRoomCode, setup } = room.round_state;
    room.round_state = {
      ...(state ? { view: live.view(state, userId, Date.now()) } : { setup: setup ?? null }),
      ...(closedReason ? { closedReason } : {}),
      ...(nextRoomCode ? { nextRoomCode } : {}),
    };
  }
  if (game.type === 'memory' && Array.isArray(room.round_state.cards)) {
    const state = room.round_state;
    const deck = secret?.cards ?? state.cards;
    const visible = new Set<number>(state.flipped ?? []);
    if (state.lastPair?.hideAt && state.lastPair.hideAt <= Date.now()) state.lastPair = null;
    if (state.lastPair) { visible.add(state.lastPair.a); visible.add(state.lastPair.b); }
    state.cards = state.cards.map((card: { matched: boolean }, index: number) =>
      card.matched || visible.has(index)
        ? { emoji: deck[index]?.emoji, name: deck[index]?.name, matched: card.matched }
        : { matched: false });
  }
  const revealed = room.round_phase === 'revealed';
  // Truth or Dare cards stay face down until the turn player picks a kind.
  const facedown = game.config?.pickTruthOrDare && !hasPicked(input.room.round_state, room.current_round);
  const prompt = input.prompt && !facedown ? { ...input.prompt, content: { ...input.prompt.content } } : null;
  if (prompt && !revealed) {
    delete prompt.content.answer;
    delete prompt.content.fact;
    // The admin editor saves the answer first. Remove that signal before the client shuffles.
    if (game.type === 'quiz' && Array.isArray(prompt.content.options)) {
      prompt.content.options = [...prompt.content.options].sort();
    }
  }
  const judging = peerJudged(game.slug);
  const visibleAnswers = judging ? challengeBallots(room, players, input.answers, game.slug) : activeAnswers(input.answers, players);
  if (judging && !revealed) room.round_state.challengeReady = !!challengeDecision(room, players, visibleAnswers, game.slug);
  // Keep individual ballots private after the group result is published.
  const answers = visibleAnswers.map((answer) =>
    revealed && !judging ? answer : {
      ...answer, answer: answer.profile_id === userId ? answer.answer : {}, is_correct: null, points: 0,
    });
  // A poll can arrive between individual score writes and the shared reveal.
  const opening = input.room.round_state?.openingScores;
  const visiblePlayers = !revealed && opening
    ? players.map(player => ({ ...player, score: opening[player.profile_id] ?? player.score }))
    : players;
  return { room, game, players: visiblePlayers, answers, prompt };
}
