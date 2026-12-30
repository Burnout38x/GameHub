'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState, type PointerEvent } from 'react';
import { callRoomApi } from '@/lib/room-api';
import { ANGLE, FPS, LOW, PUCK, WIDTH, shoot, tableAt, type Frame } from '@/lib/bank/physics';
import { leftGame, schedule, totals, type Aim, type BankShot, type BankView, type Slot } from '@/lib/bank/types';
import { Puck, TableArt, viewBox } from './TableArt';
import styles from './bank.module.css';

const colours = ['#61f7d6', '#ff9d74', '#b4baff', '#ffdc76', '#75d8ff', '#ffade2', '#c8fa81', '#f9b99c', '#dcb2ff', '#81f5fa'];
const initial: Aim = { angle: 0, power: 46 };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(n)));
function line(frames: Frame[]) {
  return frames.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
}
function summary(shot: BankShot) {
  if (!shot.ring) return 'Outside the rings · 0 points';
  const base = shot.ring === 5 ? 'Bullseye' : shot.ring === 3 ? 'Middle ring' : 'Outer ring';
  return base + ' · ' + shot.ring + (shot.banks ? ' + ' + shot.banks * 2 + ' bank bonus' : '');
}

interface Props {
  code: string;
  view: BankView;
  userId: string;
  refresh: () => void;
  onComplete: () => void;
}

export default function Bank({ code, view: snapshot, userId, refresh, onComplete }: Props) {
  const [server, setServer] = useState(snapshot);
  // A delayed poll may contain the state from before our POST. Never show
  // the previous player's controls again or replay their shot twice.
  if (snapshot.version > server.version) setServer(snapshot);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{turn: number; message: string} | null>(null);
  const locked = useRef(false);
  async function submit(turn: number, aim: Aim) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    let timer: number | undefined;
    try {
      // A stalled phone connection must not leave Shoot locked forever.
      // A late save or a retry is still fenced by the original turn number.
      const response = await Promise.race([
        callRoomApi(code, 'live', { action: 'move', move: { type: 'shoot', turn, ...aim } }),
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(
            () => reject(new Error('Waiting for a connection. Check the table before retrying.')),
            9000,
          );
        }),
      ]);
      if (response?.view?.variant === 'bank') {
        setServer((previous) => response.view.version > previous.version ? response.view : previous);
      }
    } catch (cause) {
      setError({turn, message: cause instanceof Error ? cause.message : 'Could not save that shot. Please try again.'});
    } finally {
      window.clearTimeout(timer);
      locked.current = false;
      setBusy(false);
      refresh();
    }
  }

  return <BankTable view={server} userId={userId} busy={busy} submit={submit} settled={snapshot.ended}
    error={error?.turn === server.shots.length ? error.message : ''} onComplete={onComplete} />;
}

interface BoardProps {
  view: BankView;
  userId: string;
  busy?: boolean;
  settled?: boolean;
  best?: number;
  error?: string;
  submit: (turn: number, aim: Aim) => void;
  onComplete: () => void;
}

