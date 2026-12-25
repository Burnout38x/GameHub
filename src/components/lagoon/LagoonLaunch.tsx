'use client';

import Link from 'next/link';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { MAX_ANGLE, MIN_ANGLE } from '@/lib/fortress/content';
import { BIRD_ABILITIES, PIG_BONUS, createLagoon, lagoonWind, throwBall, type Course, type LagoonMatch, type Throw } from '@/lib/lagoon/engine';
import { decodeChallenge, encodeChallenge, replayChallenge, type Challenge } from '@/lib/lagoon/challenge';
import LagoonScene from './LagoonScene';
import { Portrait } from './Flock';
import styles from './lagoon.module.css';

const courses = [
  ['jetty', 'The Jetty', 'Three rising piers'],
  ['arches', 'The Arches', 'Shared supports'],
  ['spire', 'The Spire', 'A tall glass crown'],
] as const;
const ammo = [
  ['stone', 'Kingfisher', 'Swift dive'],
  ['iron', 'Hornbill', 'Heavy strike'],
  ['bomb', 'Sunbird', 'Burst on impact'],
] as const;
const sides = ['Coral', 'Teal'];
const windAim: Throw = { angle: 39, power: .39, ammo: 'stone' };
const opening: Throw = { angle: 35, power: .45, ammo: 'stone' };
type Mode = 'local' | 'link';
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
  const [course, setCourse] = useState<Course>('jetty');
  const [breeze, setBreeze] = useState(false);
  const [mode, setMode] = useState<Mode>('local');
  const [names, setNames] = useState(['', '']);
  const [session, setSession] = useState<Session | null>(null);
  const [aim, setAim] = useState<Throw>(opening);
  const [frame, setFrame] = useState(0);
  const [error, setError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const initial = useMemo(() => createLagoon(course, breeze), [course, breeze]);
  const match = session?.match ?? initial;
  const phase = session?.phase;
  const shot = session?.last;
  const playing = phase === 'replay' && shot;
  const live = !!playing && !session?.explicitReplay && !session?.received;
  const ability = BIRD_ABILITIES[aim.ammo];
  const until = playing ? playing.replay.abilityUntil : -1;
  const armed = live && frame <= until && !confirmExit;
  const showPrevious = phase && phase !== 'aim' && shot;
  const seat = showPrevious ? shot.before.seat : match.seat;
  const display = playing ? shot.before : match;
  const wind = lagoonWind(showPrevious ? shot.before : match);
  const players = sides.map((side, i) => mode === 'link' ? side : names[i].trim() || side);
  const sameName = players[0].toLowerCase() === players[1].toLowerCase();
  const courseName = courses.find(([key]) => key === course)![1];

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
      setMode('link');
      setCourse(challenge.course);
      setBreeze(match.breeze);
      setAim(challenge.throws.at(-1) ?? nextAim(match));
      setFrame(0);
      setSession({ match, moves: challenge.throws, last, phase: last ? 'replay' : 'aim', received: true });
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
      last: { before: playing.before, replay: result.replay, points: result.points },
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
        const dt = previous ? Math.min((now - previous) / 1000, .15) : 0;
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
    setAim(breeze ? windAim : opening);
    setSession({ match: createLagoon(course, breeze), moves: [], phase: 'aim', last: null, received: false });
  }
  function launch(move: Throw) {
    if (!session || session.phase !== 'aim' || confirmExit) return;
    const result = throwBall(session.match, move);
    setFrame(0);
    setSession({
      match: result.match, moves: [...session.moves, move], phase: 'replay', received: false,
      last: { before: session.match, replay: result.replay, points: result.points },
    });
  }
  function takeTurn() {
    if (!session) return;
    setAim(nextAim(match));
    setSession({ ...session, phase: 'aim' });
  }
  function watch() {
    if (!session) return;
    setFrame(0);
    setSession({ ...session, explicitReplay: true, phase: 'replay' });
  }
  const needsLink = mode === 'link' && !session?.received;
  const result = match.winner === null ? 'A draw!' : `${players[match.winner]} wins!`;
  const title = phase === 'aim' ? `${players[seat]} to launch` : phase === 'result' ? result
    : playing ? `${players[seat]} in flight` : `${players[seat]} scored ${shot?.points} ${shot?.points === 1 ? 'point' : 'points'}`;
  const remaining = display.worlds[seat].bodies.filter(b => b.kind === 'royal').length;
  const eliminated = shot?.replay.events.filter(event => event.t === 'ko').length ?? 0;
  return <div className={`${styles.game} ${session ? styles.duel : ''}`} data-phase={phase}>
    <div className={styles.top}>
      <Link href="/games" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); }}>← All games</Link>
      {session && typeof document !== 'undefined' && document.fullscreenEnabled && <button className={styles.expand} onClick={toggleFullscreen} aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}>
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d={fullscreen ? 'M1 6h5V1M14 1v5h5M1 14h5v5M19 14h-5v5' : 'M2 7V2h5M13 2h5v5M2 13v5h5M18 13v5h-5'}/>
        </svg>
      </button>}
      {session ? <button onClick={() => { setError(''); setConfirmExit(!confirmExit); }}>New game</button> : <span>2 players · Unranked</span>}
    </div>
    {confirmExit && <div className={styles.confirm}>
      <p>Leave this duel? Any unsent turn will be lost.</p>
      <div className={styles.row}>
        <button className={styles.secondary} onClick={() => setConfirmExit(false)}>Keep playing</button>
        <button className={styles.primary} onClick={() => { resetUrl(); setSession(null); if (document.fullscreenElement) void document.exitFullscreen(); }}>Leave duel</button>
      </div>
    </div>}
    {error && <div role="alert" className={styles.confirm}>
      <p>{error}</p>
      {session && <button className={styles.secondary} onClick={() => setError('')}>Dismiss</button>}
    </div>}
    {!session ? <header className={styles.intro}>
      <h1>Lagoon <em>Launch</em></h1>
      <p>Launch three birds at the sailor pigs. Tap during flight to dive, lift or burst. Turn sideways for a wider view.</p>
    </header> : <div className={styles.score} aria-label="Scoreboard">
      {players.map((name, i) => <div key={i} data-active={(phase === 'result' ? match.winner : seat) === i}><span>{name}</span><strong>{display.scores[i]}</strong></div>)}
      <span>{courseName}<small>{phase === 'result' ? 'Final' : `Shot ${display.used[seat].length + (phase === 'aim' || playing ? 1 : 0)} of 3`}</small></span>
    </div>}
    <div className={styles.arena}>
      <LagoonScene wind={wind} world={display.worlds[seat]} replay={playing ? shot.replay : undefined} aim={!session && breeze ? windAim : aim} frame={frame}
        onAbility={armed ? trigger : undefined} ready={phase === 'aim' && !confirmExit} preview={!session} onAim={setAim} onLaunch={launch} />
      {armed && <button type="button" className={styles.skill} onClick={trigger} aria-label={'Use ' + ability.name}>
        <Portrait ammo={aim.ammo}/><span>{ability.name}<small>{ability.hint}</small></span>
        <i style={{ transform: 'scaleX(' + (1 - frame/(until+1)) + ')' }} />
      </button>}
      {phase === 'aim' && <div className={styles.pigCount} aria-label={remaining + ' pigs remaining'}><Portrait ammo="pig" /><strong>× {remaining}</strong></div>}
      {!session ? <div className={styles.setup}>
        <div>
          <h2>Choose a course</h2>
          <div className={styles.row}>
            {courses.map(([key, name, detail]) => <button key={key} aria-pressed={key === course}
              onClick={() => setCourse(key)}>
              {name}<small>{detail}</small>
            </button>)}
          </div>
        </div>
        <div>
          <h2>Conditions</h2>
          <div className={styles.row}>
            <button aria-pressed={!breeze} onClick={() => setBreeze(false)}>Calm<small>Steady aim</small></button>
            <button aria-pressed={breeze} onClick={() => setBreeze(true)}>Sea breeze<small>Changes each round</small></button>
          </div>
        </div>
        <div>
          <h2>How are you playing?</h2>
          <div className={styles.row}>
            <button aria-pressed={mode === 'local'} onClick={() => setMode('local')}>Pass &amp; play</button>
            <button aria-pressed={mode === 'link'} onClick={() => setMode('link')}>Play by link</button>
          </div>
          {mode === 'local' ? <div className={styles.names}>
            {sides.map((side, i) => <label key={side}>Player {i + 1}<input value={names[i]} maxLength={18} placeholder={side}
              onChange={e => setNames(names.map((name, idx) => idx === i ? e.target.value : name))} /></label>)}
          </div> : <p>Coral goes first. Send a fresh link after each shot. Anyone with the link can replay that turn.</p>}
          {sameName && <p role="alert">Choose different player names.</p>}
        </div>
        <div className={styles.flock}>
          <h2>Your flock</h2>
          {ammo.map(([key, name, hint])=><div key={key}><Portrait ammo={key}/><span>{name}<small>{hint}</small></span></div>)}
        </div>
        <button className={styles.primary} onClick={start} disabled={sameName}>Start duel <span aria-hidden="true">↗</span></button>
      </div> : <div className={styles.controls}>
        <div className={styles.summary}>
          <h1 aria-live="polite">{title}</h1>
          {playing ? <button className={styles.secondary} onClick={stopReplay}>Skip replay</button> :
            phase !== 'aim' && <button className={styles.secondary} onClick={watch}>Watch shot</button>}
        </div>
        {live && <p className={styles.flightHint}>{armed ? 'Tap the scene or press Space before impact.' :
          playing && playing.replay.abilityFrame !== undefined ? ability.name + ' activated' : 'Shot landed'}</p>}
        {phase === 'aim' && <>
          {match.breeze && <div className={styles.wind}>
            <strong>{wind > 0 ? 'Tailwind →' : '← Headwind'} {Math.abs(wind).toFixed(1)} m/s²</strong>
            <span>{wind > 0 ? 'Ease off the power' : 'Add a little power'}</span>
          </div>}
          <p className={styles.guide}>Pull down and left to launch. Tap in flight for {ability.name}.</p>
          <div className={styles.row}>
            {ammo.map(([key, name, hint]) => {
              const used = match.used[seat].includes(key);
              return <button key={key} title={hint + ' · ' + BIRD_ABILITIES[key].hint} aria-label={name+' · '+(used?'Used':hint)} aria-pressed={aim.ammo === key} disabled={used}
                onClick={() => setAim({ ...aim, ammo: key })}>
                <Portrait ammo={key}/><span>{name}<small>{used ? 'Used' : BIRD_ABILITIES[key].name}</small></span>
              </button>;
            })}
          </div>
          <div className={styles.aim}>
            <label>Angle <b>{aim.angle}°</b><input type="range" aria-label="Angle" min={MIN_ANGLE} max={MAX_ANGLE} value={aim.angle}
              onChange={e => setAim({ ...aim, angle: e.target.valueAsNumber })} /></label>
            <label>Power <b>{Math.round(aim.power*100)}%</b><input type="range" aria-label="Power" min={0} max={100} value={Math.round(aim.power * 100)}
              onChange={e => setAim({ ...aim, power: e.target.valueAsNumber / 100 })} /></label>
            <button className={styles.primary} disabled={confirmExit} onClick={() => launch(aim)}>Launch <span aria-hidden="true">↗</span></button>
          </div>
        </>}
        {(phase === 'handoff' || phase === 'result') && <>
          {phase === 'handoff' && <p className={styles.outcome}><Portrait ammo="pig"/>{eliminated ? eliminated+' knocked out · +'+PIG_BONUS*eliminated+' bonus' : 'No pigs knocked out this shot'}</p>}
          {phase === 'result' && <p>{players[seat]} scored {shot?.points} on the last shot. {players[0]} {match.scores[0]} · {players[1]} {match.scores[1]}</p>}
          {needsLink && <SendLink challenge={{ course, breeze: match.breeze, throws: session.moves }} finished={match.ended} />}
          {phase === 'handoff' && !needsLink && <>
            <p>{players[match.seat]} is up next. Each player has their own copy of the course.</p>
            <button className={styles.primary} onClick={takeTurn}>{mode === 'link' ? 'Take your shot' : `Pass to ${players[match.seat]}`} →</button>
          </>}
          {match.ended && <button className={styles.primary} onClick={start}>Play again</button>}
        </>}
      </div>}
    </div>
    <details className={styles.rules}>
      <summary>Scoring &amp; rules</summary>
      <p>Take turns on identical courses. Use each bird once. The kingfisher flies fast, the hornbill hits hard and the sunbird bursts on impact.</p>
      <p>Tap the scene or use Space once in flight, before the first impact. Dive onto a deck with the kingfisher, lift over a pier with the hornbill or burst above the pigs with the sunbird. Let the bird fly to keep its natural arc.</p>
      <p>With Sea breeze on, wind changes after each pair of shots. Both players get the same wind and the dots show its effect.</p>
      <p>Score one point for each point of damage, plus {PIG_BONUS} per sailor pig knocked out or dropped into the lagoon. Damage carries over to your next shot. Clear the course and it rebuilds for you.</p>
      <p>After six shots the higher score wins. Equal scores are a draw. Link games are casual. A link records moves only and can be reused. Use the latest one from your partner.</p>
    </details>
  </div>;
}
