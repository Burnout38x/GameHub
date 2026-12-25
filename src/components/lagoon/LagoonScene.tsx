import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { MAX_ANGLE, MIN_ANGLE } from '@/lib/fortress/content';
import { launcherPosition, type BodyState, type WorldState } from '@/lib/fortress/world';
import type { FramePose } from '@/lib/fortress/physics';
import { PIG_BONUS, lagoonPosition, type Course, type Ball, type Throw, type LagoonReplay } from '@/lib/lagoon/engine';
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

function Piece({ body, pose }: { body: BodyState; pose?: FramePose }) {
  const [, x, y, angle] = pose ?? [body.id, body.x * 100, body.y * 100, body.a * 1000];
  const position = `translate(${X(x / 100)} ${Y(y / 100)}) rotate(${-angle * 0.18 / Math.PI})`;
  if (body.kind === 'royal') return <g transform={position}><PigArt/></g>;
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

function Sling({ aim, ready, wind }: { aim: Throw; ready: boolean; wind: number }) {
  const distance = ready ? 22 + 48 * aim.power : 0;
  const angle = aim.angle * Math.PI / 180;
  const x = X(origin.x) - distance * Math.cos(angle);
  const y = Y(origin.y) + distance * Math.sin(angle);
  return <>
    <ellipse cx="140" cy="302" rx="28" ry="4" fill="#22102d" opacity=".4"/>
    <g strokeLinejoin="round" strokeLinecap="round" fill="none">
      {['#2b1b29','#a55329','#f7b451'].map((stroke,i) => <path key={stroke} d="M140 298V275Q137 267 127 264L119 241M140 275Q152 268 155 259L160 238" stroke={stroke} strokeWidth={[17,12,4][i]} transform={i === 2 ? 'translate(-3 -1)' : undefined} />)}
      <path d="M134 287h12M134 292h12M134 282h12" stroke="#56282a" strokeWidth="3" />
      <path d={`M160 239L${x} ${y}L119 242`} stroke="#36152a" strokeWidth="5" />
      <path d={`M160 238L${x} ${y-1}L119 241`} stroke="#ef7449" strokeWidth="1.4" />
      <path d="M112 244l14 -4m-13 8l14 -4m26 -10l14 4m-15 0l14 4" stroke="#ffcf73" strokeWidth="3" />
    </g>
    {ready && <>
      <BallSprite ammo={aim.ammo} x={x} y={y} size={12} />
      {Array.from({ length: 16 }, (_, i) => {
        const t = (i + 1) * .095;
        const point = lagoonPosition(aim,wind,t);
        const py = Y(point.y);
        return py < 301 && <circle key={i} cx={X(point.x)} cy={py} r={3.7 - i * .102} fill="#fffdea" stroke="#5f3131" strokeWidth="1" opacity={1 - i * .035}/>;
      })}
    </>}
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
  paused: boolean; course: Course; wind: number; world: WorldState; aim: Throw; replay?: LagoonReplay; frame: number; ready: boolean;
  onAbility?: () => void;
  onAim: (aim: Throw) => void; onLaunch: (aim: Throw) => void;
}

export default function LagoonScene({ paused, course, wind, world, aim, replay, frame, ready, onAbility, onAim, onLaunch }: SceneProps) {
  const [closeup, setCloseup] = useState<WorldState | null>(null);
  const inspect = ready && closeup === world;
  const [orbit, setOrbit] = useState(0);
  const pan = useRef<{id:number; x:number; start:number} | null>(null);
  const [rendered, setRendered] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef<LagoonFrame | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; start: Throw } | null>(null);
  const [pulling, setPulling] = useState(false);
  function pull(event: PointerEvent<SVGSVGElement>, release: boolean) {
    const start = drag.current;
    if (!ready || !start || start.id !== event.pointerId) return;
    const dx = start.x - event.clientX;
    const dy = event.clientY - start.y;
    const radius = Math.hypot(dx, dy);
    if (release) drag.current = null;
    setPulling(!release && radius >= 10 && dx >= 0 && dy >= -6);
    if (dx < 0 || dy < -6 || radius < 10) {
      onAim(start.start);
      return;
    }
    const angle = Math.min(MAX_ANGLE, Math.max(MIN_ANGLE, Math.round(Math.atan2(dy, dx) * 180 / Math.PI)));
    const fullPull = Math.min(146, event.currentTarget.getBoundingClientRect().width * .23);
    const next = { ...start.start, angle, power: Math.min(100, Math.round(radius / fullPull * 100)) / 100 };
    onAim(next);
    if (release) onLaunch(next);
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
  const scale = height > 276 ? 276 / height : 1;
  const hits = events.filter(e => e.t === 'ko').length;
  const pigs = world.bodies.filter(b => b.kind === 'royal' && !removed.has(b.id)).length;
  useLayoutEffect(() => {
    latest.current = {
      paused, course, world, aim, wind, frame, inspect, orbit, abilityFrame:replay?.abilityFrame, fps: replay?.fps ?? 30, loaded: ready,
      flying:!!replay, ball, poses:pose?.poses, removed, events,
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
      stop=openArena(surface,()=>latest.current!,()=>setRendered(true));
    }).catch(fallback);
    return () => {
      disposed = true;
      surface.removeEventListener('webglcontextlost',fallback);
      stop?.();
    };
  }, []);
  return <div className={styles.stage} data-course={course} data-inspect={inspect} data-pulling={pulling} data-renderer={rendered?'3d':'illustrated'}>
    <canvas ref={canvas} aria-hidden="true" className={styles.view} />
    <svg viewBox={inspect && !rendered ? '390 125 270 198' : '0 0 700 350'} className={styles.scene} data-active={ready || (inspect && rendered) || !!onAbility}
    role="img" aria-label={`Slingshot on the left. ${pigs} sailor pigs remaining on the right.`}
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return;
      if (onAbility) { onAbility(); return; }
      if (inspect && rendered) {
        e.currentTarget.setPointerCapture(e.pointerId);
        pan.current = { id:e.pointerId, x:e.clientX, start:orbit };
        return;
      }
      if (!ready) return;
      if (inspect) { setCloseup(null); return; }
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: aim };
    }}
    onPointerMove={e => {
      const p = pan.current;
      if (p && p.id === e.pointerId && inspect) {
        setOrbit(Math.min(.85, Math.max(-.85,p.start + (p.x - e.clientX)*3.2/e.currentTarget.clientWidth)));
      } else pull(e,false);
    }} onPointerUp={e => { pan.current = null; pull(e,true); }}
    onLostPointerCapture={() => { setPulling(false); pan.current = null; drag.current = null; }}
    onPointerCancel={() => { if (drag.current) onAim(drag.current.start); drag.current = null; }}>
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
      <Sling wind={wind} aim={aim} ready={ready}/>
      {world.bodies.map(body => !removed.has(body.id) && <Piece key={body.id} body={body} pose={pose?.poses.get(body.id)} />)}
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
    {ready && pulling && <span className={styles.pull}>{aim.angle}° · {Math.round(aim.power * 100)}%</span>}
    {ready && <button type="button" className={styles.inspect} aria-pressed={inspect}
      aria-label={inspect ? 'Return to the slingshot' : 'Inspect pig towers'} onClick={() => { setOrbit(0); setCloseup(inspect ? null : world); }}>
      <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9">
        <circle cx="8" cy="8" r="6"/><path d="M13 13l5 5M5 8h6"/>{!inspect && <path d="M8 5v6"/>}
      </svg>
      <span>{inspect ? 'Aim' : 'Towers'}</span>
    </button>}
    {inspect && rendered && <span className={styles.orbit}>↔ Drag to look around</span>}
    {replay && hits > 0 && <span aria-live="polite" className={styles.hits}>
      +{hits * PIG_BONUS} · {hits === 1 ? '1 pig' : hits + ' pigs'} out
    </span>}
  </div>;
}
