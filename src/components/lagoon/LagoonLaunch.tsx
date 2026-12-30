'use client';
import type { WorldState } from '@/lib/fortress/world';

import Link from 'next/link';
import { SCENES, randomSeries } from '@/lib/lagoon/series';
import { useMemo, useEffect, useEffectEvent, useState, useRef } from 'react';
import { useArcadeSignal } from '@/components/live/useArcadeSignal';
import { isRecord } from '@/lib/live/types';
import { boardAt } from '@/lib/lagoon/live';
import { SaveShot, type Online } from './LagoonLive';
import LeaveButton from '@/components/room/LeaveButton';
import { BIRD_ABILITIES, PIG_BONUS, createLagoon, isThrow, lagoonWind, singleVariant, throwBall, type LagoonMatch, type Throw } from '@/lib/lagoon/engine';
import { decodeChallenge, encodeChallenge, replayTurns, type replayChallenge, type Challenge } from '@/lib/lagoon/challenge';
import CourseArt from './CourseArt';
import LagoonSetup, { Guide, ammo, courses, sides, type Settings } from './LagoonSetup';
import LagoonScene from './LagoonScene';
import { Portrait } from './Flock';
import { skillWindow, type Mark } from '@/lib/lagoon/target';
import styles from './lagoon.module.css';