export function BankTable({view, userId, submit, onComplete, settled = view.ended, best, busy = false, error = ''}: BoardProps) {
  const count = view.shots.length;
  const [seen, setSeen] = useState(() => Math.max(0, count - 1));
  const [manual, setManual] = useState<number | null>(null);
  const [drawing, setDrawing] = useState({turn: count, aim: initial});
  const slots = schedule(view);
  const pending = seen < count && !view.forfeited;
  const replay = pending ? seen : manual;
  const turn = replay ?? Math.min(count, slots.length - 1);
  const { seat, table } = slots[turn];
  const mine = view.players[seat].id === userId;
  const active = mine && replay === null && !view.ended;
  const aim = drawing.turn === turn ? drawing.aim : initial;
  const scores = totals(view, slots, pending ? seen : count);
  const finished = settled && !pending;
  const complete = useEffectEvent(onComplete);
  useEffect(() => {
    if (finished) complete();
  }, [finished]);

  function done() {
    setManual(null);
    if (pending) setSeen(seen + 1);
  }

  const many = view.players.length > 2;
  const solo = view.players.length === 1;
  const next = slots[turn + 1]?.seat;
  const own = view.players.findIndex((player) => player.id === userId);
  const order = view.players.map((player, i) => ({...player, seat: i, left: leftGame(view, player.id)}));
  const present = order.filter((player) => !player.left);
  const leader = present.filter(p => p.seat !== own).sort((a,b) => scores[b.seat] - scores[a.seat])[0];
  const featured = many ? [own, mine ? leader?.seat : seat] : [0, 1];

  return (
    <section
      className={styles.game}
      data-bank-phase={replay !== null ? 'replay' : view.ended ? 'done' : mine ? 'aim' : 'waiting'}
      aria-label="Bank Shot Bay"
    >
      <header className={styles.header}>
        {featured.map((i,side) => i === undefined || !view.players[i] ? null : (
          <div key={view.players[i].id} data-on={i === seat} data-side={side}
            style={i === seat ? {background: colours[i], color:'#102537'} : {color:colours[i]}}>
            <span>{i === own ? 'You' : view.players[i].name}</span>
            <strong>{scores[i]}</strong>
          </div>
        ))}
        {solo && <div data-side="1"><span>Best</span><strong>{best ?? 0}</strong></div>}
        <p>
          Table{' '}
          <b>
            {table + 1} / {view.rounds / 2}
          </b>
        </p>
      </header>
      {many && <details className={styles.roster}>
        <summary>
          <strong>{present.length} players</strong>
          <span>{next === undefined ? 'Final shot' : 'Next · ' + (next === own ? 'You' : view.players[next].name)}</span>
        </summary>
        <ol aria-label="Turn order">
          {order.map(p=><li key={p.id} data-playing={p.seat===seat} data-left={p.left}>
            <i style={{background:colours[p.seat]}} aria-hidden="true" />
            <span>{p.seat===own?'You':p.name}</span>
            <strong>{p.left?'Left':scores[p.seat]}</strong>
          </li>)}
        </ol>
      </details>}
      <Round
        key={turn + '-' + (replay === null ? 'grid' : pending ? 'flight' : 'watch')}
        turn={turn}
        slots={slots}
        userId={userId}
        view={view}
        mine={mine}
        active={active}
        playing={replay !== null}
        busy={busy}
        aim={aim}
        update={(aim) => setDrawing({turn, aim})}
        shootNow={() => submit(turn, aim)}
        done={done}
        watch={() => setManual(count - 1)}
        error={error}
      />
    </section>
  );
}

