'use client';
import { useState, type FormEvent } from 'react';
import Image from 'next/image';
import { callRoomApi } from '@/lib/room-api';
import { lineLimit, noteLimit, type AlbumPage, type Pair, type PostcardView } from '@/lib/postcards/types';
import styles from './Postcards.module.css';

function WritingForm({ label, button, max, optional, busy, send }: {
  label: string; button: string; max: number; optional?: boolean; busy: boolean; send: (text: string) => void;
}) {
  const [value, setValue] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!busy && (optional || value.trim())) send(value);
  }
  return <form onSubmit={submit} className={styles.form}>
    <label>{label}<textarea rows={2} maxLength={max} required={!optional} value={value} onChange={e => setValue(e.target.value)} /></label>
    <span className={styles.remaining}>{max - value.length} characters left</span>
    <button className={styles.primary} disabled={busy || (!optional && !value.trim())}>{button}</button>
  </form>;
}

function Entries({ names, lines, lead }: { names: string[]; lines: Pair<string>; lead: number }) {
  return <dl className={styles.entries}>{[lead, 1-lead].filter(i => lines[i]).map(i => <div key={i}>
    <dt>{names[i]}</dt><dd>{lines[i]}</dd></div>)}</dl>;
}

function Album({ pages, names }: { pages: AlbumPage[]; names: string[] }) {
  return <div className={styles.album}>{pages.map((page,i) => <details key={i}>
    <summary>{page.title}</summary>
    <Entries names={names} lines={page.lines} lead={page.lead} />
    <p className={styles.question}>{page.question}</p>
    <Entries names={names} lines={page.notes} lead={page.lead} />
  </details>)}</div>;
}

export function PostcardAlbum({ view }: { view: PostcardView }) {
  return <section className={styles.paper} aria-label="Postcards for Two album">
    <Image className={styles.cover} src="/covers/postcards-for-two.webp" width={720} height={400} alt="" sizes="(min-width: 680px) 600px, 95vw" />
    <div className={styles.body}><p className={styles.label}>Postcards for Two</p><h1>Your travel album</h1>
      <p>{view.completed} of {view.total} postcards stamped together.{view.passed > 0 && ` You passed ${view.passed}.`}</p>
      {view.completed ? <Album pages={view.album} names={view.players.map(p => p.name)} /> : <p>Start a new trip for a fresh pair of tickets.</p>}
    </div></section>;
}

export default function Postcards({ view, userId, code, refresh }: { view: PostcardView; userId: string; code: string; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const names = view.players.map(p => p.name);
  const seat = view.players[0].id === userId ? 0 : 1;
  const writer = view.phase === 'build' ? 1-view.lead : view.lead;
  const destination = view.destination;
  async function move(action: Record<string, string>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await callRoomApi(code, 'live', { action: 'move', move: { ...action, round: view.index, phase: view.phase } }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Please try again.'); }
    finally { await refresh(); setBusy(false); }
  }
  return <section className={styles.paper} aria-label="Postcards for Two">
    <header className={styles.top}><span>Postcards for Two</span><span>Stop {view.index+1} / {view.total}</span></header>
    <div className={styles.body}>
      <ol className={styles.route} aria-label="This postcard">
        {(['choose','start','build','talk'] as const).map((step, index) => (
          <li key={step} aria-current={step === view.phase ? 'step' : undefined}>
            <span aria-hidden="true">{index+1}</span>{['Ticket', 'Start', 'Add', 'Stamp'][index]}
          </li>
        ))}
      </ol>
      {view.phase === 'choose' ? <>
        <p className={styles.label}>{names[view.lead]} leads this stop</p>
        <h1>Where to next?</h1>
        <p>{seat === view.lead ? 'Pick a ticket by its clue to reveal your challenge.' : `Waiting for ${names[view.lead]} to open a ticket.`}</p>
        <div className={styles.tickets}>{view.tickets.map(ticket => <button key={ticket.id} disabled={busy || seat !== view.lead}
          onClick={() => void move({type:'open', ticket:ticket.id})}><small>{ticket.activity}</small><strong>{ticket.clue}</strong>
          <span aria-hidden="true">{seat === view.lead ? '↗' : '○'}</span></button>)}</div>
      </> : destination && <>
        <p className={styles.label}>{destination.activity}</p><h1>{destination.title}</h1>
        <Entries names={names} lines={view.lines} lead={view.lead} />
        {view.phase === 'talk' ? <>
          <p className={styles.question}>{destination.talk}</p>
          <p className={styles.privacy}>Both notes stay sealed until you’ve both stamped the card.</p>
          {view.stamped[seat] ? <p role="status">Your stamp is on. Waiting for {names[1-seat]}.</p> :
            <WritingForm key={view.index+'-note'} label="Your note for the album (optional)" button="Stamp postcard" optional max={noteLimit} busy={busy} send={note => void move({type:'stamp',note})} />}
        </> : <>
          <p className={styles.question}>{view.phase === 'start' ? destination.start : destination.build}</p>
          {seat === writer ? <WritingForm key={view.index+'-'+view.phase} label="Your line for the postcard" button={view.phase === 'start' ? 'Send to my partner' : 'Finish the scene'}
            max={lineLimit} busy={busy} send={text => void move({type:'write',text})} /> : <p role="status">{names[writer]} is writing.</p>}
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
      {view.phase !== 'talk' && <button className={styles.pass} disabled={busy} onClick={() => void move({type:'pass'})}>Pass this stop</button>}
      {view.album.length > 0 && <details className={styles.previous}><summary>Your album ({view.album.length})</summary><Album pages={view.album} names={names} /></details>}
    </div>
  </section>;
}
