'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { MAX_ANGLE, MIN_ANGLE } from '@/lib/fortress/content';
import { createLagoon, throwBall, type Course, type LagoonMatch, type Throw } from '@/lib/lagoon/engine';
import { decodeChallenge, encodeChallenge, replayChallenge, type Challenge } from '@/lib/lagoon/challenge';
import LagoonScene from './LagoonScene';
import styles from './lagoon.module.css';

const courses = [
  ['jetty', 'The Jetty', 'Three rising piers'],
  ['arches', 'The Arches', 'Shared supports'],
  ['spire', 'The Spire', 'A tall glass crown'],
] as const;
const ammo = [
  ['stone', 'Clay', 'Balanced'],
  ['iron', 'Iron', 'Heavy hit'],
  ['bomb', 'Burst', 'Blast radius'],
] as const;
const sides = ['Coral', 'Teal'];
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
  return { ...opening, ammo: ball?.[0] ?? 'stone' };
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
  const [mode, setMode] = useState<Mode>('local');
  const [names, setNames] = useState(['', '']);
  const [session, setSession] = useState<Session | null>(null);
  const [aim, setAim] = useState<Throw>(opening);
  const [frame, setFrame] = useState(0);
  const [error, setError] = useState('');
  const [confirmExit, setConfirmExit] = useState(false);
  const initial = useMemo(() => createLagoon(course), [course]);
  const match = session?.match ?? initial;
  const phase = session?.phase;
  const shot = session?.last;
  const playing = phase === 'replay' && shot;
  const showPrevious = phase && phase !== 'aim' && shot;
  const seat = showPrevious ? shot.before.seat : match.seat;
  const display = playing ? shot.before : match;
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
      setAim(challenge.throws.at(-1) ?? opening);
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
  useEffect(() => {
    if (!playing) return;
    let raf: number;
    const start = performance.now();
    const { replay } = playing;
    const skip = !session?.explicitReplay && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function tick(now: number) {
      const n = Math.floor((now - start) * replay.fps * 1.65 / 1000);
      if (skip || n >= replay.frames.length) { stopReplay(); return; }
      setFrame(Math.max(0, n));
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, session?.explicitReplay]);

  function resetUrl() {
    window.history.replaceState(window.history.state, '', window.location.pathname);
    setError('');
    setConfirmExit(false);
    setAim(opening);
  }
  function start() {
    resetUrl();
    setSession({ match: createLagoon(course), moves: [], phase: 'aim', last: null, received: false });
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
  return <div className={styles.game}>
    <div className={styles.top}>
      <Link href="/games">← All games</Link>
      {session ? <button onClick={() => setConfirmExit(!confirmExit)}>New game</button> : <span>2 players · Unranked</span>}
    </div>
    {confirmExit && <div className={styles.confirm}>
      <p>Leave this duel? Any unsent turn will be lost.</p>
      <div className={styles.row}>
        <button className={styles.secondary} onClick={() => setConfirmExit(false)}>Keep playing</button>
        <button className={styles.primary} onClick={() => { resetUrl(); setSession(null); }}>Leave duel</button>
      </div>
    </div>}
    {error && <p role="alert" className={styles.confirm}>{error}</p>}
    {!session ? <header className={styles.intro}>
      <h1>Lagoon <em>Launch</em></h1>
      <p>Knock down the golden beacons. Three shots each. Highest score wins.</p>
    </header> : <div className={styles.score} aria-label="Scoreboard">
      {players.map((name, i) => <div key={i} data-active={(phase === 'result' ? match.winner : seat) === i}><span>{name}</span><strong>{display.scores[i]}</strong></div>)}
      <span>{courseName}<small>{phase === 'result' ? 'Final' : `Shot ${display.used[seat].length + (phase === 'aim' || playing ? 1 : 0)} of 3`}</small></span>
    </div>}
    <div className={styles.arena}>
      <LagoonScene world={display.worlds[seat]} replay={playing ? shot.replay : undefined} aim={aim} frame={frame}
        ready={phase === 'aim' && !confirmExit} preview={!session} onAim={setAim} onLaunch={launch} />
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
        <button className={styles.primary} onClick={start} disabled={sameName}>Start duel <span aria-hidden="true">↗</span></button>
      </div> : <div className={styles.controls}>
        <div className={styles.summary}>
          <h1 aria-live="polite">{title}</h1>
          {playing ? <button className={styles.secondary} onClick={stopReplay}>Skip replay</button> :
            phase !== 'aim' && <button className={styles.secondary} onClick={watch}>Watch shot</button>}
        </div>
        {phase === 'aim' && <>
          <p>Drag down and left on the lagoon, then release to fire. Or use the controls below.</p>
          <div className={styles.row}>
            {ammo.map(([key, name, hint]) => {
              const used = match.used[seat].includes(key);
              return <button key={key} aria-pressed={aim.ammo === key} disabled={used}
                onClick={() => setAim({ ...aim, ammo: key })}>
                <i data-ball={key}/>{name}<small>{used ? 'Used' : hint}</small>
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
          {phase === 'result' && <p>{players[seat]} scored {shot?.points} on the last shot. {players[0]} {match.scores[0]} · {players[1]} {match.scores[1]}</p>}
          {needsLink && <SendLink challenge={{ course, throws: session.moves }} finished={match.ended} />}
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
      <p>Take turns on identical courses. Use each ball once. Clay is the balanced shot, iron knocks supports loose and burst explodes on impact.</p>
      <p>Score one point for each point of damage, plus 100 per beacon knocked out or dropped into the lagoon. Damage carries over to your next shot. Clear the course and it rebuilds for you.</p>
      <p>After six shots the higher score wins. Equal scores are a draw. Link games are casual. A link records moves only and can be reused. Use the latest one from your partner.</p>
    </details>
  </div>;
}
