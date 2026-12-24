'use client';
import { useState } from 'react';
import { modeNames, type DuetView, type Seat } from '@/lib/duet/types';
import styles from './Duet.module.css';

type Move = { type: 'pick'; choice: Seat; guess: Seat | null } | { type: 'skip' } | { type: 'next' };

function Choices({ title, names, value, choose }: { title: string; names: string[]; value: Seat | null; choose: (v: Seat) => void }) {
  return <fieldset className={styles.choices}><legend>{title}</legend><div>
    {([0,1] as const).map(i => <label key={i}><input type="radio" name={title} checked={value === i} onChange={() => choose(i)} />
      <i aria-hidden="true" className={styles.seal}>{names[0][0]?.toUpperCase() === names[1][0]?.toUpperCase() ? i + 1 : Array.from(names[i])[0]?.toUpperCase()}</i><span>{names[i]}</span></label>)}
  </div></fieldset>;
}

export function DuetRound({ view, seat, submit, busy, shared = false }: {
  view: DuetView; seat: Seat; submit: (move: Move) => void; busy: boolean; shared?: boolean;
}) {
  const [choice, setChoice] = useState<Seat | null>(null);
  const [guess, setGuess] = useState<Seat | null>(null);
  const names = view.players.map(p => p.name);
  const partner = names[1-seat];
  const picks = view.reveal?.picks;
  return <section className={styles.paper} aria-label="Which of Us? round">
    <header className={styles.strip}><span>{modeNames[view.mode]}</span><span>Card {view.index+1} / {view.total}</span></header>
    <div className={styles.inner}>
      <div className={styles.cardLine}>
        <p className={styles.theme}>{view.card.theme}</p>
        <div className={styles.progress} aria-hidden="true">
          {Array.from({ length: view.total }, (_, i) =>
            <i key={i} data-step={i < view.index ? 'past' : i === view.index ? 'current' : 'future'} />)}
        </div>
      </div>
      <h1>{view.card.question}</h1>
      {view.phase === 'reveal' ? <>
        <h2>{!picks ? 'Card passed' : picks[0].choice === picks[1].choice ? 'You chose the same person' : 'Two different picks'}</h2>
        {picks ? <><ul className={styles.rows}>{picks.map((pick,i) => <li key={i}><strong>{names[i]}</strong>
          <span>Picked {names[pick.choice]}{pick.guess !== null && <> · Guessed {names[pick.guess]}<b>{pick.guess === picks[1-i].choice ? 'Correct prediction · +1' : 'Missed prediction'}</b></>}</span></li>)}</ul>
          <p className={styles.follow}>{view.card.followUp}</p></> : <p>This card is left out of your scores.</p>}
        <p className={styles.record}>{view.mode === 'predict'
          ? view.players.map((p, i) => <span key={p.id}>{p.name} <b>{view.summary.hits[i]}</b></span>)
          : <span>In agreement <b>{view.summary.matched} of {view.summary.answered}</b></span>}
          {view.summary.skipped > 0 && <span>Passed <b>{view.summary.skipped}</b></span>}
        </p>
        {view.ready[seat] && !shared ? <p role="status">Waiting for {partner} to continue…</p> :
          <button className={styles.primary} disabled={busy} onClick={() => submit({ type: 'next' })}>{view.index+1 === view.total ? 'See results' : 'Next card'}</button>}
      </> : view.mine ? <p role="status">Your pick is locked. Waiting for {partner}…</p> : <>
        <Choices title={shared ? names[seat] + '’s pick' : 'Your pick'} names={names} value={choice} choose={setChoice} />
        {view.mode === 'predict' && <Choices title={'Who will ' + partner + ' pick?'} names={names} value={guess} choose={setGuess} />}
        <div className={styles.actions}><button className={styles.primary} disabled={busy || choice === null || (view.mode === 'predict' && guess === null)}
          onClick={() => { if (choice !== null) submit({ type: 'pick', choice, guess }); }}>Lock my {view.mode === 'predict' ? 'picks' : 'pick'}</button>
          <button className={styles.text} disabled={busy} onClick={() => submit({ type: 'skip' })}>Pass this card</button></div>
      </>}
    </div>
  </section>;
}

export function DuetResults({ view }: { view: DuetView }) {
  const { summary: s, players } = view;
  const percentage = s.answered ? Math.round(s.matched * 100 / s.answered) : null;
  const tied = s.hits[0] === s.hits[1];
  return <section className={styles.paper} aria-label="Which of Us? results">
    <header className={styles.strip}><span>Which of Us?</span><span>{modeNames[view.mode]}</span></header>
    <div className={styles.inner}><p className={styles.theme}>Your results</p>
      <h1>{!s.answered ? 'Every card was passed' : view.mode === 'sync' ? `${percentage}% in agreement` : tied ? 'A tie on predictions' : `${players[s.hits[0] > s.hits[1] ? 0 : 1].name} made the most correct predictions`}</h1>
      {s.answered > 0 ? <p>You picked the same person on <strong>{s.matched} of {s.answered}</strong> answered cards.{s.skipped > 0 && ` You passed ${s.skipped}.`}</p>
        : <p>Deal a fresh set whenever you’re ready.</p>}
      {view.mode === 'predict' && s.answered > 0 && <ul className={styles.rows}>{players.map((p,i) => <li key={p.id}><strong>{p.name}</strong><span>{s.hits[i]} / {s.answered} correct predictions</span></li>)}</ul>}
      {s.firstMatch && <p className={styles.memory}><strong>You saw eye to eye</strong>{s.firstMatch}</p>}
      {s.firstSplit && <p className={styles.memory}><strong>You saw it differently</strong>{s.firstSplit}</p>}
    </div></section>;
}
