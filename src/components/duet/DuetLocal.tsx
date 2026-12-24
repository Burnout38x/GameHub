'use client';
import { useState } from 'react';
import Link from 'next/link';
import LocalSetup from '@/components/local/LocalSetup';
import { validateNames } from '@/lib/local-games/logic';
import { duetEngine, type DuetState } from '@/lib/duet/engine';
import { lengths, modeNames, type DuetMode, type DuetView, type Pair, type Seat } from '@/lib/duet/types';
import ModeSelect from './ModeSelect';
import { DuetResults, DuetRound } from './DuetCards';
import styles from './Duet.module.css';

const historyKey = 'gamehub:which-of-us:deck:v1';
export default function DuetLocal() {
  const [names, setNames] = useState<Pair<string>>(['Player 1','Player 2']);
  const [rounds, setRounds] = useState(10);
  const [mode, setMode] = useState<DuetMode>('sync');
  const [match, setMatch] = useState<DuetState | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [seen, setSeen] = useState<string[]>([]);
  function start() {
    const validation = validateNames(names);
    if (validation) { setError(validation); return; }
    const players = names.map((name,i) => ({ name: name.trim(), id: `seat-${i}` }));
    let history = seen;
    try { const saved = localStorage.getItem(historyKey); if (saved) history = JSON.parse(saved); } catch { /* Use this visit’s deck. */ }
    const state = duetEngine.create({ players, rounds, setup: duetEngine.parseSetup({ mode, seen: history }), seed: crypto.getRandomValues(new Uint32Array(1))[0], mode: 'classic', difficulty: 'mixed', seconds: null, now: Date.now() });
    if ('error' in state) { setError(state.error); return; }
    setSeen(state.seen);
    try { localStorage.setItem(historyKey, JSON.stringify(state.seen)); } catch { /* This visit still avoids repeats. */ }
    setMatch(state); setOpen(false); setError('');
  }
  if (!match) return (
    <LocalSetup slug="which-of-us" error={error} onStart={start} action="Deal the cards"
      rules="Take turns choosing in private, then turn the card over together. You can pass any card without affecting your score."
      summary={<>2 players · {rounds} cards · {modeNames[mode]}</>}>
      <div className="mb-5 grid grid-cols-2 gap-3">
        {([0,1] as const).map(i => <label key={i} className="field-label">Player {i+1}
          <input className="input mt-1.5" value={names[i]} maxLength={28}
            onChange={e => setNames(i === 0 ? [e.target.value,names[1]] : [names[0],e.target.value])} /></label>)}
      </div>
      <ModeSelect value={mode} change={setMode} />
      <label htmlFor="duet-count" className="field-label">Cards per game</label>
      <select id="duet-count" className="input" value={rounds} onChange={e => setRounds(Number(e.target.value))}>
        {lengths.map(n => <option key={n}>{n}</option>)}
      </select>
    </LocalSetup>
  );
  const endGame = <div className="mx-auto mt-4 max-w-xl">
    <button className="btn-danger" onClick={() => {
      if (confirm('End this game and return to settings?')) setMatch(null);
    }}>End game</button>
  </div>;

  const first: Seat = match.index % 2 === 0 ? 0 : 1;
  const seat: Seat = match.picks[first] ? (first === 0 ? 1 : 0) : first;
  const view = duetEngine.view(match, match.players[seat].id, 0) as DuetView;
  if (match.ended) return <><DuetResults view={view} /><div className="mx-auto mt-4 grid max-w-xl gap-3">
    <button className="btn" onClick={start}>Deal another game</button>
    <button className="btn-secondary" onClick={() => setMatch(null)}>Change game settings</button>
    <Link className="btn-secondary" href="/games">Game library</Link></div></>;
  if (view.phase === 'pick' && !open) return <><section className={styles.paper}>
    <header className={styles.strip}><span>Private turn</span><span>Card {view.index+1} / {view.total}</span></header>
    <div className={styles.inner}><h1>Pass to {match.players[seat].name}</h1><p>Only the person named here should look at the next screen.</p>
      <button className={styles.primary} onClick={() => setOpen(true)}>I’m ready</button></div></section>{endGame}</>;
  return <><DuetRound key={match.index + '-' + seat} view={view} seat={seat} shared busy={false} submit={move => {
    const action = { ...move, round: match.index };
    let result = duetEngine.act(match, match.players[seat].id, action, 0);
    if (move.type === 'next' && 'state' in result) result = duetEngine.act(result.state, match.players[1-seat].id, action, 0);
    if ('state' in result) { setMatch(result.state); setOpen(false); }
  }} />{endGame}</>;
}
