'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  BRAKE, HZ, LEFT, MAX_TICKS, NITRO, RIGHT, TRACK, bend, car, decodeRun, drive,
  encodeRun, paceCar, position, startingGrid, timeLabel, type Run,
} from '@/lib/racing/engine';
import { paint } from './paint';
import styles from './race.module.css';

const BEST = 'gamehub:eko:1';
const keys: Record<string, number> = {
  ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT,
  ArrowDown: BRAKE, KeyS: BRAKE, Space: NITRO, ArrowUp: NITRO, KeyW: NITRO,
};
type Race = { against: Run | null; opponent: string };
type Result = { run: Run | null; place: number; total: number };
const blankHud = { place: 0, speed: 0, elapsed: 0, distance: 0, charge: 100, boost: false, dirt: false, countdown: 3, curve: 0, gap: 0 };

function Track({ race, quit, finish }: { race: Race; quit: () => void; finish: (result: Result) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const controls = useRef(new Map<string, number>());
  const [hud, setHud] = useState(blankHud);
  const [paused, setPaused] = useState(false);
  const [rotate, setRotate] = useState(false);
  const stopped = useRef(false);
  // A short thumb tap can begin and end between two physics ticks.
  const pending = useRef(0);
  const total = race.against ? 2 : 6;

  function pause() {
    stopped.current = true;
    controls.current.clear();
    pending.current = 0;
    setPaused(true);
  }
  function resume() {
    stopped.current = false;
    setPaused(false);
    dialog.current?.focus();
  }
  useEffect(() => {
    const el = dialog.current!, surface = canvas.current!, ctx = surface.getContext('2d')!;
    el.showModal();
    const me = car(), others = startingGrid(!!race.against);
    const inputs: number[] = [];
    const pointers = controls.current;
    let raf = 0, width = 0, height = 0, frame = -3 * HZ, previous = 0, rest = 0, ended = false;
    function draw() {
      paint(ctx, width, height, me, others, Math.max(0, frame) / HZ);
    }
    function resize() {
      width = surface.clientWidth;
      height = surface.clientHeight;
      const ratio = Math.min(2, window.devicePixelRatio || 1, 1920 / Math.max(1, width));
      surface.width = Math.round(width * ratio);
      surface.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      setRotate(height > width);
      if (height > width) pause();
      if (width && height) draw();
    }
    function down(e: KeyboardEvent) {
      if (e.code === 'KeyP' || e.code === 'Escape') {
        e.preventDefault();
        if (!e.repeat && width >= height) { if (stopped.current) resume(); else pause(); }
      } else if (!stopped.current && keys[e.code] && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        pending.current |= keys[e.code];
        pointers.set(e.code, keys[e.code]);
      }
    }
    function up(e: KeyboardEvent) { pointers.delete(e.code); }
    function visibility() { if (document.hidden) pause(); }
    function step() {
      if (frame < 0) { frame++; return; }
      let mask = pending.current;
      pending.current = 0;
      pointers.forEach(value => { mask |= value; });
      inputs.push(mask);
      drive(me, mask, frame);
      for (const other of others) {
        if (race.against) drive(other, race.against.inputs[frame] ?? 0, frame);
        else paceCar(other, frame);
      }
      frame++;
      if (me.finish !== null || frame >= MAX_TICKS) {
        ended = true;
        finish({ run: me.finish ? { inputs, ms: me.finish } : null, place: position(me, others), total: others.length + 1 });
      }
    }
    function tick(now: number) {
      const delta = previous ? (now - previous) / 1000 : 0;
      previous = now;
      if (!stopped.current) {
        // Background tabs and orientation changes pause without burning race time.
        if (delta > 1) pause();
        else {
          rest += delta * HZ;
          const before = frame;
          while (rest >= 1 && !ended) { step(); rest--; }
          if (frame !== before) {
            draw();
            if (frame % 3 === 0 || Math.floor(before / 3) !== Math.floor(frame / 3)) {
              setHud({
                place: position(me, others), speed: Math.round(me.speed * 3.6),
                elapsed: Math.max(0, Math.round(frame * 1000 / HZ)), distance: me.distance,
                charge: Math.floor(me.charge), boost: me.boost > 0, dirt: Math.abs(me.x) > 1,
                countdown: Math.ceil(-frame / HZ), curve: bend(me.distance + 62),
                gap: Math.round(me.distance - others[0].distance),
              });
            }
          }
        }
      }
      if (!ended) raf = requestAnimationFrame(tick);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', visibility);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      pointers.clear();
      observer.disconnect();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', visibility);
      el.close();
    };
  }, [race, finish]);

  function control(mask: number, name: string, label: string) {
    return <button type="button" aria-label={name} data-input={mask} disabled={paused}
      onPointerDown={event => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        pending.current |= mask;
        controls.current.set('p' + event.pointerId, mask);
      }}
      onLostPointerCapture={event => controls.current.delete('p' + event.pointerId)}
      onPointerUp={event => controls.current.delete('p' + event.pointerId)}
      onPointerCancel={event => {
        controls.current.delete('p' + event.pointerId);
        pending.current &= ~mask;
      }}
      onContextMenu={event => event.preventDefault()}>
      {label}
      {mask === NITRO && <small>{hud.boost ? 'ACTIVE' : hud.charge === 100 ? 'READY' : hud.charge + '%'}</small>}
    </button>;
  }
  return <dialog ref={dialog} className={styles.track} aria-label="Eko Circuit race" onCancel={event => { event.preventDefault(); pause(); }}>
    <canvas ref={canvas} aria-label="Lagos waterfront circuit. Steer with left and right arrows, down to brake and space for nitro." />
    <div className={styles.hud}>
      <strong>{hud.place || total}<small> / {total}</small></strong>
      <div><span>{race.against ? race.opponent + ' · ' + (hud.gap > 0 ? '+' : '') + hud.gap + ' m' : 'LAGOS  /  2.4 KM'}</span>
        <progress value={hud.distance} max={TRACK} aria-label="Course progress"/></div>
      <b>{hud.speed} <small>km/h</small></b>
      <b className={styles.clock}>{timeLabel(hud.elapsed)}</b>
      <button type="button" aria-label="Pause race" disabled={paused} onClick={pause}><svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" className="mx-auto" aria-hidden="true"><path d="M3 2H7V16H3ZM11 2H15V16H11Z"/></svg></button>
    </div>
    <div className={styles.steering}>{control(LEFT, 'Steer left', '❮')}{control(RIGHT, 'Steer right', '❯')}</div>
    <div className={styles.pedals}>{control(BRAKE, 'Brake', 'Brake')}{control(NITRO, 'Nitro', 'Nitro')}</div>
    {!paused && (hud.countdown >= 0 ? <div className={styles.count}>{hud.countdown || 'GO!'}</div> :
      <div className={styles.cue} data-alert={hud.dirt}>
        {hud.dirt ? 'Gravel · steer back' : hud.elapsed > 88000 ? Math.ceil((100000 - hud.elapsed) / 1000) + 's left'
          : hud.distance > TRACK - 150 ? 'Finish straight' : Math.abs(hud.curve) > .44 ? hud.curve > 0 ? 'Bend →' : '← Bend' : ''}
      </div>)}
    {paused && <div className={styles.scrim}>
      <section className={styles.pause}>
        <h2>{rotate ? 'Turn your phone sideways' : 'Race paused'}</h2>
        <p>{rotate ? 'The race will wait for landscape mode.' : 'Steer with the arrows. Brake with ↓ and boost with Space.'}</p>
        {!rotate && <button onClick={resume}>{hud.countdown > 0 ? 'Start countdown' : 'Resume race'}</button>}
        <button onClick={quit}>Back to grid</button>
      </section>
    </div>}
  </dialog>;
}

