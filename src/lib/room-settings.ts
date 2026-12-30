import type { Game, Room } from './types';
import { minimumRoomPlayers, roomCapacity, isTurnBased } from './game-utils';
import { pairRules, pairLength } from './pairs/types';
import { gameLength } from './duet/types';
import { tripLength } from './postcards/types';
import { MAX_QUESTIONS, MIN_QUESTIONS, DEFAULT_SECONDS } from './bowl/view';
import { MAX_ROUNDS, MIN_ROUNDS, DEFAULT_CHOOSE_SECONDS } from './dilemma/view';
import { MAX_HANDS, TURN_SECONDS } from './whot/view';

type GameKey = Pick<Game, 'slug' | 'type'>;

export function playerRange(game: GameKey) {
  const min = minimumRoomPlayers(game.type, game.slug);
  const max = roomCapacity(game.type, game.slug);
  return (min === max ? String(min) : `${min}–${max}`) + ' players';
}

export function roundUnit(game: GameKey) {
  if (game.type === 'memory') return 'pair';
  if (game.type === 'market') return 'day';
  if (game.type === 'code') return 'code';
  if (game.type === 'rule') return 'rule';
  if (game.type === 'chain' || (game.type === 'prompt' && isTurnBased(game.slug, game.type))) return 'turn';
  if (game.type === 'predict' || game.type === 'quiz' || game.type === 'bowl') return 'question';
  if (game.type === 'prompt') return 'prompt';
  if (game.type === 'racing') return 'race';
  if (game.type === 'lagoon') return 'scene';
  if (game.type === 'whot') return 'hand';
  if (game.type === 'duet') return 'card';
  if (game.type === 'postcard') return 'stop';
  if (game.type === 'dilemma') return 'situation';
  return 'round';
}

export function roomLength(game: GameKey, rounds: number) {
  if (pairRules[game.slug]) return pairLength(game.slug, rounds);
  return `${rounds} ${roundUnit(game)}${rounds === 1 ? '' : 's'}`;
}

const instructions: Record<string, string> = {
  'lagoon-launch': 'Pull the bird back and release. Tap in flight for a special move. Take one shot each per scene. Highest total wins.',
  'eko-circuit': 'Race head to head on the Lagos waterfront. Take the teal line through bends for a boost and time your pass on the straight.',
  'doctor-dash': 'Choose the correct answer for a point. Check the medical fact after the reveal.',
  'emoji-movie': 'Read the emoji clue and pick the film. You can ask for a hint before locking in.',
  'riddle-rush': 'Solve the riddle and lock in one answer. Each correct choice earns a point.',
  'movie-trivia': 'Pick the correct film fact for one point. Answers stay hidden until the reveal.',
  'mystery-card': 'Use the clues to identify the hidden thing. Each correct guess earns a point.',
  'reverse-definition': 'Work backwards from the description to the word. Each correct answer earns a point.',
  'mental-math-duel': 'Solve the puzzle in your head. Everyone who answers correctly gets one point.',
  'never-have-i-ever': 'Each “I Have” adds a point to your count. Compare answers after the reveal.',
  'would-you-rather': 'Pick a side in secret. If everyone agrees, each player gets a point. Wins and streaks stay the same.',
  'truth-or-dare': 'Choose truth or dare. Only the other players can approve or deny your turn. A majority earns you 1 point for a truth or 2 for a dare. Ties and skips score zero.',
  'two-minute-challenge': 'Take turns performing a two-minute challenge. Only the other players can approve or deny it. A majority must approve for one point. Ties score zero.',
  'memory-match': 'Flip two cards. A match earns a point and another turn. A miss passes play to the next person.',
  'animal-guess': 'Name the animal from its clues. Each pass around the room unlocks another clue, then letters. Fewer guesses earn more points.',
  'number-guess': 'Take turns guessing until someone hits the number. Easy shares a range. Hard gives you private hints and scores only your own attempts.',
  'know-your-partner': 'One player answers privately. The other earns a point for predicting the answer. Swap roles after each question.',
  'who-remembers': 'Write your memories privately. Matching answers earn a point each. Discuss differences together. Wins and streaks stay the same.',
  'code-crackers': 'Try a code with no repeated digits. Use the exact and misplaced counts to crack it in fewer turns.',
  'rule-discoverer': 'Test examples or name the hidden rule. A correct guess earns five points. A miss costs one, down to zero.',
  'word-chain': 'Connect a new word to the last one for a point. With three or more players, challenge a weak link and put it to a vote.',
  'market-day': 'Collect businesses, complete district sets and trade. Highest prosperity after ten turns each wins. Ties share the win.',
  'fortress-feud': 'Build with timber, stone and steel. Drag back to aim and release to fire. Knock out the opposing royals before you run out of shots.',
  'brain-bowl': 'Answer quickly for a speed bonus. Use your 50/50 once per match. The final question scores double.',
  'what-would-you-do': 'Choose in secret and predict someone else’s answer or the group’s favourite. Compare your choices at the reveal.',
  'whot': 'Match the shape or number, play a special card or go to market. Empty your hand first to win.',
  'which-of-us': 'Choose a name privately, then reveal both picks. Play for matches or predict your partner’s answer.',
  'postcards-for-two': 'Alternate choosing mystery stops. Write a scene together and stamp each finished postcard for your album.',
};

export function roomInstructions(game: GameKey & { description: string }) {
  if (pairRules[game.slug]) return pairRules[game.slug].body;
  return instructions[game.slug] ?? game.description;
}

export function roomPace(type: Game['type'], rounds: number, seconds: number | null): Pick<Room, 'total_rounds' | 'answer_seconds'> {
  switch (type) {
    case 'lagoon': return { total_rounds: rounds === 6 ? 6 : 3, answer_seconds: null };
    case 'racing': return { total_rounds: 1, answer_seconds: null };
    case 'duet': return { total_rounds: gameLength(rounds), answer_seconds: null };
    case 'postcard': return { total_rounds: tripLength(rounds), answer_seconds: null };
    case 'bowl': return { total_rounds: Math.max(MIN_QUESTIONS, Math.min(MAX_QUESTIONS, rounds)), answer_seconds: Math.max(8, Math.min(60, seconds ?? DEFAULT_SECONDS)) };
    case 'dilemma': return { total_rounds: Math.max(MIN_ROUNDS, Math.min(MAX_ROUNDS, rounds)), answer_seconds: Math.max(15, seconds ?? DEFAULT_CHOOSE_SECONDS) };
    case 'whot': return { total_rounds: Math.min(MAX_HANDS, rounds | 1), answer_seconds: Math.max(15, Math.min(60, seconds ?? TURN_SECONDS)) };
    case 'market': return { total_rounds: 10, answer_seconds: null };
    case 'battle': return { total_rounds: 1, answer_seconds: null };
    case 'memory': return { total_rounds: Math.max(4, Math.min(20, rounds)), answer_seconds: null };
    case 'guess': return { total_rounds: Math.min(10, rounds), answer_seconds: null };
    case 'code':
    case 'rule': return { total_rounds: Math.min(5, rounds), answer_seconds: null };
    case 'chain': return { total_rounds: Math.min(60, rounds), answer_seconds: seconds };
    default: return { total_rounds: rounds, answer_seconds: seconds };
  }
}
