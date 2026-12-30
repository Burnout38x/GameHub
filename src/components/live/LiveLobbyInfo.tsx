import type { Room } from '@/lib/types';
import type { LiveType } from '@/lib/live/types';
import { MIXED, sectionById } from '@/lib/bowl/types';
import { OPEN_BOOK_POINTS, READ_POINTS, ROOM_PREDICTION_RULE } from '@/lib/dilemma/view';
import { MIXED_TOPIC, topicById } from '@/lib/dilemma/types';
import { pairRules, pairLength } from '@/lib/pairs/types';
import Link from 'next/link';

const RULES: Record<LiveType, { title: string; body: string; small: string }> = {
  racing: { title: 'First over the line', body: 'Hit the teal arrows on bends for a boost. Follow your rival to gain speed, then pull out to pass. Bumping their rear slows you down.', small: 'Two drivers · 4.8 km · 180 seconds. The faster finish wins.' },
  lagoon: { title: 'One shot each per scene', body: 'Pull down and left, then release. Tap in flight to dive, lift or burst. Inspect the fort and tap a support to see a timing guide. Damage scores points, plus 100 for every pig knocked out.', small: 'Use each bird once per three scenes. The highest total wins.' },
  postcard: { title: 'Two tickets, one mystery stop', body: 'The lead opens a ticket and starts the scene. Their partner adds the next line. Talk about the question, then both stamp the card to keep it.', small: 'You alternate the lead. Play at your own pace, together or from separate phones.' },
  duet: { title: 'Pick a name in private', body: 'Choose who fits each card. Both answers turn over together, and either player can pass a card.', small: 'In Read my mind, each correct prediction earns one point.' },
  bowl: {
    title: 'Fastest right answer wins',
    body: 'Everyone gets the same question at the same moment. A right answer scores 500 plus up to 500 for speed. Three in a row starts a streak bonus, and the final question counts double.',
    small: 'One 50/50 lifeline each per match. Questions get harder as you play.',
  },
  dilemma: {
    title: 'Be honest, then read the room',
    body: `Choose what you would do. ${ROOM_PREDICTION_RULE}`,
    small: `A correct prediction earns ${READ_POINTS} points. At least two players must answer. In a group, tied favourites count.`,
  },
  whot: {
    title: 'Empty your hand first',
    body: 'Match the top card’s shape or number. 1 Hold On, 2 Pick Two, 5 Pick Three, 8 Suspension, 14 General Market, 20 Whot (call any shape).',
    small: 'The first player is drawn at random, then the opener rotates. Draw from the market if stuck. It refills once. After that the lowest total wins. Stars count double.',
  },
};

/** Lobby rules and the host’s choices for a live game. */
export default function LiveLobbyInfo({ type, room, slug='' }: { slug?:string; type: LiveType; room: Pick<Room, 'mode' | 'round_state' | 'total_rounds' | 'difficulty' | 'is_public' | 'answer_seconds'> }) {
  const special = pairRules[slug];
  const rules = special ?? (type === 'dilemma' && room.mode === 'spotlight' ? {
    title: 'Who’s in the hot seat?',
    body: `One player answers in secret. Everyone else predicts their choice. A correct prediction earns ${READ_POINTS} points.`,
    small: `The player in the hot seat gets ${OPEN_BOOK_POINTS} points for each correct prediction. The seat rotates each round.`,
  } : RULES[type]);
  const setup = (room.round_state?.setup ?? {}) as { section?: string; topic?: string; mode?: string; breeze?: boolean };
  const section = setup.section && setup.section !== 'mixed' ? sectionById(setup.section) : MIXED;
  const topic = setup.topic && setup.topic !== 'mixed' ? topicById(setup.topic) : MIXED_TOPIC;
  return (
    <>
      <div className="glass-sm mt-4 p-4 text-left">
        <h2 className="font-bold">{rules.title}</h2>
        <p className="mt-2 text-sm text-white/70">{rules.body}</p>
        <p className="mt-2 text-xs text-white/60">{!special && type === 'duet' && setup.mode !== 'predict' ? 'See how often you agree. Passed cards don’t count towards your matches.' : rules.small}</p>
        {type === 'whot' && <Link href="/play/whot" className="mt-3 inline-block text-sm font-bold text-indigo-200">Warm up against the Machine first →</Link>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        {!special && type === 'duet' && <span className="pill">{setup.mode === 'predict' ? 'Read my mind' : 'Same page'}</span>}
        {type === 'bowl' && section && <span className="pill">{section.emoji} {section.name}</span>}
        {type === 'bowl' && <span className="pill">{room.difficulty === 'easy' ? '🌱 Warm-up to contender' : room.difficulty === 'hard' ? '🔥 Contender to champion' : '🏅 Full ladder'}</span>}
        {type === 'dilemma' && topic && <span className="pill">{topic.emoji} {topic.name}</span>}
        {type === 'dilemma' && <span className="pill">{room.mode === 'spotlight' ? '🔥 Hot Seat' : '👀 Read the Room'}</span>}
        {type === 'lagoon' && <span className="pill">{setup.breeze ? 'Sea breeze' : 'Calm'}</span>}
        <span className="pill">{special ? pairLength(slug,room.total_rounds) : type === 'racing' ? '1 race' : type === 'lagoon' ? room.total_rounds + ' scenes' : type === 'whot' ? (room.total_rounds > 1 ? `Best of ${room.total_rounds} hands` : 'Single hand') : `${room.total_rounds} ${type === 'postcard' ? 'stops' : type === 'duet' ? 'cards' : type === 'bowl' ? 'questions' : 'situations'}`}</span>
        {room.answer_seconds && <span className="pill">⏱ {room.answer_seconds}s {type === 'whot' ? 'per turn' : type === 'bowl' ? 'per question' : 'to choose'}</span>}
        <span className="pill">{room.is_public ? 'Public room' : 'Private room'}</span>
      </div>
    </>
  );
}
