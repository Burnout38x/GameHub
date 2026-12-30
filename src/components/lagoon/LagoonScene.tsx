import { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { MAX_ANGLE, MIN_ANGLE } from '@/lib/fortress/content';
import { launcherPosition, type BodyState, type WorldState } from '@/lib/fortress/world';
import type { FramePose } from '@/lib/fortress/physics';
import { PIG_BONUS, lagoonPosition, type Course, type Ball, type Throw, type LagoonReplay } from '@/lib/lagoon/engine';
import { targetAt, type Mark } from '@/lib/lagoon/target';
import styles from './lagoon.module.css';
import { BirdArt, PigArt } from './Flock';
import type { LagoonFrame } from './arena3d';

const X = (x: number) => (x - 22) * 10;
const Y = (y: number) => 342 - y * 10;
const origin = launcherPosition(0);
const palette = {
  wood: ['#6a331d', '#d77a3a', '#ffd685'],
  stone: ['#102838', '#546b7a', '#9cb1b7'],
  glass: ['#165661', '#69d2d8', '#e9ffff'],
  steel: ['#102838', '#546b7a', '#9cb1b7'],
};

function Piece({ body, pose, fort }: { fort: boolean; body: BodyState; pose?: FramePose }) {
  const [, x, y, angle] = pose ?? [body.id, body.x * 100, body.y * 100, body.a * 1000];
  const position = `translate(${X(x / 100)} ${Y(y / 100)}) rotate(${-angle * 0.18 / Math.PI})`;
  if (body.kind === 'royal') return <g transform={fort ? position + ' translate(0 -1) scale(.85)' : position}><PigArt/></g>;
  const [edge, fill, light] = palette[body.material];
  const w = Math.max(body.w, body.h) * 10;
  const h = Math.min(body.w, body.h) * 10;
  return <g transform={`${position} rotate(${body.h > body.w ? 90 : 0}) translate(${-w / 2} ${-h / 2})`}>
    <rect width={w} height={h} rx="1" fill={fill} stroke={edge} strokeWidth="1.3"/>
    <path d={`M1 ${h - 1}V1H${w - 1}`} fill="none" stroke={light} strokeWidth="1.2" />
    {body.material === 'wood' ? <>
      <path d={`M6 3.5 q8 -1 15 0 t${w - 26} 0`} fill="none" stroke={edge} opacity=".5"/>
      <circle cx="3" cy={h/2} r="1" fill={edge}/><circle cx={w-3} cy={h/2} r="1" fill={edge}/>
    </> : <path d={`M7 1l-3 ${h-2}M11 1l-3 ${h-2}M${w-6} 1l-3 ${h-2}`} stroke={light} opacity=".72" strokeWidth="2" />}
    {body.hp < body.maxHp && <path d={`M${w / 2} 0l-3 3 4 1 -3 ${h - 4}`} fill="none" stroke={edge} strokeWidth="1.8"/>}
  </g>;
}

function BallSprite({ ammo, x, y, size }: { ammo: Ball; x: number; y: number; size: number }) {
  return <g transform={`translate(${x} ${y}) scale(${size / 10})`}>
    <BirdArt ammo={ammo} />
  </g>;
}

function Sling({ aim, ready, wind, drawing }: { aim: Throw; ready: boolean; wind: number; drawing: boolean }) {
  const angle = aim.angle * Math.PI / 180;
  const distance = drawing ? Math.min(55, 25 / Math.sin(angle)) * aim.power : 0;
  const x = X(origin.x) - distance * Math.cos(angle);
  const y = Y(origin.y) + distance * Math.sin(angle);
  const front = `M${x-1} ${y+9} L169 246`;
  return <>
    <ellipse cx="140" cy="302" rx="28" ry="4" fill="#22102d" opacity=".4"/>
    <g strokeLinejoin="round" strokeLinecap="round" fill="none">
      {['#2b1b29','#a55329','#f7b451'].map((stroke,i) => <path key={stroke} d="M140 298V290Q118 287 117 275L111 246M140 290Q162 287 163 275L169 246" stroke={stroke} strokeWidth={[17,12,4][i]} transform={i === 2 ? 'translate(-3 -1)' : undefined} />)}
      <path d="M134 291h12M134 296h12" stroke="#56282a" strokeWidth="3" />
      <path d="M105 252l14 -3m-13 8l14 -3m41 -5l14 3m-15 2l14 3" stroke="#ffcf73" strokeWidth="3" />
      <path d={`M111 246L${x-4} ${y+8}`} stroke="#36152a" strokeWidth="5"/>
    </g>
    {ready && <BallSprite ammo={aim.ammo} x={x} y={y} size={12} />}
    <g fill="none" strokeLinecap="round">
      <path d={`M${x-9} ${y+7}q7 7 14 1`} stroke="#542033" strokeWidth="6"/>
      <path d={front} stroke="#36152a" strokeWidth="5"/>
      <path d={front} stroke="#da6247" strokeWidth="1.6"/>
      <circle cx={x-1} cy={y+9} r="3" fill="#ffcc5d" stroke="#5a1b28" strokeWidth="1.6"/>
    </g>
    {drawing && Array.from({ length: 16 }, (_, i) => {
        const t = (i + 1) * .095;
        const point = lagoonPosition(aim,wind,t);
        const py = Y(point.y);
        return py < 301 && <circle key={i} cx={X(point.x)} cy={py} r={3.7 - i * .102} fill="#fffdea" stroke="#5f3131" strokeWidth="1" opacity={1 - i * .035}/>;
    })}
  </>;
}

// Sleeping bodies stop producing poses. Carry their last transform forward.
function readReplay(replay: LagoonReplay) {
  let poses = new Map<number, FramePose>();
  const projectile = replay.events.find(event => event.t === 'spawn')?.id;
  return replay.frames.map(frame => {
    poses = new Map(poses);
    for (const pose of frame) poses.set(pose[0], pose);
    return { poses, ball: projectile === undefined ? undefined : poses.get(projectile) };
  });
}

interface SceneProps {
  fort: boolean; paused: boolean; course: Course; wind: number; world: WorldState; aim: Throw; replay?: LagoonReplay; frame: number; ready: boolean;
  mark?: Mark; onMark: (point: Mark | null) => void;
  onAbility?: () => void;
  watchPull?: boolean;
  onDraw?: (drawing: boolean) => void;
  onAim: (aim: Throw) => void; onLaunch: (aim: Throw) => void;
}

export default function LagoonScene({ mark, onMark, fort, paused, course, wind, world, aim, replay, frame, ready, watchPull, onDraw, onAbility, onAim, onLaunch }: SceneProps) {
  const [closeup, setCloseup] = useState<WorldState | null>(null);
  const inspect = ready && closeup === world;
  const [orbit, setOrbit] = useState(0);
  const [tilt, setTilt] = useState(0);
  const pan = useRef<{id:number; x:number; y:number; start:number; pitch:number} | null>(null);
  const [rendered, setRendered] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const project=useRef<((x:number,y:number)=>Mark|null) | null>(null);
  const help = useId();
  const latest = useRef<LagoonFrame | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; reach: number; start: Throw } | null>(null);
  const keys = useRef<Throw | null>(null);
  const [input, setInput] = useState<'rest' | 'grip' | 'draw' | 'keys'>('rest');
  const loaded = ready || watchPull !== undefined;
  const pulling = watchPull ?? (ready && !inspect && (input === 'draw' || input === 'keys'));
  const notify = useEffectEvent(() => onDraw?.(ready && pulling));
  useEffect(() => { notify(); }, [ready, pulling]);
  function cancel() {
    const previous = drag.current?.start ?? keys.current;
    drag.current = null;
    keys.current = null;
    pan.current = null;
    setInput('rest');
    if (previous && ready) onAim(previous);
  }
  const interrupt = useEffectEvent(cancel);
  useEffect(() => {
    const stop = () => interrupt();
    window.addEventListener('blur', stop);
    window.addEventListener('resize', stop);
    return () => {
      window.removeEventListener('blur', stop);
      window.removeEventListener('resize', stop);
    };
  }, []);
  function towers() {
    cancel();
    setOrbit(0);
    setTilt(0);
    setCloseup(inspect ? null : world);
  }
  function orbitCamera(yaw: number, pitch: number) {
    setOrbit(Math.max(-1.34, Math.min(.74, yaw)));
    setTilt(Math.max(-.19, Math.min(.55, pitch)));
  }
  function key(event: KeyboardEvent<SVGSVGElement>) {
    if (!ready || event.altKey || event.metaKey || event.ctrlKey) return;
    const k = event.key;
    if (k === 'Escape') {
      if (inspect) towers();
      else cancel();
      event.preventDefault();
      return;
    }
    if (drag.current || pan.current) return;
    if (k === 'Enter' || k === ' ') {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) {
        if (inspect) towers();
        else { keys.current = null; setInput('rest'); onLaunch(aim); }
      }
      return;
    }
    const dx = Number(k === 'ArrowRight') - Number(k === 'ArrowLeft');
    const dy = Number(k === 'ArrowUp') - Number(k === 'ArrowDown');
    if (!dx && !dy) return;
    event.preventDefault();
    if (inspect) orbitCamera(orbit + dx * .11, tilt + dy * .064);
    else {
      const step = event.shiftKey ? 5 : 1;
      keys.current ??= aim;
      setInput('keys');
      onAim({ ...aim, angle: Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, aim.angle + dy * step)),
        power: Math.max(0, Math.min(100, Math.round(aim.power * 100) + dx * step)) / 100 });
    }
  }
  function pull(event: PointerEvent<SVGSVGElement>, release: boolean) {
    const start = drag.current;
    if (!ready || !start || start.id !== event.pointerId) return;
    const dx = start.x - event.clientX;
    const dy = event.clientY - start.y;
    const radius = Math.hypot(dx, dy);
    // A short tap, wrong-way sweep or return into the slack zone must never
    // fire. Keep ownership until release so the player can pull again.
    if (dx < -4 || dy < -5 || radius < Math.min(15, start.reach * .17)) {
      if (release) cancel();
      else {
        if (input === 'draw') onAim(start.start);
        setInput('grip');
      }
      return;
    }
    const angle = Math.min(MAX_ANGLE, Math.max(MIN_ANGLE, Math.round(Math.atan2(dy, dx) * 180 / Math.PI)));
    const next = { ...start.start, angle, power: Math.min(100, Math.round(radius / start.reach * 100)) / 100 };
    if (release) {
      drag.current = null;
      setInput('rest');
      onAim(next);
      onLaunch(next);
    } else {
      setInput('draw');
      onAim(next);
    }
  }
  const timeline = useMemo(() => replay ? readReplay(replay) : [], [replay]);
  const pose = timeline[frame];
  const events = replay?.events.filter(e => e.f <= frame) ?? [];
  const removed = new Set(events.flatMap(e => e.t === 'break' || e.t === 'ko' || e.t === 'gone' ? [e.id] : []));
  const ball = pose?.ball && !removed.has(pose.ball[0]) ? pose.ball : undefined;
  const terrain = useMemo(() => {
    const line = [];
    for (let i = 0; i < world.terrain.length; i += 2) line.push(`${X(world.terrain[i])},${Y(world.terrain[i + 1])}`);
    return line.join(' ');
  }, [world.terrain]);
  // Keep high arcs on screen, zooming about the centre of the deck.
  const height = ball ? 302 - Y(ball[2] / 100) : 0;
  const scale = height > 192 ? 192 / height : 1;
  const hits = events.filter(e => e.t === 'ko').length;
  const pigs = world.bodies.filter(b => b.kind === 'royal' && !removed.has(b.id)).length;
  useLayoutEffect(() => {
    latest.current = {
      fort, paused, course, world, aim, wind, frame, inspect, orbit, tilt, drawing: pulling, gripping: input === 'grip',
      abilityFrame:replay?.abilityFrame, fps: replay?.fps ?? 30, loaded,
      activation: replay?.abilityFrame === undefined ? undefined : timeline[replay.abilityFrame]?.ball,
      mark, flying:!!replay, ball, poses:pose?.poses, removed, events,
      trail: timeline.slice(Math.max(0,frame-10),frame).reverse().flatMap(item=>item.ball?[item.ball]:[]),
    };
  });
  useEffect(() => {
    const surface = canvas.current;
    if (!surface || !surface.getContext('webgl2', {antialias:true, alpha:true, powerPreference:'low-power'})) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    function fallback() {
      disposed=true;
      stop?.();
      stop=undefined;
      setRendered(false);
    }
    surface.addEventListener('webglcontextlost',fallback);
    void import('./arena3d').then(({openArena})=>{
      if (disposed) return;
      stop=openArena(surface,()=>latest.current!,find=>{ project.current=find; setRendered(true); });
    }).catch(fallback);
    return () => {
      disposed = true;
      surface.removeEventListener('webglcontextlost',fallback);
      stop?.();
    };
  }, []);
  return <div className={styles.stage} data-marked={!!mark} data-course={course} data-inspect={inspect} data-pulling={pulling} data-renderer={rendered?'3d':'illustrated'}>
    <canvas ref={canvas} aria-hidden="true" className={styles.view} />
    <span id={help} className="sr-only">
      {inspect ? 'Drag or use the arrow keys to rotate the view. Press Escape to aim.' :
        'Pull down and left, then release. Return to your starting point to cancel. Up and down adjust angle, right and left adjust power. Hold Shift for steps of five. Enter fires. Escape cancels the pull.'}
    </span>
    <svg viewBox={inspect && !rendered ? (fort ? '382 95 296 238' : '390 125 270 198') : '0 32 700 350'} className={styles.scene} data-active={ready || !!onAbility}
    role={ready ? 'application' : 'img'} tabIndex={ready ? 0 : undefined}
    aria-label={`${inspect ? 'Tower view' : 'Slingshot on the left'}. ${pigs} sailor pigs remaining on the right.`}
    aria-describedby={ready ? help : undefined}
    aria-keyshortcuts={ready ? 'ArrowUp ArrowDown ArrowLeft ArrowRight Enter Space Escape' : undefined}
    onKeyDown={key}
    onFocus={e => { if (ready && !inspect && e.currentTarget.matches(':focus-visible')) setInput('keys'); }}
    onBlur={() => {
      if (input === 'keys') { keys.current = null; setInput('rest'); }
    }}
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return;
      if (onAbility) { onAbility(); return; }
      if (inspect) {
        e.currentTarget.setPointerCapture(e.pointerId);
        pan.current = { id:e.pointerId, x:e.clientX, y:e.clientY, start:orbit, pitch:tilt };
        return;
      }
      if (!ready) return;

      if (drag.current) return;
      e.preventDefault();
      keys.current = null;
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      const {width,height} = e.currentTarget.getBoundingClientRect();
      const reach = Math.min(182, width * .158, height * .26);
      drag.current = { id:e.pointerId, x:e.clientX, y:e.clientY, start:aim, reach };
      setInput('grip');
    }}
    onPointerMove={e => {
      const p = pan.current;
      if (p && p.id === e.pointerId && inspect) {
        if (rendered) orbitCamera(p.start + (p.x-e.clientX)*3.2/e.currentTarget.clientWidth, p.pitch + (e.clientY-p.y)*1.16/e.currentTarget.clientHeight);
      } else pull(e,false);
    }} onPointerUp={e => {
      const p=pan.current;
      if (p?.id === e.pointerId) {
        pan.current=null;
        if (inspect && Math.hypot(p.x-e.clientX,p.y-e.clientY)<8) {
          const svg=e.currentTarget;
          const rect=svg.getBoundingClientRect();
          const local=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
          const point=rendered ? project.current?.((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height)
            : targetAt(local.x/10+22,(342-local.y)/10);
          if(point)onMark(point);
        }
        return;
      }
      pull(e,true);
    }}
    onLostPointerCapture={e => { if (drag.current?.id === e.pointerId || pan.current?.id === e.pointerId) cancel(); }}
    onPointerCancel={e => { if (drag.current?.id === e.pointerId || pan.current?.id === e.pointerId) cancel(); }}>
    {!rendered && <>
    <defs>
      <pattern id="lagoon-pier" patternUnits="userSpaceOnUse" x="2" y="302" width="72" height="100">
        <path fill="#162635" d="M0 0h72v22H0zM9 20h18v80H9z"/>
        <path fill="#763f35" d="M0 0h71v12H0zM10 21h5v52h-5z"/>
        <path fill="#c67742" d="M0 0h71v5H0zM1 8l44 -2 14 2z"/>
        <circle cx="8" cy="8" r="2" fill="#351f28"/><circle cx="63" cy="8" r="2" fill="#351f28"/>
      </pattern>
    </defs>
    <g transform={`translate(350 302) scale(${scale}) translate(-350 -302)`}>
      <polygon points={`${terrain} 1180,500 -220,500`} fill="url(#lagoon-pier)" />
      <polyline points={terrain} fill="none" stroke="#ffbc68" strokeWidth="2" />
      {wind !== 0 && <g transform={`translate(71 242) scale(${wind < 0 ? -1 : 1} 1)`}>
        <path d="M0 60V-24" stroke="#5d3240" strokeWidth={4}/>
        <circle cy="-24" r="4" fill="#ffdc77"/>
        <path d="M0-20 Q10-27 23-20 T46-21 L38-10 46-4 Q35 3 22-3 T0-3Z" fill="#d44125" stroke="#fff4cf" strokeWidth="1.6"/>
        <path d="M9-15H30L24-20M30-15L24-10" fill="none" stroke="#fff4cf" strokeWidth={3}/>
      </g>}
      <Sling wind={wind} aim={aim} ready={loaded} drawing={pulling}/>
      {world.bodies.map(body => !removed.has(body.id) && <Piece fort={fort} key={body.id} body={body} pose={pose?.poses.get(body.id)} />)}
      {mark && <g transform={`translate(${X(mark.x)} ${Y(mark.y)})`} fill="none" stroke="#ffe19b" strokeWidth="2">
        <circle r="9" stroke="#14293b" strokeWidth="4"/><circle r="9"/><path d="M-14 0h8M6 0h8M0 -14v8M0 6v8"/>
      </g>}
      {replay?.abilityFrame!==undefined && frame>=replay.abilityFrame && frame-replay.abilityFrame<replay.fps*.76 && (()=>{
        const launch=timeline[replay.abilityFrame]?.ball;
        if(!launch)return null;
        const t=(frame-replay.abilityFrame)/(replay.fps*.76);
        const burst=aim.ammo==='bomb', dive=aim.ammo==='stone';
        return <g transform={`translate(${X(launch[1]/100)} ${Y(launch[2]/100)})`} opacity={1-t} strokeLinecap="round" fill="none">
          {Array.from({length:burst?18:4},(_,i)=>burst?
            <path key={i} stroke={i%2?'#ffa238':'#fff2b0'} strokeWidth={4*(1-t)} transform={`rotate(${i*20})`} d={`M${8+t*62} 0h${15*(1-t)}`}/>:
            <path key={i} stroke={i%2?'white':dive?'#52ddea':'#cdb8ff'} strokeWidth="2.3" transform={`translate(${t*22} ${i*6-12}) scale(1 ${dive?1:-1})`}
              d={dive?'M-17 -5Q5 -6 20 32':'M-14 -5Q0 -11 11 3T25 3Q22 -2 18 4'}/>)}
        </g>;
      })()}
      {ball && <>
        {timeline.slice(Math.max(0, frame - 12), frame).reverse().map(({ball: b}, i) => b && <circle key={i} cx={X(b[1]/100)} cy={Y(b[2]/100)} r={5.6 - i * .36} fill="#fff9c9" stroke="#8e391f" strokeWidth="1.1" opacity={.9 - i * .055} />)}
        {replay?.abilityFrame !== undefined && frame >= replay.abilityFrame && frame - replay.abilityFrame < 12 &&
          <circle cx={X(ball[1]/100)} cy={Y(ball[2]/100)} r={12+(frame-replay.abilityFrame)*2}
            fill="none" stroke="#fff09c" strokeWidth="3" opacity={1-(frame-replay.abilityFrame)/12}/>}
        <BallSprite ammo={aim.ammo} x={X(ball[1]/100)} y={Y(ball[2]/100)} size={8} />
      </>}
      {events.map((e, index) => {
        if (e.t !== 'ko' && e.t !== 'boom' && e.t !== 'break') return null;
        const p = (frame - e.f) / 25;
        if (p >= 1) return null;
        const color = e.t === 'break' ? palette[e.m][2] : '#fff288';
        const spread = e.t === 'boom' ? 65 : 34;
        return <g key={index} transform={`translate(${X(e.x)} ${Y(e.y)})`} opacity={1 - p}>
          <circle r={p * spread} stroke={color} strokeWidth={4 * (1-p)} fill="none" />
          {Array.from({ length: 9 }, (_, i) => <rect key={i} x={p * spread * Math.cos(i*2.4)} y={p * spread * Math.sin(i*2.4) + p*p*26} width="5" height="4" fill={color} />)}
          {e.t === 'ko' && <text y={-11 - p*50} fontSize="24" fontWeight="900" textAnchor="middle" paintOrder="stroke" stroke="#532539" strokeWidth="4" fill="#fff69b">+{PIG_BONUS}</text>}
        </g>;
      })}
    </g>
    </>}
    </svg>
    {pulling && <span className={styles.pull} aria-live={input === 'keys' ? 'polite' : 'off'}>
      {input === 'keys' && '↑↓ '}{aim.angle}° · {input === 'keys' && '←→ '}{Math.round(aim.power * 100)}%{input === 'keys' && ' · Enter to fire'}
    </span>}
    {ready && <button type="button" className={styles.inspect} aria-pressed={inspect}
      aria-label={inspect ? 'Return to the slingshot' : 'Inspect pig towers'} onClick={towers}>
      <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9">
        <circle cx="8" cy="8" r="6"/><path d="M13 13l5 5M5 8h6"/>{!inspect && <path d="M8 5v6"/>}
      </svg>
      <span>{inspect ? 'Aim' : 'Towers'}</span>
    </button>}
    {inspect && <div className={styles.orbit}>
      {mark ? <button type="button" onClick={()=>onMark(null)}>Clear target</button> :
        <span>Tap a target{rendered ? ' · Drag to orbit' : ''}</span>}
      {mark && <button type="button" onClick={towers}>Aim here →</button>}
    </div>}
    {replay && hits > 0 && <span aria-live="polite" className={styles.hits}>
      +{hits * PIG_BONUS} · {hits === 1 ? '1 pig' : hits + ' pigs'} out
    </span>}
  </div>;
}
