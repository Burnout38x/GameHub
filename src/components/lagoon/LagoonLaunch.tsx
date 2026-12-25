'use client';

import Link from 'next/link';
import { SCENES, randomSeries } from '@/lib/lagoon/series';
import { useEffect, useEffectEvent, useState, useRef } from 'react';
import { MAX_ANGLE, MIN_ANGLE } from '@/lib/fortress/content';
import { BIRD_ABILITIES, PIG_BONUS, createLagoon, lagoonWind, throwBall, type LagoonMatch, type Throw } from '@/lib/lagoon/engine';
import { decodeChallenge, encodeChallenge, replayChallenge, type Challenge } from '@/lib/lagoon/challenge';
import CourseArt from './CourseArt';
import LagoonSetup, { Guide, ammo, courses, sides, type Settings } from './LagoonSetup';
import LagoonScene from './LagoonScene';
import { Portrait } from './Flock';
import styles from './lagoon.module.css';

const windAim: Throw = { angle: 39, power: .39, ammo: 'stone' };
const opening: Throw = { angle: 35, power: .45, ammo: 'stone' };
type LastShot = NonNullable<ReturnType<typeof replayChallenge>['last']>;
type Session = {
  match: LagoonMatch; moves: Throw[]; explicitReplay?: boolean;
  last: LastShot | null; phase: 'aim' | 'replay' | 'handoff' | 'result';
  received: boolean;
};
function nextAim(match: LagoonMatch): Throw {
  const ball = ammo.find(([id]) => !match.used[match.seat].includes(id));
  return { ...(match.breeze ? windAim : opening), ammo: ball?.[0] ?? 'stone' };
}