export default function EkoCircuit() {
  const [best, setBest] = useState<Run | null>(null);
  const [invitation, setInvitation] = useState<Run | null>(null);
  const [race, setRace] = useState<Race | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [notice, setNotice] = useState('');
  const [record, setRecord] = useState(false);
  const [copy, setCopy] = useState('');
  const [url, setUrl] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    function receive() {
      const hash = window.location.hash;
      const run = decodeRun(hash);
      setInvitation(run);
      setNotice(hash && !run ? 'That challenge is incomplete. Ask your friend for a fresh race link.' : '');
      setRace(null);
      setResult(null);
      try { setBest(decodeRun(localStorage.getItem(BEST) ?? '')); }
      catch { setNotice('Best times are only available while this page stays open.'); }
    }
    const timer = window.setTimeout(receive, 0);
    window.addEventListener('hashchange', receive);
    return () => { clearTimeout(timer); window.removeEventListener('hashchange', receive); };
  }, []);
  function start(against: Run | null, opponent = 'Friend') {
    setResult(null);
    setNotice('');
    setCopy('');
    setRace({ against, opponent });
  }
  function quit() {
    setRace(null);
    setResult(null);
    setCopy('');
  }
  function finish(outcome: Result) {
    setResult(outcome);
    const run = outcome.run;
    setRecord(!!run && (!best || run.ms < best.ms));
    if (run) {
      const hash = encodeRun(run.inputs);
      setUrl(location.origin + location.pathname + hash);
      if (!best || run.ms < best.ms) {
        setBest(run);
        try { localStorage.setItem(BEST, hash); }
        catch { setNotice('Your best run is available until you close this page.'); }
      }
    }
    requestAnimationFrame(() => heading.current?.focus());
  }
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Beat my time on Eko Circuit', url });
      else { await navigator.clipboard.writeText(url); setCopy('Copied. Send the link to a friend.'); }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setCopy('Select and copy your link below.');
    }
  }
  const run = result?.run;
  const gap = run && race?.against ? run.ms - race.against.ms : null;
  const title = !result ? 'Eko Circuit' : !run ? 'Time’s up' : gap !== null ?
    gap === 0 ? 'Dead heat' : gap < 0 ? 'You won!' : 'Just behind' : result.place === 1 ? 'First place!' : 'Across the line';
  return <div className={styles.game}>
    <div className={styles.head}><Link href="/games">← All games</Link><span>Best · {best ? timeLabel(best.ms) : 'No time yet'}</span></div>
    <div className={styles.card}>
      <div className={styles.cover}>
        <Image src="/covers/eko-circuit.webp" alt="Two sports cars racing along the Lagos waterfront at sunset" width={960} height={540} priority />
        <span>Lagos <i/> Waterfront sprint</span>
      </div>
      <div className={styles.details}>
        <span className={styles.eyebrow}>{result ? run ? 'Race result' : '100 seconds elapsed' : 'Landscape · 2.4 km'}</span>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {result ? <>
          {run ? <>
            <div className={styles.finish}><b>{timeLabel(run.ms)}</b> {result.place} / {result.total}</div>
            <p>{gap === null ? 'Six-car sprint' : gap === 0 ? 'Same time to the millisecond' : (Math.abs(gap) / 1000).toFixed(3) + ' seconds ' + (gap < 0 ? 'ahead' : 'behind')} {record && ' · Personal best'}</p>
            <button onClick={() => start(run, 'Last run')}>Pass to the next driver →</button>
            <button onClick={share}>Share race link</button>
            <input aria-label="Race link" readOnly value={url} onFocus={event => event.currentTarget.select()} />
            <p role="status">{copy || 'Race this exact run on another screen. Your link contains only driving inputs.'}</p>
          </> : <p>Get back on the asphalt quickly. The gravel slows you down.</p>}
          <button onClick={() => start(race!.against, race!.opponent)}>Race again</button>
          <button onClick={quit}>Back to grid</button>
        </> : <>
          <p>Beat five rivals to the finish, then pass the phone or send your run to a friend. Fastest time wins.</p>
          {invitation && <button onClick={() => start(invitation)}>Race a friend · {timeLabel(invitation.ms)}</button>}
          <button onClick={() => start(null)}>Start sprint <span aria-hidden="true">↗</span></button>
          {best && <button onClick={() => start(best, 'Best')}>Chase your best</button>}
          <div className={styles.how}>
            <strong>Auto acceleration · Non-contact</strong>
            <p>Hold the arrows to steer. Brake before bends. Tap Nitro for a burst of speed. Stay central through turns to recharge. Finish in 100 seconds.</p>
            <p>Keyboard · ← → steer, ↓ brake, Space boost, P pause.</p>
          </div>
        </>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>
    {race && !result && <Track race={race} quit={quit} finish={finish} />}
  </div>;
}