function Round({
  view,
  userId,
  turn,
  slots,
  mine,
  active,
  playing,
  busy,
  aim,
  update,
  shootNow,
  done,
  watch,
  error,
}: {
  view: BankView;
  userId?: string;
  turn: number;
  slots: Slot[];
  mine: boolean;
  active: boolean;
  playing: boolean;
  busy: boolean;
  aim: Aim;
  update: (n: Aim) => void;
  shootNow: () => void;
  done: () => void;
  watch: () => void;
  error: string;
}) {
  const { seat, table: board } = slots[turn];
  const { seed, rounds } = view;
  const table = useMemo(() => tableAt({ seed, rounds }, {seat, table:board}), [seed, rounds, seat, board]);
  const shot = playing ? view.shots[turn] : null;
  const { angle, power } = shot ?? aim;
  const { frames } = useMemo(() => shoot(table, { angle, power }), [angle, power, table]);
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const touch = useRef<{ id: number; x: number; y: number } | null>(null);
  const finishReplay = useEffectEvent(done);
  const limit = frames.length - 1;
  useEffect(() => {
    if (!playing) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const duration = reduced ? 0 : (limit * 1000) / FPS;
    let raf = 0;
    function animate(now: number) {
      const elapsed = Math.max(0, now - start);
      setIndex(elapsed >= duration ? limit : Math.floor((elapsed * FPS) / 1000));
      if (elapsed >= duration + 1000) finishReplay();
      else raf = requestAnimationFrame(animate);
    }
    raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  }, [playing, limit]);
  function steer(e: PointerEvent<SVGSVGElement>) {
    const p = touch.current;
    if (!active || busy || !p || p.id !== e.pointerId) return;
    const dx = p.x - e.clientX,
      down = e.clientY - p.y;
    if (Math.hypot(dx, down) < 4) return;
    const scale = WIDTH / e.currentTarget.getBoundingClientRect().width;
    update({
      angle: clamp((Math.atan2(dx, Math.max(0, down)) * 180) / Math.PI, -ANGLE, ANGLE),
      power: clamp(Math.hypot(dx, down) * scale * 0.84, LOW, 100),
    });
  }
  function release(e: PointerEvent<SVGSVGElement>) {
    if (touch.current?.id !== e.pointerId) return;
    touch.current = null;
    setHeld(false);
  }
  const frame = frames[index];
  const colour = colours[seat];
  const next = view.players[seat].name;
  const previous = view.shots.at(-1);
  const previousSeat = slots[view.shots.length - 1]?.seat;
  const lastPlayer = view.players[previousSeat];
  const landed = playing && index === limit;
  // On the opener the player can see the landing. Later tables truncate
  // the last part of the glide so a long bank needs careful judgement.
  const stop = board === 0 ? frames.length : Math.ceil(frames.length * 0.74);
  const guide = frames.slice(0, stop);
  const last = guide.at(-1)!;
  const wake = frames.slice(Math.max(0, index - 13), index + 1);
  const impact = wake.findLastIndex((p) => p.impact);
  return (
    <div className={styles.body}>
      <svg
        className={styles.board}
        data-bank-board=""
        data-active={active && !busy}
        viewBox={viewBox}
        role="img"
        aria-label={table.name + '. ' + table.buoys.length + ' red bumpers. Stop the puck inside the rings.'}
        onPointerDown={(e) => {
          if (!active || busy || touch.current || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          setHeld(true);
        }}
        onPointerMove={steer}
        onPointerUp={(e) => {
          steer(e);
          release(e);
        }}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <TableArt table={table} />
        {active && (
          <>
            <polyline
              fill="none"
              points={line(guide)}
              stroke={colour}
              strokeWidth="3.8"
              strokeLinecap="round"
              strokeDasharray="1 10"
            />
            {board === 0 && (
              <circle
                cx={last.x}
                cy={last.y}
                r={PUCK}
                stroke="#fff"
                strokeWidth="2"
                strokeDasharray="4 3"
                fill="#132e5130"
              />
            )}
            {guide
              .filter((p) => p.impact)
              .map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r="5" fill="#fff2af" />
              ))}
            <g transform={'translate(' + table.start.x + ' ' + table.start.y + ') rotate(' + angle + ')'}>
              <circle
                r={held ? 26 : 22}
                stroke={colour}
                fill="none"
                strokeWidth="2"
                strokeOpacity=".64"
                strokeDasharray="4 4"
              />
              <path d="M-8 -29L0 -42L8 -29L0 -32Z" fill={colour} />
              <path d="M0 19V51" stroke={colour} strokeWidth="3" strokeLinecap="round" opacity=".32" />
              <path d={'M0 19V' + (19 + 0.32 * power)} stroke={colour} strokeWidth="5" strokeLinecap="round" />
            </g>
          </>
        )}
        {playing && (
          <>
            <polyline
              fill="none"
              points={line(frames.slice(0, index + 1))}
              stroke={colour}
              strokeOpacity=".5"
              strokeWidth="2.6"
              strokeDasharray="4 5"
            />
            {!landed && (
              <polyline
                points={line(wake)}
                fill="none"
                stroke={colour}
                strokeOpacity=".27"
                strokeWidth="13"
                strokeLinecap="round"
              />
            )}
            {!landed && impact >= 0 && (
              <circle
                cx={wake[impact].x}
                cy={wake[impact].y}
                r={12 + 2 * (wake.length - impact)}
                fill="none"
                stroke="#fff5bc"
                strokeWidth="3"
                opacity={1 - (wake.length - impact) / 14}
              />
            )}
          </>
        )}
        <Puck frame={frame} colour={colour} />
      </svg>
      <div className={styles.panel}>
        <div className={styles.title}>
          <p>
            {table.name} · Shot {turn + 1}/{slots.length}
          </p>
          <h2 aria-live="polite">
            {playing
              ? landed
                ? '+' + shot!.points + ' points'
                : mine
                  ? 'Your shot'
                  : next + ' shoots'
              : view.ended
                ? 'Match complete'
                : mine
                  ? 'Your turn'
                  : next + ' is aiming'}
          </h2>
        </div>
        {playing && shot ? (
          <>
            <p role="status">{landed ? summary(shot) : frame.banks + ' / 3 rails banked'}</p>
            <button type="button" className={styles.secondary} onClick={done}>
              Skip replay
            </button>
          </>
        ) : (
          <>
            {active && (
              <>
                <p className={styles.hint}>Pull down on the table to aim, or use the sliders.</p>
                <label>
                  Angle{' '}
                  <b>
                    {angle > 0 ? '+' : ''}
                    {angle}°
                  </b>
                  <input
                    aria-label="Angle"
                    type="range"
                    min={-ANGLE}
                    max={ANGLE}
                    value={angle}
                    disabled={busy}
                    onChange={(e) => update({ ...aim, angle: e.currentTarget.valueAsNumber })}
                  />
                </label>
                <label>
                  Power <b>{power}%</b>
                  <input
                    aria-label="Power"
                    type="range"
                    min={LOW}
                    max="100"
                    value={power}
                    disabled={busy}
                    onChange={(e) => update({ ...aim, power: e.currentTarget.valueAsNumber })}
                  />
                </label>
                <button type="button" className={styles.shoot} onClick={shootNow} disabled={busy || held}>
                  {busy ? 'Sending…' : 'Shoot'}{' '}
                  <svg viewBox="0 0 18 18" width="17" height="17" aria-hidden="true">
                    <path
                      d="M3 15L15 3M4 3H15V14"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="2.4"
                    />
                  </svg>
                </button>
                {error && <p role="alert">{error}</p>}
              </>
            )}
            {!active && !view.ended && (
              <p className={styles.hint}>Watch their shot here. Everyone gets one try on each table.</p>
            )}
            {previous && !view.ended && (
              <div className={styles.last}>
                <p>
                  {lastPlayer.id === userId ? 'You' : lastPlayer.name}
                  {' · '}
                  <strong>+{previous.points}</strong>
                  <small>{summary(previous)}</small>
                </p>
                <button type="button" className={styles.watch} onClick={watch} disabled={busy}>
                  Replay
                </button>
              </div>
            )}
          </>
        )}
        <div className={styles.rule}>
          <p>
            <b>1 · 3 · 5</b> Stop the puck’s centre inside a ring. Gold scores five.
          </p>
          <p>
            <b>+2</b> Each different rail hit adds two, up to six extra. Miss the rings and score zero.
          </p>
        </div>
      </div>
    </div>
  );
}