function SendLink({ challenge, finished }: { challenge: Challenge; finished: boolean }) {
  const [status, setStatus] = useState('');
  const url = new URL(window.location.pathname, window.location.origin);
  url.hash = encodeChallenge(challenge);
  const label = finished ? 'result' : 'turn';
  async function send(copy: boolean) {
    try {
      if (copy) {
        await navigator.clipboard.writeText(url.href);
        setStatus('Copied. Send this link to the other player.');
      } else {
        await navigator.share({ title: 'Lagoon Launch', url: url.href });
        setStatus('Link shared.');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setStatus('Select the link below to copy it manually.');
    }
  }
  return <div className={styles.send}>
    <div className={styles.row}>
      {typeof navigator.share === 'function' && <button className={styles.primary} onClick={() => send(false)}>Share {label}</button>}
      <button className={typeof navigator.share === 'function' ? styles.secondary : styles.primary} onClick={() => send(true)}>Copy {label} link</button>
    </div>
    <input type="text" aria-label={`${finished ? 'Result' : 'Turn'} link`} value={url.href} readOnly onFocus={e => e.currentTarget.select()} />
    <p role="status">{status || (finished ? 'Send the final score to your opponent.' : 'Send this new link. Your opponent sends one back after their shot.')}</p>
  </div>;
}

export default function LagoonLaunch() {
  const [settings, update] = useState<Settings>({ course: 'jetty', breeze: false, mode: 'local', count: 3, names: ['', ''] });
  const { course, breeze, mode, count, names } = settings;
  const pause = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [aim, setAim] = useState<Throw>(opening);
  const [frame, setFrame] = useState(0);
  const [error, setError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const phase = session?.phase;
  const shot = session?.last;
  const playing = phase === 'replay' && shot;
  const live = !!playing && !session?.explicitReplay && !session?.received;
  const ability = BIRD_ABILITIES[aim.ammo];
  const until = playing ? playing.replay.abilityUntil : -1;
  const armed = live && frame <= until && !confirmExit;
  useEffect(() => {
    if (confirmExit) pause.current?.showModal();
    else pause.current?.close();
  }, [confirmExit]);

  useEffect(() => {
    function receive() {
      setSession(null);
      setError('');
      setConfirmExit(false);
      setAim(opening);
      const hash = window.location.hash;
      if (!hash) return;
      const challenge = decodeChallenge(hash);
      if (!challenge) {
        setError('This turn link is incomplete or invalid. Ask the other player for their latest link.');
        return;
      }
      const { match, last } = replayChallenge(challenge);
      const count = challenge.series?.length === 6 ? 6 : challenge.series ? 3 : 1;
      update(prev => ({ ...prev, mode: 'link', course: challenge.course, count, breeze: match.breeze }));
      setAim(challenge.throws.at(-1) ?? nextAim(match));
      setFrame(0);
      const skip = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const phase = !last ? 'aim' : !skip ? 'replay' : match.ended ? 'result' : 'handoff';
      setSession({ match, moves: challenge.throws, last, phase, received: !!last });
    }
    const timer = window.location.hash ? window.setTimeout(receive, 0) : undefined;
    window.addEventListener('hashchange', receive);
    return () => { clearTimeout(timer); window.removeEventListener('hashchange', receive); };
  }, []);

  function stopReplay() {
    setSession(prev => prev?.phase === 'replay'
      ? { ...prev, phase: prev.match.ended ? 'result' : 'handoff' } : prev);
  }
  // Re-simulate from the start of the shot, never from the predicted final
  // board. Replace the previous outcome so the move and score count only once.
  function trigger() {
    if (!armed || !playing || !session) return;
    const move = { ...session.moves.at(-1)!, abilityFrame: frame };
    const result = throwBall(playing.before, move);
    setSession({
      ...session, match: result.match, moves: [...session.moves.slice(0,-1), move],
      last: { before: playing.before, replay: result.replay, points: result.points, landed: result.landed },
    });
  }
  const activateFromKeyboard = useEffectEvent(trigger);
  useEffect(() => {
    if (!armed) return;
    function press(e: KeyboardEvent) {
      if (e.code === 'Space' && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey &&
        !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        activateFromKeyboard();
      }
    }
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [armed]);

  const currentFrame = useEffectEvent(() => frame);
  useEffect(() => {
    if (!playing || confirmExit) return;
    let raf: number;
    let previous = 0;
    let cursor = currentFrame();
    const { replay } = playing;
    // Live moves always get the timing window, even with camera motion off.
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function tick(now: number) {
      if (document.hidden) previous = 0;
      else {
        const dt = previous ? Math.min((now - previous) / 1000, .4) : 0;
        previous = now;
        // Keep the flight at real speed. Accelerate only the settling debris.
        const contact = replay.abilityFrame ?? replay.abilityUntil;
        cursor += dt * replay.fps * (cursor < contact + replay.fps * .55 ? 1 : 1.95);
        if (cursor >= replay.frames.length || (reduce && !session?.explicitReplay &&
          (!live || Math.floor(cursor) > replay.abilityUntil))) { stopReplay(); return; }
        setFrame(Math.floor(cursor));
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, session?.explicitReplay, live, confirmExit]);

  useEffect(() => {
    const update = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  async function toggleFullscreen() {
    setError('');
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: 'landscape') => Promise<void> };
      await orientation?.lock?.('landscape').catch(() => {});
    } catch {
      setError('Turn your device sideways to play in landscape.');
    }
  }

  function resetUrl() {
    window.history.replaceState(window.history.state, '', window.location.pathname);
    setError('');
    setConfirmExit(false);
    setAim(opening);
  }
  function start() {
    resetUrl();
    const series = count === 1 ? undefined : randomSeries(count);
    const match = createLagoon(series ? SCENES[series[0]].course : course, breeze, series);
    setAim(nextAim(match));
    setSession({ match, moves: [], phase: 'aim', last: null, received: false });
  }
  function launch(move: Throw) {
    if (!session || session.phase !== 'aim' || confirmExit) return;
    const result = throwBall(session.match, move);
    setFrame(0);
    setSession({
      match: result.match, moves: [...session.moves, move], phase: 'replay', received: false,
      last: { before: session.match, replay: result.replay, points: result.points, landed: result.landed },
    });
  }
  function takeTurn() {
    if (!session) return;
    setAim(nextAim(session.match));
    setSession({ ...session, explicitReplay: false, phase: 'aim' });
  }
  function watch() {
    if (!session) return;
    setFrame(0);
    setSession({ ...session, explicitReplay: true, phase: 'replay' });
  }

  function leave() {
    resetUrl();
    setSession(null);
    if (document.fullscreenElement) void document.exitFullscreen();
  }
  if (!session) return <LagoonSetup settings={settings} update={update} start={start} error={error} />;

  const { match } = session;
  const showPrevious = phase && phase !== 'aim' && shot;
  const scene = showPrevious ? shot.before : match;
  const seat = scene.seat;
  const index = Math.floor(scene.turn / 2);
  const stage = scene.series ? SCENES[scene.series[index]].name : courses[scene.course];
  const display = playing ? shot.before : match;
  const wind = lagoonWind(scene);
  const players = sides.map((side, i) => mode === 'link' ? side : names[i].trim() || side);

  const needsLink = mode === 'link' && !session.received;
  const result = match.winner === null ? 'A draw!' : `${players[match.winner]} wins!`;
  const summary = phase === 'handoff' || phase === 'result';
  const world = summary && shot?.landed ? shot.landed : display.worlds[seat];
  const remaining = world.bodies.filter(b => b.kind === 'royal').length;
  const eliminated = shot?.replay.events.filter(event => event.t === 'ko').length ?? 0;
  const nextScene = match.series && !match.ended ? SCENES[match.series[Math.floor(match.turn / 2)]] : null;
  const turn = scene.series ? `Scene ${index + 1} / ${scene.series.length}` : `Shot ${index + 1} / 3`;
  const challenge: Challenge = {
    course: match.series ? SCENES[match.series[0]].course : match.course,
    breeze: match.breeze, series: match.series, throws: session.moves,
  };
  return <div className={styles.duel} data-phase={phase}>
    <LagoonScene paused={confirmExit || summary} course={scene.course} wind={wind} world={world} replay={playing ? playing.replay : undefined} aim={aim} frame={frame}
      onAbility={armed ? trigger : undefined} ready={phase === 'aim' && !confirmExit} onAim={setAim} onLaunch={launch} />

    <div className={styles.top}>
      <button className={styles.icon} aria-label="New game" title="Pause or leave duel" onClick={() => setConfirmExit(true)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="2"/><rect x="14" y="4" width="5" height="16" rx="2"/></svg>
      </button>
      <div className={styles.score} aria-label="Scoreboard">
        {players.map((name,i) => <div key={i} data-active={(phase === 'result' ? match.winner : seat) === i}>
          <span>{name}</span><strong>{display.scores[i]}</strong>
        </div>)}
        <p>{phase === 'result' ? 'Final score' : turn}<b>{phase === 'result' ? (match.series ? match.series.length + ' scenes' : stage) : stage}</b></p>
      </div>
      <div className={styles.tools}>
        {phase === 'aim' && <span className={styles.pigCount} aria-label={remaining + ' pigs remaining'}><Portrait ammo="pig" />× {remaining}</span>}
        {document.fullscreenEnabled && <button className={styles.icon} onClick={toggleFullscreen} aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d={fullscreen ? 'M1 6h5V1M14 1v5h5M1 14h5v5M19 14h-5v5' : 'M2 7V2h5M13 2h5v5M2 13v5h5M18 13v5h-5'}/>
          </svg>
        </button>}
      </div>
    </div>
    {phase === 'aim' && <>
      <div className={styles.status}>
        <h1 aria-live="polite">{players[seat]} to launch</h1>
        {match.breeze && <span>{wind > 0 ? 'Tailwind →' : '← Headwind'} {Math.abs(wind).toFixed(1)} m/s²</span>}
      </div>
      <span className={styles.rotate}>Turn sideways for a wider view</span>
      <div className={styles.dock}>
        <div className={styles.birds}>
          {ammo.map(([key,name,hint]) => {
            const used = match.used[seat].includes(key);
            return <button key={key} title={name + ' · ' + BIRD_ABILITIES[key].hint}
              aria-label={name + ' · ' + (used ? 'Used' : hint)} aria-pressed={aim.ammo === key} disabled={used}
              onClick={() => setAim({ ...aim, ammo: key })}>
              <Portrait ammo={key}/><span>{used ? 'Used' : BIRD_ABILITIES[key].name}</span>
            </button>;
          })}
        </div>
        <div className={styles.sliders}>
          <label>Angle <b>{aim.angle}°</b><input type="range" aria-label="Angle" min={MIN_ANGLE} max={MAX_ANGLE} value={aim.angle}
            onChange={e => setAim({ ...aim, angle: e.target.valueAsNumber })}/></label>
          <label>Power <b>{Math.round(aim.power*100)}%</b><input type="range" aria-label="Power" min={0} max={100} value={Math.round(aim.power * 100)}
            onChange={e => setAim({ ...aim, power: e.target.valueAsNumber / 100 })}/></label>
        </div>
        <button className={styles.launch} disabled={confirmExit} onClick={() => launch(aim)}>Launch
          <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round"><path d="M4 20 19 5M6 5h13v13"/></svg>
        </button>
      </div>
      {scene.turn < 2 && <p className={styles.hint}>Pull down and left to fire · Tap in flight for {ability.name}</p>}
    </>}
    {playing && <div className={styles.flight}>
      {armed ? <button className={styles.skill} onClick={trigger} aria-label={'Use ' + ability.name}>
        <Portrait ammo={aim.ammo}/><span>{ability.name}<small>{ability.hint}</small></span>
        <i style={{ transform: 'scaleX(' + (1 - frame/(until+1)) + ')' }}/>
      </button> : <p>{!live ? players[seat] + ' · Replay' : playing.replay.abilityFrame !== undefined ? ability.name + ' activated' : 'Shot landed'}</p>}
      <button className={styles.skip} onClick={stopReplay}>{live ? 'Skip to result' : 'Skip replay'}</button>
    </div>}

    {summary && shot && <div className={styles.shade}>
      <section className={styles.card} aria-live="polite">
        <div className={styles.report}>
          {match.ended ? <>
            <div className={styles.victor}>
            <svg className={styles.cup} viewBox="0 0 64 56" fill="none" stroke="#ffd789" strokeWidth="4" strokeLinejoin="round" aria-hidden="true">
              <path d="M17 9H6Q5 26 22 26M47 9h11q1 17-16 17M32 34v13m-12 4h24"/>
              <path d="M16 4h32q0 31-16 31T16 4Z" fill="#ffb554"/><path d="M32 9l2.8 5.6 6.2.9-4.5 4.4 1 6.1-5.5-3-5.5 3 1-6.1-4.5-4.4 6.2-.9Z" fill="#fff8d8" stroke="none"/>
            </svg>
            <h1>{result}</h1>
            </div>
            <table aria-label="Match scorecard">
              <thead><tr><th>{match.series ? 'Scene' : 'Shot'}</th>{players.map((name,i) => <th key={i}>{name}</th>)}</tr></thead>
              <tbody>{Array.from({ length: match.turn/2 }, (_,i) => {
                const [a,b] = match.pointsByTurn.slice(i*2, i*2+2);
                return <tr key={i}><th>{match.series ? SCENES[match.series[i]].name : i+1}</th>
                  <td data-high={a>b}>{a}</td><td data-high={b>a}>{b}</td></tr>;
              })}</tbody>
              <tfoot><tr><th>Total</th><td>{match.scores[0]}</td><td>{match.scores[1]}</td></tr></tfoot>
            </table>
          </> : <>
            <div className={styles.earned}><Portrait ammo={aim.ammo}/><strong>+{shot.points}</strong></div>
            <h1>{players[seat]} scored</h1>
            <p>{shot.points - eliminated * PIG_BONUS} damage · {eliminated} {eliminated === 1 ? 'pig' : 'pigs'} out (+{eliminated * PIG_BONUS})</p>
            <div className={styles.next}>
              <CourseArt course={match.course}/>
              <span><small>{players[match.seat]} up next</small>
                {nextScene ? `Scene ${Math.floor(match.turn / 2) + 1} · ${nextScene.name}` : courses[match.course]}
              </span>
            </div>
          </>}
        </div>
        <div className={styles.actions}>
          {needsLink && <SendLink challenge={challenge} finished={match.ended}/>}
          {phase === 'handoff' && !needsLink && <button className={styles.primary} onClick={takeTurn}>
            {mode === 'link' ? 'Take your shot' : `Pass to ${players[match.seat]}`} →
          </button>}
          {match.ended && <button className={styles.primary} onClick={start}>Play again</button>}
          <button className={styles.secondary} onClick={watch}>Watch shot</button>
          {match.ended && <button className={styles.text} onClick={leave}>Change settings</button>}
        </div>
      </section>
    </div>}

    <dialog ref={pause} onCancel={() => setConfirmExit(false)} className={styles.pause}>
      <h2>Duel paused</h2>
      <p>Drag down and left, then release. You can also set angle and power and press Launch.</p>
      <Guide count={count}/>
      <div className={styles.row}>
        <button className={styles.primary} onClick={() => setConfirmExit(false)}>Keep playing</button>
        <button className={styles.secondary} onClick={leave}>Leave duel</button>
      </div>
      <Link className={styles.text} href="/games#local" onClick={leave}>← Back to games</Link>
    </dialog>
    {error && <div role="alert" className={styles.alert}>
      <p>{error}</p><button className={styles.secondary} onClick={() => setError('')}>Dismiss</button>
    </div>}
  </div>;
}
