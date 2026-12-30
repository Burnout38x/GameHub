'use client';
import { pairRules, pairLength } from '@/lib/pairs/types';
import ModeSelect from '@/components/duet/ModeSelect';
import { lengths, type DuetMode } from '@/lib/duet/types';
import { tripLengths } from '@/lib/postcards/types';
import { isUntimedPairGame, type LiveType } from '@/lib/live/types';
import { MIXED, SECTIONS } from '@/lib/bowl/types';
import { ROOM_PREDICTION_RULE } from '@/lib/dilemma/view';
import { MIXED_TOPIC, TOPICS } from '@/lib/dilemma/types';

/** Room-creation choices for the live games: section, topic, mode, length and pace. */
export interface LiveOptions { breeze?: boolean; duetMode?: DuetMode; section: string; topic: string; mode: 'classic' | 'spotlight'; rounds: string; seconds: string; difficulty: 'easy' | 'mixed' | 'hard' }

const ROUNDS: Record<LiveType, { label: string; options: string[]; fallback: string }> = {
  lagoon: { label: 'Scenes', options: ['3', '6'], fallback: '3' },
  racing: { label: 'Race', options: ['1'], fallback: '1' },
  postcard: { label: 'Stops per trip', options: tripLengths.map(String), fallback: '4' },
  duet: { label: 'Cards per game', options: lengths.map(String), fallback: '10' },
  bowl: { label: 'Questions', options: ['8', '12', '16', '20', '30'], fallback: '12' },
  dilemma: { label: 'Situations', options: ['6', '10', '15', '20'], fallback: '10' },
  whot: { label: 'Match length', options: ['1', '3', '5'], fallback: '3' },
};
const SECONDS: Record<Exclude<LiveType, 'duet' | 'postcard' | 'racing' | 'lagoon'>, { label: string; options: string[]; fallback: string }> = {
  bowl: { label: 'Time per question', options: ['10', '15', '20', '30'], fallback: '20' },
  dilemma: { label: 'Time to choose', options: ['30', '45', '60', '90'], fallback: '45' },
  whot: { label: 'Time per turn', options: ['20', '30', '45'], fallback: '30' },
};

export const defaultLiveOptions = (): LiveOptions => ({ section: 'mixed', topic: 'mixed', mode: 'classic', rounds: '', seconds: '', difficulty: 'mixed' });

// A single section has 22 cards at each restricted level. Offer full
// matches only. Keep the server-only trivia bank out of client bundles.
function roundOptions(type: LiveType, options: LiveOptions) {
  const limited = type === 'bowl' && options.section !== 'mixed' && options.difficulty !== 'mixed';
  return ROUNDS[type].options.filter(count => !limited || Number(count) <= 22);
}

/** What the create-room request sends for a live game. */
export function liveRequest(type: LiveType, options: LiveOptions) {
  const choices = roundOptions(type, options);
  const rounds = choices.includes(options.rounds) ? options.rounds : ROUNDS[type].fallback;
  if (type === 'lagoon' || type === 'racing') return { totalRounds: Number(rounds), answerSeconds: null, mode: 'classic', difficulty: 'mixed', setup: type === 'lagoon' ? { breeze: !!options.breeze } : {} };
  if (type === 'postcard') return { totalRounds: Number(rounds), answerSeconds: null, mode: 'classic', difficulty: 'mixed', setup: {} };
  if (type === 'duet') return { totalRounds: Number(rounds), answerSeconds: null, mode: 'classic', difficulty: 'mixed', setup: { mode: options.duetMode ?? 'sync' } };
  const seconds = SECONDS[type].options.includes(options.seconds) ? options.seconds : SECONDS[type].fallback;
  return {
    totalRounds: Number(rounds),
    answerSeconds: Number(seconds),
    mode: type === 'dilemma' ? options.mode : 'classic',
    difficulty: type === 'bowl' ? options.difficulty : 'mixed',
    setup: type === 'bowl' ? { section: options.section } : type === 'dilemma' ? { topic: options.topic } : {},
  };
}

export const LIVE_PLAYER_NOTE: Record<LiveType, string> = {
  lagoon: 'Two players, one shot each per scene. Both players get the same towers and wind.',
  racing: 'Two drivers, one race. Both players must be ready before the countdown begins.',
  postcard: 'Take turns adding a line to your shared postcard.',
  duet: 'Picks stay private until the reveal. Take your time.',
  bowl: 'Play solo or use one phone per player.',
  dilemma: 'Pick privately, then discuss the reveal.',
  whot: 'Your cards stay private on your phone.',
};

