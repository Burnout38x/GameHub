import { BIRD_ABILITIES, PIG_BONUS, singleVariant, type Course } from '@/lib/lagoon/engine';
import LocalSetup from '../local/LocalSetup';
import setup from '../local/LocalSetup.module.css';
import CourseArt from './CourseArt';
import { Portrait } from './Flock';
import styles from './lagoon.module.css';

export const courses = { jetty: 'The Jetty', arches: 'The Arches', spire: 'The Spire' };
export const ammo = [
  ['stone', 'Kingfisher', 'Swift dive'],
  ['iron', 'Hornbill', 'Heavy strike'],
  ['bomb', 'Sunbird', 'Burst on impact'],
] as const;
export const sides = ['Coral', 'Teal'];
export type Settings = { count: 1 | 3 | 6; course: Course; breeze: boolean; mode: 'solo' | 'local' | 'link'; names: string[] };

export function Guide({ count, solo = false }: Pick<Settings, 'count'> & { solo?: boolean }) {
  return <>
    {count === 1 ? <>
      {solo ? 'You get three shots.' : 'Each player gets three shots at their own towers.'} Damage carries over. Clear all pigs to rebuild the towers for your next shot.
    </> : solo ? 'Take one shot per scene and try to beat your best total.' :
      'Take one shot each per scene. Both players face the same towers and wind.'}
    {' '}Score damage plus {PIG_BONUS} per pig knocked out.{!solo && ' Highest total wins.'}
    {count !== 1 && ' Forts get tougher after scene one.'} Hit glass supports to bring down the floors above.
    <span className={styles.flock}>
      {ammo.map(([id, name]) => <span key={id}>
        <Portrait ammo={id} /><b>{name}</b><small>{BIRD_ABILITIES[id].name}</small>
      </span>)}
    </span>
    <span className={styles.tip}>Inspect the towers and tap a target for a timing guide. Tap in flight to use your skill.{solo && " Retry one shot before the final turn."} {count === 6 ? 'Your flock returns after scene three.' : 'Use each bird once.'}</span>
  </>;
}

export default function LagoonSetup({ settings, update, error, start, onBack }: {
  settings: Settings; update: (settings: Settings) => void; error: string; start: () => void; onBack?: () => void;
}) {
  const { course, count, breeze, mode, names } = settings;
  const solo = mode === 'solo';
  const players = sides.map((side, i) => names[i].trim() || side);
  const duplicate = mode === 'local' && players[0].toLowerCase() === players[1].toLowerCase();
  return <LocalSetup slug="lagoon-launch" caption={solo ? 'Single player' : '2 players · Slingshot duel'} action={solo ? 'Start game' : 'Start duel'}
    extra={onBack && <button type="button" className={styles.back} onClick={onBack}>← Change play mode</button>}
    rules={<Guide count={count} solo={solo} />} disabled={duplicate} error={duplicate ? 'Choose different player names.' : error}
    onStart={start} summary={solo ? (count === 1 ? courses[course] + ' · Three shots' : count + ' shuffled scenes · One shot per scene') : count === 1 ? `${courses[course]} · Three shots each` : `${count} shuffled scenes · ${count} shots each · Highest total wins`}>
    <h3 className="field-label">Match length</h3>
    <div className={styles.options}>
      {([3, 6, 1] as const).map(n => <button type="button" key={n} className="option-btn"
        aria-pressed={n === count} onClick={() => update({ ...settings, count: n })}>
        {n === 1 ? 'Single course' : n + ' scenes'}
      </button>)}
    </div>
    <h3 className="field-label">Choose a single course</h3>
    <div className={styles.venues}>
      {(Object.keys(courses) as Course[]).map(key => <button type="button" key={key} className="option-btn"
        aria-label={courses[key] + ' · Single course'} aria-pressed={count === 1 && course === key}
        onClick={() => update({ ...settings, course: key, count: 1 })}>
        <span><CourseArt course={key} variant={singleVariant(key)} /></span>{courses[key]}
        <small>{key === 'jetty' ? '3 pigs' : key === 'arches' ? '4 pigs' : '6 pigs'}</small>
      </button>)}
    </div>
    <h3 className="field-label">Wind</h3>
    <div className={styles.options}>
      {[false,true].map(value => <button className="option-btn" type="button" key={String(value)} aria-pressed={breeze === value}
        onClick={() => update({ ...settings, breeze: value })}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d={value ? 'M2 9h12a3 3 0 1 0-3-3M2 13h17a2.5 2.5 0 1 0-2.5-2.5M5 17h8a2 2 0 1 1-2 2' : 'M3 15h18M6 19h12M6 12a6 6 0 0 1 12 0M12 3V1M3 5l2 2m14 0 2-2'}/></svg>
        {value ? 'Sea breeze' : 'Calm'}
      </button>)}
    </div>
    {!solo && <>
    <h3 className="field-label">How are you playing?</h3>
    <div className={styles.options}>
      {(['local','link'] as const).map(key => <button key={key} type="button" className="option-btn"
        aria-pressed={mode === key} onClick={() => update({ ...settings, mode: key })}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d={key === 'local' ? 'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2M10 18h4' : 'M9 15l6-6M8 10l-3 3a4.24 4.24 0 0 0 6 6l3-3M10 8l3-3a4.24 4.24 0 0 1 6 6l-3 3'}/></svg>
        {key === 'local' ? 'Pass & play' : 'Play by link'}
      </button>)}
    </div>
    {mode === 'local' ? <div className={`${setup.slots} ${styles.names}`}>
      {sides.map((side,i) => <label className={setup.slot} key={side}>
        <span>{i+1}</span>
        <input aria-label={'Player ' + (i+1)} value={names[i]} maxLength={18} placeholder={side}
          onChange={e => update({ ...settings, names: names.map((name, j) => i === j ? e.target.value : name) })} />
      </label>)}
    </div> : <p className={styles.tip}>Coral starts. Send the latest link after each shot. Anyone with it can replay the turn.</p>}
    </>}
  </LocalSetup>;
}
