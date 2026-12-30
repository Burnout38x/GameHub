'use client';
import { useEffect, useRef, useState } from 'react';
import {
  BRAKE, CURRENT, HZ, LEFT, NITRO, RIGHT, bend, car, drive, encounter, lengthFor, ticksFor, type Encounter,
  paceCar, position, startingGrid, timeLabel, nextPad, pads, PAD_HALF_WIDTH, type Pace, type Run,
} from '@/lib/racing/engine';
import { useArcadeSignal } from '../live/useArcadeSignal';
import { networkRace, type Network } from './networkRace';
import { paint } from './paint';
import styles from './race.module.css';

const keys: Record<string, number> = {
  ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT,
  ArrowDown: BRAKE, KeyS: BRAKE, Space: NITRO, ArrowUp: NITRO, KeyW: NITRO,
};
export type Race = { against: Run | null; opponent: string; timeTrial?: boolean; pace?: Pace };
export type Result = { run: Run | null; place: number; total: number; hits: number; longest: number };
const blankHud = {
  place: 0, speed: 0, elapsed: 0, distance: 0, charge: 100, boost: false, dirt: false, countdown: 3,
  curve: 0, gap: 0, peer: 0, encounter: null as Encounter, reconnecting: false, peerMissing: false, crossing: false,
  x: 0, hits: 0, chain: 0, rush: false,
};