export default function LiveRoomOptions({ type, slug = '', value, onChange }: { slug?: string; type: LiveType; value: LiveOptions; onChange: (next: LiveOptions) => void }) {
  const set = (patch: Partial<LiveOptions>) => onChange({ ...value, ...patch });
  const request = liveRequest(type, value);
  if (type === 'duet' && pairRules[slug]) return <>
    <p className="mt-2 text-sm text-white/80">{pairRules[slug].small}</p>
    <label className="field-label" htmlFor="rounds">Match length</label>
    <select id="rounds" className="input" value={request.totalRounds} onChange={e=>set({rounds:e.target.value})}>
      {lengths.map(n=><option key={n} value={n}>{pairLength(slug,n)}</option>)}
    </select>
  </>;
  if (type === 'racing') return <p className="mt-2 text-sm">{LIVE_PLAYER_NOTE.racing}</p>;
  if (type === 'lagoon') return <>
    <p className="mt-2 text-sm">{LIVE_PLAYER_NOTE.lagoon}</p>
    <label className="field-label" htmlFor="rounds">Match length</label>
    <select id="rounds" className="input" value={request.totalRounds} onChange={e => set({ rounds: e.target.value })}>
      {ROUNDS.lagoon.options.map(n => <option value={n} key={n}>{n} shuffled scenes</option>)}
    </select>
    <label className="field-label" htmlFor="wind">Wind</label>
    <select id="wind" className="input" value={value.breeze ? 'breeze' : 'calm'} onChange={e => set({ breeze: e.target.value === 'breeze' })}>
      <option value="calm">Calm</option><option value="breeze">Sea breeze</option>
    </select>
  </>;
  return (
    <>
      <p className="mt-2 text-xs text-indigo-200">{LIVE_PLAYER_NOTE[type]}</p>
      {type === 'duet' && <ModeSelect value={value.duetMode ?? 'sync'} change={duetMode => set({ duetMode })} />}
      {type === 'bowl' && <>
        <label className="field-label" htmlFor="section">Section</label>
        <select id="section" className="input" value={value.section} onChange={event => set({ section: event.target.value })}>
          <option value="mixed">{MIXED.emoji} {MIXED.name}</option>
          {SECTIONS.map(section => <option key={section.id} value={section.id}>{section.emoji} {section.name}</option>)}
        </select>
        <label className="field-label" htmlFor="difficulty">Level</label>
        <select id="difficulty" className="input" value={value.difficulty} onChange={event => set({ difficulty: event.target.value as LiveOptions['difficulty'] })}>
          <option value="easy">🌱 Warm-up to contender</option>
          <option value="mixed">🏅 Full ladder — warm-up to champion</option>
          <option value="hard">🔥 Contender to champion</option>
        </select>
      </>}
      {type === 'dilemma' && <>
        <label className="field-label" htmlFor="topic">Topic</label>
        <select id="topic" className="input" value={value.topic} onChange={event => set({ topic: event.target.value })}>
          <option value="mixed">{MIXED_TOPIC.emoji} {MIXED_TOPIC.name}</option>
          {TOPICS.map(topic => <option key={topic.id} value={topic.id}>{topic.emoji} {topic.name}</option>)}
        </select>
        <label className="field-label" htmlFor="mode">Mode</label>
        <select id="mode" className="input" value={value.mode} onChange={event => set({ mode: event.target.value === 'spotlight' ? 'spotlight' : 'classic' })}>
          <option value="classic">👀 Read the Room — everyone predicts</option>
          <option value="spotlight">🔥 Hot Seat — guess what one friend would do</option>
        </select>
        {value.mode === 'classic' && <p className="mt-2 text-sm text-white/75">{ROOM_PREDICTION_RULE}</p>}
        {value.mode === 'spotlight' && <p className="mt-2 text-xs text-white/60">Rounds are evened out so everyone takes the same number of turns in the hot seat.</p>}
      </>}
      <label className="field-label" htmlFor="rounds">{ROUNDS[type].label}</label>
      <select id="rounds" className="input" value={String(request.totalRounds)} onChange={event => set({ rounds: event.target.value })}>
        {roundOptions(type, value).map(option => <option key={option} value={option}>{type === 'whot' ? (option === '1' ? 'Single hand' : `Best of ${option}`) : option}</option>)}
      </select>
      {!isUntimedPairGame(type) && <><label className="field-label" htmlFor="timer">{SECONDS[type].label}</label>
      <select id="timer" className="input" value={String(request.answerSeconds)} onChange={event => set({ seconds: event.target.value })}>
        {SECONDS[type].options.map(option => <option key={option} value={option}>{option} seconds</option>)}
      </select>
      <p className="mt-2 text-xs text-white/70">{type === 'whot' ? 'Run out of time and you go to market automatically.' : 'The server keeps time for everyone.'}</p></>}
    </>
  );
}