export function BankResults({ view }: { view: BankView }) {
  const [choice, choose] = useState(Math.max(0, view.shots.length - 1));
  const [watching, watch] = useState(false);
  const slots = schedule(view);
  const scores = totals(view,slots);
  const many = view.players.length > 2;
  const solo = view.players.length === 1;
  const order = view.players.map((player,seat) => ({...player,seat,left:leftGame(view,player.id)}));
  order.sort((a,b) => Number(a.left)-Number(b.left) || scores[b.seat]-scores[a.seat]);
  const noop = () => {};
  if (watching) return <div className={styles.game} data-bank-phase="replay">
    <Round turn={choice} view={view} slots={slots} mine={solo} active={false} busy={false} playing
      aim={initial} update={noop} shootNow={noop} watch={noop} error="" done={()=>watch(false)} />
  </div>;
  return <>
    <table className={styles.results} aria-label="Bank Shot scores">
      {view.forfeited && <caption>{view.players.find((p) => p.id === view.forfeited)?.name} left the match.</caption>}
      {many ? <>
        <thead><tr><th>Player</th><th>By table</th><th>Total</th></tr></thead>
        <tbody>{order.map(p=><tr key={p.id}>
          <th scope="row">{p.name}</th>
          <td className={styles.breakdown}>{view.shots.filter((_,i)=>slots[i].seat===p.seat).map(s=>s.points).join(' · ') || '—'}</td>
          <td>{p.left?'Left':scores[p.seat]}</td>
        </tr>)}</tbody>
      </> : <>
      <thead>
        <tr>
          <th>Table</th>
          {view.players.map((p) => (
            <th key={p.id}>{p.name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: Math.ceil(view.shots.length / view.players.length) }, (_, i) => (
          <tr key={i}>
            <th>{tableAt(view, {table:i, seat:0}).name}</th>
            {view.players.map((p,j) => (
              <td key={p.id}>{view.shots[i * view.players.length + j]?.points ?? '—'}</td>
            ))}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th>Total</th>
          {scores.map((points,i)=><td key={i}>{points}</td>)}
        </tr>
      </tfoot>
      </>}
    </table>
    {!!view.shots.length && <div className={styles.archive}>
      <select className="input" aria-label="Choose a shot" value={choice} onChange={e=>choose(Number(e.currentTarget.value))}>
        {view.shots.map((s,i)=><option key={i} value={i}>
          {slots[i].table+1} · {solo ? tableAt(view, slots[i]).name : view.players[slots[i].seat].name} · +{s.points}
        </option>)}
      </select>
      <button type="button" className="btn-secondary" onClick={()=>watch(true)}>Replay shot</button>
    </div>}
  </>;
}