export default function Track({ race, quit, finish, online }: {
  race: Race; quit: () => void; finish?: (result: Result) => void; online?: Network;
}) {
  // A room poll, a clock tick or a change to the HUD must not restart WebGL.
  const network = useRef(online);
  const relay = useRef<ReturnType<typeof networkRace> | null>(null);
  const sendHint = useArcadeSignal(online?.view.stream, packet => relay.current?.receive(packet));
  const version = race.against?.version ?? (online ? online.view.circuit ?? 2 : CURRENT);
  const showPads = version >= 4;
  const length = lengthFor(version);
  const maxFrames = ticksFor(version);
  const limit = maxFrames * 1000 / HZ;
  const report = useRef(finish);
  useEffect(() => { network.current = online; report.current = finish; }, [online, finish]);
  const [loadedTrack, setLoadedTrack] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view3d = useRef<HTMLCanvasElement>(null);
  const controls = useRef(new Map<string, number>());
  const lowView = useRef(false);
  const [lowCam,setLowCam] = useState(false);
  function switchCamera() { lowView.current=!lowView.current; setLowCam(lowView.current); }
  const [hud, setHud] = useState(blankHud);
  const [paused, setPaused] = useState(false);
  const [rotate, setRotate] = useState(false);
  const stopped = useRef(false);
  // A short thumb tap can begin and end between two physics ticks.
  const pending = useRef(0);
  const total = race.against || online ? 2 : race.timeTrial ? 1 : 6;

  function pause() {
    controls.current.clear();
    pending.current = 0;
    if (network.current) return;
    stopped.current = true;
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
    const me = car(), others = race.timeTrial ? [] : startingGrid(!!race.against || !!network.current);
    const sync = network.current ? networkRace(me, others[0], sendHint) : null;
    relay.current = sync;
    if (network.current) sync?.(network.current, performance.now(), () => 0);
    let reconnecting = false, peerMissing = false;
    const inputs: number[] = [];
    const cars = [me,...others];
    const view = view3d.current!;
    const visual = cars.map(c => ({ ...c }));
    const prior = cars.map(c => ({ ...c }));
    let engine: ReturnType<typeof import('./drive3d').createDriveView> | undefined;
    let disposed = false;
    let loaded = false;
    let renderedLow = false;
    // A slow or unavailable WebGL chunk must not strand a driver on the grid.
    const fallbackTimer = window.setTimeout(()=>{ if (!loaded && !disposed) fallback(); }, 8500);
    const pointers = controls.current;
    let raf = 0, width = 0, height = 0, frame = -3 * HZ, previous = 0, rest = 0, ended = false;
    function fallback() {
      clearTimeout(fallbackTimer);
      view.hidden = true;
      engine?.dispose();
      engine = undefined;
      el.dataset.renderer = 'canvas';
      loaded = true;
      setLoadedTrack(true);
      if(!disposed && width && height) paint(ctx,width,height,me,others,Math.max(0,frame)/HZ,length,!!sync,showPads);
    }
    function draw() {
      if (!engine) {
        paint(ctx, width, height, me, others, Math.max(0, frame) / HZ, length, !!sync,showPads);
        return;
      }
      // Interpolate two snapshots for high-refresh screens without changing
      // the fixed driving step or the race time stored in a shared link.
      const alpha = sync ? 1 : Math.min(1,rest);
      for (const [i,car] of cars.entries()) {
        Object.assign(visual[i],car);
        for (const key of ['x','distance','steer','lateral','slip'] as const) {
          visual[i][key] = prior[i][key]+(car[key]-prior[i][key])*alpha;
        }
      }
      renderedLow = lowView.current;
      try { engine.render(width,height,Math.max(0,frame-1+alpha)/HZ,renderedLow); }
      catch { fallback(); }
    }
    view.addEventListener('webglcontextlost',fallback);
    if (view.getContext('webgl2',{antialias:true,powerPreference:'high-performance'})) {
      void import('./drive3d').then(({createDriveView})=>{
        if(disposed || loaded) return;
        engine = createDriveView(view,visual,length,showPads);
        view.hidden = false;
        if (width && height) draw();
        clearTimeout(fallbackTimer);
        if (!engine) return; // The first draw may already have switched to canvas.
        el.dataset.renderer = '3d';
        loaded = true;
        setLoadedTrack(true);
        previous = 0;
      }).catch(()=>{if(!disposed) fallback();});
    } else fallback();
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
      if (network.current && (!network.current.view.startAt || height > width)) return;
      if(e.code==='KeyC' && !e.repeat && !e.ctrlKey && !e.metaKey && engine && !stopped.current) switchCamera();
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (network.current) return;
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
    function controlsForFrame() {
      let mask = pending.current;
      pending.current = 0;
      pointers.forEach(value => { mask |= value; });
      return mask;
    }
    function step() {
      if (frame < 0) { frame++; return; }
      const mask = controlsForFrame();
      inputs.push(mask);
      if (engine) cars.forEach((c,i)=>Object.assign(prior[i],c));
      drive(me, mask, frame, version);
      for (const other of others) {
        if (race.against) drive(other, race.against.inputs[frame] ?? 0, frame, version);
        else paceCar(other, frame, race.pace);
      }
      frame++;
      if (me.finish !== null || frame >= maxFrames) {
        ended = true;
        report.current?.({ run: me.finish ? { inputs, ms: me.finish, version } : null, place: position(me, others),
          total: others.length + 1, hits: me.pads ?? 0, longest: me.longest ?? 0 });
      }
    }
    function tick(now: number) {
      const delta = previous ? (now - previous) / 1000 : 0;
      previous = now;
      if (loaded && !stopped.current) {
        // Visibility, blur and rotation pause explicitly. A delayed GPU frame
        // (especially during shader compilation) is not a request to pause.
        if (!sync && document.hidden) pause();
        else {
          const before = frame;
          const current = network.current;
          if (sync && current) {
            if (engine) cars.forEach((c,i)=>Object.assign(prior[i],c));
            const next = sync(current, now, controlsForFrame);
            frame = next.frame;
            rest = next.rest;
            reconnecting = next.reconnecting;
            peerMissing = next.peerMissing;
          } else {
            rest += (delta > 1 ? .1 : delta) * HZ;
            while (rest >= 1 && !ended) { step(); rest--; }
          }
          if (!ended && ((frame > 0 && (frame !== before || engine)) || (engine && renderedLow !== lowView.current))) draw();
          if (frame !== before) {
            if (frame % 3 === 0 || Math.floor(before / 3) !== Math.floor(frame / 3)) {
              setHud({
                place: position(me, others), peer: others[0]?.distance ?? 0, reconnecting,
                x: me.x, hits: me.pads ?? 0, chain: me.chain ?? 0, rush: !!me.rush, peerMissing,
                encounter: current ? encounter(me,others[0]) : null,
                crossing: !!current && (me.finish !== null || frame >= maxFrames), speed: Math.round(me.speed * 3.6),
                elapsed: Math.max(0, Math.round(frame * 1000 / HZ)), distance: me.distance,
                charge: Math.floor(me.charge), boost: me.boost > 0, dirt: Math.abs(me.x) > 1,
                countdown: Math.ceil(-frame / HZ), curve: bend(me.distance + 62),
                gap: Math.round(me.distance - (others[0]?.distance ?? 0)),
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
      relay.current = null;
      cancelAnimationFrame(raf);
      disposed = true;
      clearTimeout(fallbackTimer);
      view.removeEventListener('webglcontextlost',fallback);
      engine?.dispose();
      pointers.clear();
      observer.disconnect();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', visibility);
      if (el.open) el.close();
    };
  }, [race, version, showPads, sendHint, length, maxFrames]);

  function control(mask: number, name: string, label: string) {
    return <button type="button" aria-label={name} data-input={mask} disabled={paused}
      data-boost={mask===NITRO ? (hud.boost?'active':hud.charge<100?'charging':hud.dirt?'gravel':'ready') : undefined}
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
      {mask === NITRO && <>
        <small>{hud.boost ? 'ACTIVE' : hud.charge < 100 ? hud.charge + '%' : hud.dirt ? 'GRAVEL' : 'READY'}</small>
        <i aria-hidden="true" style={{transform:'scaleX('+hud.charge/100+')'}} />
      </>}
    </button>;
  }
  const grid = online && online.view.startAt === null;
  const covered = paused || !!grid || (!!online && rotate);
  const rival = online?.view.drivers[online.rival];
  const me = online?.view.drivers[online.userId];
  const pad = showPads && nextPad(hud.distance);
  const alert = hud.reconnecting ? 'Reconnecting…' : online?.error || (hud.crossing ? 'Confirming finish…'
    : hud.dirt ? hud.x < 0 ? 'Gravel · steer right →' : '← Gravel · steer left'
    : hud.elapsed > limit-12000 ? Math.max(0,Math.ceil((limit - hud.elapsed) / 1000)) + 's left'
    : hud.encounter === 'contact' ? 'Contact' : '');
  const approach = !alert && pad && pad.at - hud.distance <= 145;
  const leave = <button className={styles.leave} type="button" disabled={online?.leaving} onClick={quit}>
    {online ? online.leaving ? 'Leaving…' : 'Leave room' : 'Leave race'}
  </button>;
  return <dialog ref={dialog} className={styles.track} aria-label="Eko Circuit race" data-circuit={version} onCancel={event => { event.preventDefault(); pause(); }}>
    <canvas ref={canvas} aria-label="Lagos waterfront circuit. Steer with left and right arrows, down to brake and space for nitro." />
    <canvas ref={view3d} aria-hidden="true" hidden />
    <div className={styles.hud} inert={covered}>
      <strong>{race.timeTrial ? <small>Driver 1</small> : <>{hud.place || total}<small> / {total}</small></>}</strong>
      <div><span>{online || race.against ? <><b>{race.opponent}</b> · {rival?.car.finish ? 'Finished' :
        hud.gap === 0 ? 'Level' : (hud.gap > 0 ? '+' : '') + hud.gap + ' m'}</> : (length/1000).toFixed(1) + ' KM'}
        {showPads && <em aria-label="Boost pads" className={styles.padCount} data-rush={hud.rush}>{hud.hits}/{pads.length}</em>}</span>
        <progress value={hud.distance} max={length} aria-label="Course progress"/>
        {online && <i className={styles.peer} aria-hidden="true" style={{left:`calc(.7rem + (100% - 1.4rem) * ${hud.peer/length})`}}/>}</div>
      <b>{hud.speed} <small>km/h</small></b>
      <b className={styles.clock}>{timeLabel(hud.elapsed)}</b>
      <button type="button" className={styles.camera} aria-label={lowCam?'Use chase camera':'Use bumper camera'}
        disabled={paused} onClick={switchCamera} aria-pressed={lowCam} title="Switch camera (C)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20" className="mx-auto" aria-hidden="true">
          <path d="M2 7h5l2-3h6l2 3h5v13H2z"/><circle cx="12" cy="13" r="4"/>
        </svg>
      </button>
      {!online && <button type="button" aria-label="Pause race" disabled={paused} onClick={pause}><svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" className="mx-auto" aria-hidden="true"><path d="M3 2H7V16H3ZM11 2H15V16H11Z"/></svg></button>}
      {!covered && leave}
    </div>
    <div className={styles.steering} inert={covered}>{control(LEFT, 'Steer left', '❮')}{control(RIGHT, 'Steer right', '❯')}</div>
    <div className={styles.pedals} inert={covered}>{control(BRAKE, 'Brake', 'Brake')}{control(NITRO, 'Nitro', 'Nitro')}</div>
    {!covered && (hud.countdown >= 0 ? <div className={styles.count}>{hud.countdown || 'GO!'}</div> :
      <div className={styles.cue} data-encounter={hud.encounter} data-alert={hud.dirt} data-rush={hud.rush && !alert}>
        {alert || (hud.rush ? hud.chain > 1 ? 'Boost streak ×' + hud.chain : 'Pad boost!'
          : approach && pad ? <span className={styles.approach} data-aligned={Math.abs(hud.x - pad.x) <= PAD_HALF_WIDTH}>
            <i aria-hidden="true">
              <b style={{left: (1 + pad.x - PAD_HALF_WIDTH)*50 + '%', width: PAD_HALF_WIDTH*100 + '%'}}/>
              <small style={{left: (1 + Math.min(1,Math.max(-1,hud.x)))*50 + '%'}}/>
            </i>Pad · {Math.ceil((pad.at - hud.distance)/5)*5} m
          </span> : hud.encounter === 'draft' ? 'Slipstream · speed boost'
          : hud.peerMissing ? 'Rival reconnecting…'
          : hud.distance > length - 150 ? 'Finish straight' : Math.abs(hud.curve) > .44 ? hud.curve > 0 ? 'Bend →' : '← Bend'
          : hud.encounter === 'alongside' ? 'Side by side' : '')}
      </div>)}
    {online && covered && <div className={styles.scrim}>
      <section className={styles.pause}>
        <h2>{rotate ? 'Turn your phone sideways' : me?.ready ? 'You’re ready' : 'On the grid'}</h2>
        {!grid ? <p>The race clock is running. Rotate to keep driving.</p> : <>
          <p>{race.opponent} {rival?.ready ? 'is ready' : 'is getting ready'} · {online.seconds}s left</p>
          <p>{length/1000} km · 4 lanes. {version >= 3 ? 'Follow closely to gain speed. Pull out before you hit their bumper.' : 'Steer around bends and tap Nitro on the straights.'}</p>
          {showPads && <p>Hit teal arrows for a boost and extra nitro.</p>}
          {!rotate && !me?.ready && <button type="button" disabled={!loadedTrack || online.busy}
            onClick={() => void online.send({ type: 'ready' })}>
            {loadedTrack ? 'Ready to race' : 'Loading track…'}
          </button>}
        </>}
        {online.error && <p role="alert">{online.error}</p>}
        {leave}
      </section>
    </div>}
    {paused && <div className={styles.scrim}>
      <section className={styles.pause}>
        <h2>{rotate ? 'Turn your phone sideways' : 'Race paused'}</h2>
        <p>{rotate ? 'The race will wait for landscape mode.' : 'Steer with the arrows. Brake with ↓ and boost with Space.'}</p>
        {!rotate && showPads && <p>Line up the white dot with the teal strip to hit a boost pad.</p>}
        {!rotate && <button onClick={resume}>{hud.countdown > 0 ? 'Start countdown' : 'Resume race'}</button>}
        <button onClick={quit}>Back to grid</button>
      </section>
    </div>}
  </dialog>;
}