const windAim: Throw = { angle: 39, power: .39, ammo: 'stone' };
const opening: Throw = { angle: 35, power: .45, ammo: 'stone' };
type LastShot = NonNullable<ReturnType<typeof replayChallenge>['last']>;
type Session = {
  match: LagoonMatch; moves: Throw[]; explicitReplay?: boolean;
  last: LastShot | null; phase: 'aim' | 'replay' | 'handoff' | 'result' | 'waiting' | 'saving' | 'spectating';
  remote?: Throw; pulling?: boolean; actor?: string;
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

function onlineTurn({view,userId}: Online): Session {
  if (view.ended) {
    const turn = view.shots.length-1;
    return spectate(boardAt(view,turn),view.shots[turn].move);
  }
  const match = boardAt(view);
  return { match, moves: [], last: null, received: false,
    phase: view.players[match.seat].id === userId ? 'aim' : 'waiting' };
}

// A spectator can render the same shot from its inputs alone. Never advance
// their turn, consume a bird or award points based on this preview.
function spectate(before: LagoonMatch, move: Throw): Session {
  const { replay, points, landed } = throwBall(before,move);
  return { match:before, moves:[], last:{before,replay,points,landed},
    received:true, phase:'spectating', remote:move };
}

function sameAim(a: Throw, b: Throw) {
  return a.angle === b.angle && a.power === b.power && a.ammo === b.ammo;
}

export default function LagoonLaunch({ mode: entry = 'local', onBack, online }: {
  mode?: 'local' | 'solo'; onBack?: () => void; online?: Online;
}) {
  const [settings, update] = useState<Settings>({ course: 'jetty', breeze: false, mode: entry, count: 3, names: ['', ''] });
  const { course, breeze, mode, names } = settings;
  const count = online ? online.view.series.length === 6 ? 6 : 3 : settings.count;
  const solo = mode === 'solo';
  const [best, setBest] = useState(0);
  const bestKey = 'gamehub:lagoon:' + (count === 1 && course === 'jetty' ? '' : 'v5:') + count + ':' + (count === 1 ? course : 'series') + ':' + breeze;
  const pause = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState<Session | null>(() => online ? onlineTurn(online) : null);
  const [shownVersion, setShownVersion] = useState(online?.view.version);
  const [aim, setAim] = useState<Throw>(() => session ? session.remote ?? nextAim(session.match) : opening);
  const [pin,setPin]=useState<{ board: WorldState; mark: Mark } | null>(null);
  const [retrySpent,setRetrySpent]=useState(false);
  const [frame, setFrame] = useState(0);
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState<{ turn: number; total: number } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [drawing,setDrawing] = useState(false);
  const [instance] = useState(() => online ? crypto.randomUUID() : '');
  // If broadcast was lost, play the verified shot once from the saved inputs.
  // A matching confirmation must never cut an in-flight animation short.
  if (online && online.view.version !== shownVersion) {
    const { view, userId } = online;
    const turn = view.shots.length - 1;
    const move = view.shots[turn]?.move;
    const theirs = move && view.players[turn%2].id !== userId;
    const seen = theirs && session?.match.turn === turn && session.remote &&
      sameAim(session.remote,move) && session.remote.abilityFrame === move.abilityFrame;
    setShownVersion(view.version);
    if (!(seen && session.phase === 'spectating')) {
      const next = theirs && !seen ? spectate(boardAt(view,turn),move)
        : view.ended ? null : onlineTurn(online);
      setSession(next);
      if (next) setAim(next.remote ?? nextAim(next.match));
      setFrame(0);
      setConfirmExit(false);
    }
  }
  const phase = session?.phase;
  const shot = session?.last;
  const playing = (phase === 'replay' || phase === 'spectating') && shot;
  const live = !!playing && phase === 'replay' && !session?.explicitReplay && !session?.received;
  const complete = useEffectEvent(() => online?.onComplete());
  useEffect(() => {
    if (online?.view.ended && phase !== 'spectating') complete();
  },[online?.view.ended,phase]);

  const signal = useArcadeSignal(online?.view.stream, packet => {
    if (!online || !session || (session.phase !== 'waiting' && session.phase !== 'spectating') ||
      !isRecord(packet) || packet.turn !== session.match.turn || packet.turn !== online.view.shots.length ||
      typeof packet.instance !== 'string' || packet.instance.length !== 36 || !isThrow(packet.move)) return;
    const { match, remote } = session;
    const move = packet.move;
    if (match.used[match.seat].includes(move.ammo)) return;
    if (packet.type === 'aim' && move.abilityFrame === undefined) {
      // A reloaded actor can start over if their previous flight was never
      // saved. Ignore late aim packets from that same flight.
      if (remote && session.actor === packet.instance) return;
      if (!sameAim(move,aim)) setAim(move);
      if (remote || !!session.pulling !== (packet.pulling === true)) {
        setSession({...onlineTurn(online),pulling:packet.pulling === true});
        setFrame(0);
      }
    } else if (packet.type === 'fly' && (!remote || (remote.abilityFrame === undefined &&
      move.abilityFrame !== undefined && sameAim(remote,move)))) {
      const preview = { ...spectate(match,move), actor:packet.instance };
      setAim(move);
      // An ability can arrive just after the spectator chose Skip.
      // Correct the resting board without starting a second animation.
      if (remote && session.phase === 'waiting') {
        setSession({...preview,phase:'waiting'});
        return;
      }
      setFrame(remote ? Math.min(frame,move.abilityFrame ?? frame) : 0);
      setSession(preview);
    }
  });
  const currentDraw = useEffectEvent(() => ({ move:aim, pulling:drawing }));
  const turnNumber = online?.view.shots.length;
  const stream = online?.view.stream;
  useEffect(() => {
    if (!stream || phase !== 'aim') return;
    // Sample pointer movement at most 12 times per second. An occasional
    // heartbeat restores the drawn position for a joining spectator.
    let last = '', sent = 0;
    const timer = setInterval(() => {
      const draw = currentDraw();
      const key = JSON.stringify(draw);
      if (last === key && Date.now()-sent < 1000) return;
      signal({type:'aim',turn:turnNumber,instance,...draw});
      last = key;
      sent = Date.now();
    },85);
    return () => clearInterval(timer);
  },[stream,phase,turnNumber,signal,instance]);
  const ability = BIRD_ABILITIES[aim.ammo];
  const until = playing ? playing.replay.abilityUntil : -1;
  const activeBoard=playing?playing.before.worlds[playing.before.seat]:session?.match.worlds[session.match.seat];
  const mark=pin && pin.board===activeBoard ? pin.mark : undefined;
  const shotWind=playing?lagoonWind(playing.before):0;
  const windowHint=useMemo(()=>live && mark ? skillWindow(aim,shotWind,mark,until) : null,[live,mark,aim,shotWind,until]);
  const inWindow=windowHint && frame>=windowHint.from && frame<=windowHint.to;
  const armed = live && frame <= until && !confirmExit;
  useEffect(() => {
    if (confirmExit) pause.current?.showModal();
    else pause.current?.close();
  }, [confirmExit]);

  useEffect(() => {
    if (online || solo) return;
    let timer: number | undefined;
    function receive() {
      clearTimeout(timer);
      setRestoring(null);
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
      const turns = replayTurns(challenge);
      const restore = () => {
        if (window.location.hash !== hash) return;
        const step = turns.next();
        if (!step.done) {
          setRestoring({ turn: step.value, total: challenge.throws.length });
          timer = window.setTimeout(restore, 16);
          return;
        }
        setRestoring(null);
        const { match, last } = step.value;
        const count = challenge.series?.length === 6 ? 6 : challenge.series ? 3 : 1;
        update(prev => ({ ...prev, mode: 'link', course: challenge.course, count, breeze: match.breeze }));
        setAim(challenge.throws.at(-1) ?? nextAim(match));
        setFrame(0);
        const skip = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const phase = !last ? 'aim' : !skip ? 'replay' : match.ended ? 'result' : 'handoff';
        setSession({ match, moves: challenge.throws, last, phase, received: !!last });
      };
      restore();
    }
    if (window.location.hash) timer = window.setTimeout(receive, 0);
    window.addEventListener('hashchange', receive);
    return () => { clearTimeout(timer); window.removeEventListener('hashchange', receive); };
  }, [online, solo]);

  const finishedSolo = solo && phase === 'result' ? session?.match.scores[0] : undefined;
  useEffect(() => {
    if (finishedSolo === undefined) return;
    try {
      const record = Math.max(finishedSolo, Number(localStorage.getItem(bestKey)) || 0);
      localStorage.setItem(bestKey, String(record));
      const id = setTimeout(() => setBest(record), 0);
      return () => clearTimeout(id);
    } catch { /* A blocked store never prevents play. */ }
  }, [finishedSolo, bestKey]);

  // A disconnected player may close their tab before submitting the shot.
  // Never strand the spectator on an unconfirmed preview.
  const stale = useEffectEvent(() => {
    if (!online || !session || session.match.turn !== online.view.shots.length) return;
    setSession(onlineTurn(online));
    setAim(nextAim(session.match));
    setFrame(0);
  });
  useEffect(() => {
    if (phase !== 'waiting' || !session?.remote) return;
    const timer = setTimeout(() => stale(), 12000);
    return () => clearTimeout(timer);
  },[phase,session?.remote]);

  function stopReplay() {
    if (session?.phase === 'spectating' && online) {
      if (session.match.turn === online.view.shots.length) {
        setSession({...session, phase:'waiting'});
      } else if (online.view.ended) {
        online.onComplete();
      } else {
        const next = onlineTurn(online);
        setSession(next);
        setAim(nextAim(next.match));
        setFrame(0);
      }
      return;
    }
    setSession(prev => {
      if (prev?.phase !== 'replay') return prev;
      if (online && prev.explicitReplay) return { ...prev, last: null, explicitReplay: false, phase: 'aim' };
      return { ...prev, phase: online ? 'saving' : prev.match.ended ? 'result' : 'handoff' };
    });
  }
  // Re-simulate from the start of the shot, never from the predicted final
  // board. Replace the previous outcome so the move and score count only once.
  function trigger() {
    if (!armed || !playing || !session) return;
    const move = { ...session.moves.at(-1)!, abilityFrame: frame };
    if (online) signal({ type:'fly', instance, turn:playing.before.turn, move });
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
  const finishFlight = useEffectEvent(stopReplay);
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
        if (cursor >= replay.frames.length || (reduce && !session?.explicitReplay && !session?.remote &&
          (!live || Math.floor(cursor) > replay.abilityUntil))) { finishFlight(); return; }
        setFrame(Math.floor(cursor));
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, session?.explicitReplay, session?.remote, live, confirmExit]);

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
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    setError('');
    setConfirmExit(false);
    setAim(opening);
  }
  function retrySolo(){
    if(!solo || online || retrySpent || !session?.last || session.phase!=='handoff')return;
    const before=session.last.before;
    setRetrySpent(true);
    setFrame(0);
    setSession({match:before,phase:'aim',moves:session.moves.slice(0,-1),last:null,received:false});
    const shot=session.moves.at(-1)!;
    setAim({ammo:shot.ammo,angle:shot.angle,power:shot.power});
  }
  function start() {
    setRetrySpent(false);
    setPin(null);
    resetUrl();
    const series = count === 1 ? undefined : randomSeries(count);
    const match = createLagoon(series ? SCENES[series[0]].course : course, breeze, series, !series && course !== 'jetty');
    if (solo) match.solo = true;
    setAim(nextAim(match));
    setSession({ match, moves: [], phase: 'aim', last: null, received: false });
  }
  function launch(move: Throw) {
    if (!session || session.phase !== 'aim' || confirmExit) return;
    if (online) signal({ type:'fly', instance, turn:session.match.turn, move });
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

  function watchOpponent() {
    const shot = online?.view.shots.at(-1);
    if (!online || !shot || session?.phase !== 'aim') return;
    // Recreate the previous player's board, including their wind and skill
    // timing. The viewer's current aim and unused flock stay untouched.
    const before = boardAt(online.view, online.view.shots.length - 1);
    const { replay, points, landed } = throwBall(before, shot.move);
    setFrame(0);
    setSession({ ...session, explicitReplay: true, phase: 'replay', last: { before, replay, points, landed } });
  }

  function leave() {
    resetUrl();
    setSession(null);
    if (document.fullscreenElement) void document.exitFullscreen();
  }
  if (!session && online) return null;
  if (restoring) return <section className={`glass ${styles.restore}`}>
    <Portrait ammo="stone"/>
    <h2>Restoring Lagoon Launch</h2>
    <p role="status">Replaying shot {restoring.turn} of {restoring.total}</p>
    <progress aria-label="Restoring match" value={restoring.turn - 1} max={restoring.total}/>
    <button type="button" className={styles.back} onClick={() => { window.location.hash = ''; }}>Cancel</button>
  </section>;
  if (!session) return <LagoonSetup onBack={onBack} settings={settings} update={update} start={start} error={error} />;

  const { match } = session;
  const showPrevious = phase && phase !== 'aim' && shot;
  const scene = showPrevious ? shot.before : match;
  const seat = scene.seat;
  const index = Math.floor(scene.turn / 2);
  const fort = scene.series ? SCENES[scene.series[index]].variant >= 3 : !!scene.fortified;
  const stage = scene.series ? SCENES[scene.series[index]].name : courses[scene.course];
  const display = playing ? shot.before : match;
  const wind = lagoonWind(scene);
  const players = online ? online.view.players.map(player => player.name) : solo ? ['You'] : sides.map((side, i) => mode === 'link' ? side : names[i].trim() || side);

  const needsLink = mode === 'link' && !session.received;
  const result = solo ? match.scores[0] + ' points' : match.winner === null ? 'A draw!' : `${players[match.winner]} wins!`;
  const summary = phase === 'handoff' || phase === 'result';
  const world = (summary || phase === 'waiting' || phase === 'saving') && shot?.landed ? shot.landed : display.worlds[seat];
  const remaining = world.bodies.filter(b => b.kind === 'royal').length;
  const eliminated = shot?.replay.events.filter(event => event.t === 'ko').length ?? 0;
  const nextScene = match.series && !match.ended ? SCENES[match.series[Math.floor(match.turn / 2)]] : null;
  const turn = scene.series ? `Scene ${index + 1} / ${scene.series.length}` : `Shot ${index + 1} / 3`;
  const challenge: Challenge = {
    course: match.series ? SCENES[match.series[0]].course : match.course,
    breeze: match.breeze, series: match.series, fortified: match.fortified, throws: session.moves,
  };
  const lastOnline = online?.view.shots.at(-1);
  return <div className={styles.duel} data-phase={phase} data-online={!!online} data-solo={solo}>
    <LagoonScene mark={phase==='aim' || armed ? mark:undefined} onMark={point=>setPin(point?{board:world,mark:point}:null)} fort={fort} paused={confirmExit || summary} course={scene.course} wind={wind} world={world} replay={playing ? playing.replay : undefined} aim={session.explicitReplay && lastOnline ? lastOnline.move : aim} frame={frame}
      watchPull={phase === 'waiting' && !session.remote ? !!session.pulling : undefined} onDraw={online ? setDrawing : undefined}
      onAbility={armed ? trigger : undefined} ready={phase === 'aim' && !confirmExit} onAim={setAim} onLaunch={launch} />

    <div className={styles.top}>
      {online?.view.ended ? <span /> : online ? <div className={styles.roomExit}><LeaveButton code={online.code} status="playing" isHost={false} concedes /></div> :
        <button className={styles.exit} aria-label={solo ? 'Exit game' : 'Exit duel'} onClick={() => setConfirmExit(true)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M11 5l-7 7 7 7M4 12h16" /></svg>
          Exit
        </button>}
      <div className={styles.score} aria-label="Scoreboard">
        {players.map((name,i) => <div key={i} data-active={(phase === 'result' ? match.winner : seat) === i}>
          <span>{name}</span><strong>{display.scores[i]}</strong>
        </div>)}
        {solo && <div><span>Pigs</span><strong>{remaining}</strong></div>}
        <p>{phase === 'result' ? 'Final score' : turn}<b>{phase === 'result' ? (match.series ? match.series.length + ' scenes' : stage) : stage}</b></p>
      </div>
      <div className={styles.tools}>
        {!solo && phase === 'aim' && <span className={styles.pigCount} aria-label={remaining + ' pigs remaining'}><Portrait ammo="pig" />× {remaining}</span>}
        {typeof document !== 'undefined' && document.fullscreenEnabled && <button className={styles.icon} onClick={toggleFullscreen} aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d={fullscreen ? 'M1 6h5V1M14 1v5h5M1 14h5v5M19 14h-5v5' : 'M2 7V2h5M13 2h5v5M2 13v5h5M18 13v5h-5'}/>
          </svg>
        </button>}
      </div>
    </div>
    {phase === 'waiting' && <div className={styles.wait} role="status">
      <strong>{session.remote ? 'Confirming shot…' : players[seat] + ' is aiming'}</strong>
      <small>{session.remote ? players[seat] : lastOnline ? 'Your last shot · +' + lastOnline.points : 'Your turn is next'}</small>
    </div>}
    {phase === 'saving' && online && <SaveShot online={online} move={session.moves.at(-1)!} />}
    {phase === 'aim' && <>
      <div className={styles.status}>
        <h1 aria-live="polite">{online || solo ? 'Your shot' : players[seat] + ' to launch'}</h1>
        {lastOnline && <button className={styles.rewatch} onClick={watchOpponent} aria-label="Replay opponent’s shot">
          ▶ Replay +{lastOnline.points}
        </button>}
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
        <div className={styles.coach}>
          <strong>{mark?'Target marked':'Pull back and release'}</strong>
          <small>{mark?'Watch the gold timing zone':'Tap in flight for '+ability.name}</small>
        </div>
      </div>
    </>}
    {playing && <div className={styles.flight}>
      {armed ? <button className={styles.skill} data-cue={!!inWindow} onClick={trigger} aria-label={'Use ' + ability.name}>
        <Portrait ammo={aim.ammo}/><span>{ability.name}<small>{inWindow?'Tap now':mark && !windowHint?'Off target · tap to adjust':ability.hint}</small></span>
        {windowHint && <b className={styles.zone} style={{right:100*windowHint.from/(until+1)+'%',width:100*(1+windowHint.to-windowHint.from)/(until+1)+'%'}}/>}
        <i style={{ transform: 'scaleX(' + (1 - frame/(until+1)) + ')' }}/>
      </button> : <p>{phase === 'spectating' ? 'Watching ' + players[seat] +
        (playing.replay.abilityFrame !== undefined && frame >= playing.replay.abilityFrame ? ' · ' + ability.name : '')
        : !live ? players[seat] + ' · Replay' : playing.replay.abilityFrame !== undefined ? ability.name + ' activated' : 'Shot landed'}</p>}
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
            {solo && <p>Personal best · {Math.max(best, match.scores[0])}</p>}
            <table aria-label="Match scorecard">
              <thead><tr><th>{match.series ? 'Scene' : 'Shot'}</th>{players.map((name,i) => <th key={i}>{name}</th>)}</tr></thead>
              <tbody>{Array.from({ length: match.turn/2 }, (_,i) => {
                const [a,b] = solo ? [match.pointsByTurn[i],0] : match.pointsByTurn.slice(i*2, i*2+2);
                return <tr key={i}><th>{match.series ? SCENES[match.series[i]].name : i+1}</th>
                  <td data-high={a>b}>{a}</td>{!solo && <td data-high={b>a}>{b}</td>}</tr>;
              })}</tbody>
              <tfoot><tr><th>Total</th><td>{match.scores[0]}</td>{!solo && <td>{match.scores[1]}</td>}</tr></tfoot>
            </table>
          </> : <>
            <div className={styles.earned}><Portrait ammo={aim.ammo}/><strong>+{shot.points}</strong></div>
            <h1>{solo ? 'Shot complete' : players[seat] + ' scored'}</h1>
            <p>{shot.points - eliminated * PIG_BONUS} damage · {eliminated} {eliminated === 1 ? 'pig' : 'pigs'} out (+{eliminated * PIG_BONUS})</p>
            <div className={styles.next}>
              <CourseArt course={match.course} variant={nextScene?.variant ?? (match.fortified ? singleVariant(match.course) : 0)}/>
              <span><small>{solo ? 'Up next' : players[match.seat] + ' up next'}</small>
                {nextScene ? `Scene ${Math.floor(match.turn / 2) + 1} · ${nextScene.name}` : courses[match.course]}
              </span>
            </div>
          </>}
        </div>
        <div className={styles.actions}>
          {needsLink && <SendLink challenge={challenge} finished={match.ended}/>}
          {phase === 'handoff' && !needsLink && <button className={styles.primary} onClick={takeTurn}>
            {solo ? (nextScene ? 'Next scene' : 'Next shot') : mode === 'link' ? 'Take your shot' : `Pass to ${players[match.seat]}`} →
          </button>}
          {solo && !retrySpent && phase==='handoff' && <button className={styles.secondary} onClick={retrySolo}>Retry shot · 1 left</button>}
          {match.ended && <button className={styles.primary} onClick={start}>Play again</button>}
          <button className={styles.secondary} onClick={watch}>Watch shot</button>
          {match.ended && <button className={styles.text} onClick={leave}>Change settings</button>}
        </div>
      </section>
    </div>}

    <dialog ref={pause} onCancel={() => setConfirmExit(false)} className={styles.pause}>
      <h2>{solo ? 'Game paused' : 'Duel paused'}</h2>
      <p>Pull down and left, then release. With a keyboard, use the arrow keys to aim and press Enter to fire.</p>
      <Guide count={count} solo={solo}/>
      <div className={styles.row}>
        <button className={styles.primary} onClick={() => setConfirmExit(false)}>Keep playing</button>
        <button className={styles.secondary} onClick={leave}>{solo ? 'Leave game' : 'Leave duel'}</button>
      </div>
      <Link className={styles.text} href="/games#local" onClick={leave}>← Back to games</Link>
    </dialog>
    {error && <div role="alert" className={styles.alert}>
      <p>{error}</p><button className={styles.secondary} onClick={() => setError('')}>Dismiss</button>
    </div>}
  </div>;
}
