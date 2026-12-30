'use client';
import { useRef, useState } from 'react';
import { callRoomApi } from '@/lib/room-api';
import { availablePoints, captain, lines, moves, type PairView } from '@/lib/pairs/types';
import styles from './pair.module.css';

type Send = (type: string, data?: Record<string, unknown>) => void;
interface Props {
  view: PairView;
  seat: number;
  busy: boolean;
  send: Send;
}

const flags = ['◆', '●', '▲', '■'];
function Totals({ view, seat }: { view: PairView; seat?: number }) {
  return (
    <ol className={styles.totals} aria-label="Scores">
      {view.players.map(({ id, name }, i) => (
        <li
          key={id}
          data-left={view.left?.includes(id)}
          data-seat={i}
          aria-current={
            view.board && !view.ended && captain(view.round, view.players.length) === i ? 'step' : undefined
          }
        >
          <i aria-hidden="true">
            {view.board
              ? flags[i]
              : view.word
                ? (view.word.result ? view.word.ready[i] : view.word.locked[i])
                  ? '✓'
                  : i + 1
                : flags[i]}
          </i>
          <span>
            {name}
            {view.left?.includes(id) ? ' · Left' : seat === i && name !== 'You' ? ' · You' : ''}
          </span>
          <strong>{view.scores[i]}</strong>
        </li>
      ))}
    </ol>
  );
}

function Heart({ view, seat, send, busy }: Props) {
  const [text, setText] = useState('');
  const card = view.heart!;
  const active = view.round % 2;
  const mine = active === seat;
  const partner = view.players[1 - seat].name;
  const judge = view.players[1 - active].name;
  return (
    <>
      <div className={styles.stationery}>
        <svg
          aria-hidden="true"
          width="64"
          height="42"
          viewBox="0 0 76 44"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M34 37C26 32 6 22 10 10Q16 -2 28 9Q39 -5 47 9C52 19 40 28 34 37Z" />
          <path d="M42 40C33 32 22 21 29 12Q38 1 48 14Q61 3 67 16C70 27 53 35 42 40Z" />
        </svg>
        <b>{card.topic}</b>
        <h2>{card.text}</h2>
        <p>
          From {mine ? judge : 'you'} · For {mine ? 'you' : partner}
        </p>
      </div>
      {card.answer === null ? (
        mine ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) send('answer', { text });
            }}
          >
            <label htmlFor="answer" className="text-sm font-semibold">
              Your answer for {partner}
            </label>
            <textarea
              id="answer"
              maxLength={220}
              rows={3}
              value={text}
              className="input mt-2 resize-none"
              disabled={busy}
              onChange={(e) => setText(e.target.value)}
              placeholder="Put it in your own words…"
            />
            <button className="btn mt-2" disabled={busy || !text.trim()}>
              Send answer
            </button>
          </form>
        ) : (
          <p role="status">{partner} is thinking. You’ll judge the answer.</p>
        )
      ) : (
        <>
          <blockquote className={styles.quote}>
            <b>{mine ? 'Your answer' : partner + ' wrote'}</b>
            {card.answer}
          </blockquote>
          {mine ? (
            <p role="status">Waiting for {partner} to decide…</p>
          ) : (
            <div className={styles.actions}>
              <button className="btn-secondary" disabled={busy} onClick={() => send('decline')}>
                Decline
              </button>
              <button className="btn" disabled={busy} onClick={() => send('approve')}>
                Approve +1
              </button>
            </div>
          )}
        </>
      )}
      {card.answer === null && (
        <button type="button" disabled={busy} className={styles.pass} onClick={() => send('pass')}>
          Pass card · 0 pts
        </button>
      )}
      {card.verdict && (
        <p className={styles.last} role="status">
          Last card · {card.verdict}
        </p>
      )}
    </>
  );
}

function MapBoard({ view, seat, busy, send }: Props) {
  const [ferry, setFerry] = useState(false);
  const board = view.board!;
  const seats = view.players.length;
  const n = Math.sqrt(board.values.length);
  const current = captain(view.round, seats);
  const mine = current === seat && !view.ended;
  const { normal, jump, rescue } = moves(board, seat);
  const owned = lines(board, seat);
  let next = view.round + 1;
  while (next < view.total && view.left?.includes(view.players[captain(next, seats)].id)) next++;
  const turn = next < view.total && captain(next, seats) === current;
  return (
    <>
      {!view.ended && (
        <p role="status">
          <b>{mine ? 'Your move' : view.players[current].name + ' to move'}</b>
          {turn ? ' · 2 moves in a row' : next === view.total ? ' · Last move' : ''}
        </p>
      )}
      <div
        className={styles.ocean}
        aria-label="Islands"
        style={{ gridTemplateColumns: `repeat(${n},minmax(0,1fr))` }}
        data-fleets={seats}
      >
        {board.values.map((value, i) => {
          const owner = board.owners[i];
          if (owner === -2) return <span key={i} aria-hidden="true" />;
          const shift = (n - 1 - Math.floor(i / n)) / 2;
          const can = mine && (ferry ? jump : normal).includes(i);
          const title = String.fromCharCode(65 + (i % n)) + (Math.floor(i / n) + 1);
          return (
            <button
              key={i}
              style={
                seats === 3 ? { transform: `translateX(calc(${shift * 100}% + ${shift} * var(--gap)))` } : undefined
              }
              data-cell={i}
              data-left={owner >= 0 && view.left?.includes(view.players[owner].id)}
              data-owner={owner}
              data-value={value}
              data-last={board.last === i}
              aria-label={
                title + ' · ' + (owner === -1 ? 'Open' : view.players[owner].name) + ' · ' + value + ' points'
              }
              disabled={!can || busy}
              onClick={() => send('claim', { cell: i })}
            >
              <span>{value || '⚓'}</span>
              {owner !== -1 && <i aria-hidden="true">{flags[owner]}</i>}
            </button>
          );
        })}
      </div>
      {!view.ended && (
        <>
          <div className={styles.actions}>
            <button
              className="btn-secondary"
              disabled={!mine || busy || !jump.length}
              aria-pressed={ferry}
              onClick={() => setFerry(!ferry)}
            >
              {ferry ? 'Cancel jump' : !board.ferries[seat] ? 'Ferry used' : 'Use ferry'}
            </button>
            <span className="text-sm font-bold">
              {owned.length} lines · +{owned.length * 3} pts
            </span>
          </div>
          <p className={styles.last}>
            {mine && rescue
              ? 'Surrounded! Sail to any open island.'
              : ferry
                ? 'Tap a highlighted island to jump two spaces.'
                : seats === 3
                  ? 'Own three in a row or along either diagonal for +3. The anchor counts.'
                  : 'Own three in a row or column for +3. Your anchor counts. The ferry jumps two spaces once.'}
          </p>
        </>
      )}
    </>
  );
}

function Reveal({ view }: { view: PairView }) {
  const result = view.word!.result!;
  return (
    <section className={styles.reveal}>
      <b>{view.word!.category}</b>
      <h2>{result.answer}</h2>
      <p>{result.clue}</p>
      <div>
        {view.players.map((player, i) =>
          view.left?.includes(player.id) ? null : (
            <span key={player.id}>
              {player.name} <strong>+{result.points[i]}</strong>
            </span>
          ),
        )}
      </div>
    </section>
  );
}

function Vault({ view, seat, busy, send }: Props) {
  const word = view.word!;
  const { mine, letters } = word;
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [offset, setOffset] = useState(0);
  const waiting = view.players.filter(
    (p, i) => !view.left?.includes(p.id) && !(word.result ? word.ready[i] : word.locked[i]),
  );
  const partner = waiting.length === 1 ? waiting[0].name : waiting.length + ' players';
  if (word.result)
    return (
      <>
        <Reveal view={view} />
        <button className="btn" disabled={busy || word.ready[seat]} onClick={() => send('next')}>
          {word.ready[seat] ? 'Waiting for ' + partner : 'Next word'}
        </button>
      </>
    );
  if (mine.points !== null)
    return (
      <section className={styles.reveal}>
        <b>{mine.points ? 'Vault opened' : 'Vault sealed'}</b>
        <h2>+{mine.points}</h2>
        <p role="status">Waiting for {partner}. The word stays hidden until everyone finishes.</p>
      </section>
    );
  const order = [...(letters.slice(offset) + letters.slice(0, offset))];
  const used = new Set<number>();
  for (const c of text) {
    const i = order.findIndex((v, j) => c === v && !used.has(j));
    if (i >= 0) used.add(i);
  }
  function submit() {
    if (text.length !== letters.length || used.size !== letters.length) return;
    send('solve', { text });
  }
  return (
    <>
      <section className={styles.lock}>
        <b>{word.category}</b>
        <div className={styles.letters} data-length={letters.length}>
          {order.map((letter, i) => (
            <button
              key={i}
              disabled={busy || used.has(i) || text.length >= letters.length}
              onClick={() => setText(text + letter)}
            >
              {letter}
            </button>
          ))}
        </div>
        <p aria-live="polite">
          {word.clue} {word.first && 'Starts with ' + word.first.toUpperCase()}
        </p>
        <p className={styles.last}>
          {3 - mine.attempts.length} tries left · Worth {availablePoints(mine)} pts
        </p>
      </section>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="mb-3 flex gap-2">
          <button
            type="button"
            className={styles.square}
            aria-label="Rotate letters"
            onClick={() => setOffset((offset + 1) % letters.length)}
          >
            ↻
          </button>
          <input
            aria-label="Your word"
            className="input min-w-0 text-center font-bold uppercase tracking-widest"
            value={text}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Your word"
            maxLength={letters.length}
            disabled={busy}
            onChange={(e) => setText(e.target.value.toLowerCase().replace(/[^a-z]/g, ''))}
          />
          <button
            type="button"
            className={styles.square}
            aria-label="Undo letter"
            onClick={() => setText(text.slice(0, -1))}
          >
            ⌫
          </button>
        </div>
        <button className="btn" disabled={busy || used.size !== letters.length}>
          Unlock
        </button>
      </form>
      {mine.attempts.length > 0 && (
        <p role="status" className={styles.last}>
          Missed · {mine.attempts.join(' · ')}
        </p>
      )}
      <div className={styles.actions}>
        <button className="btn-secondary" disabled={busy || mine.clue} onClick={() => send('clue')}>
          {mine.clue ? 'Clue used' : 'Clue −1'}
        </button>
        <button className="btn-secondary" disabled={busy || mine.letter} onClick={() => send('letter')}>
          {mine.letter ? 'Letter used' : 'First letter −2'}
        </button>
      </div>
      {confirm ? (
        <div className={styles.actions}>
          <button className="btn-secondary" onClick={() => setConfirm(false)}>
            Keep trying
          </button>
          <button className="btn-secondary" disabled={busy} onClick={() => send('pass')}>
            Pass for 0
          </button>
        </div>
      ) : (
        <button className={styles.pass} disabled={busy} onClick={() => setConfirm(true)}>
          Pass word
        </button>
      )}
    </>
  );
}

export default function PairPlay({
  code,
  view,
  userId,
  refresh,
}: {
  code: string;
  view: PairView;
  userId: string;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const seat = view.players.findIndex((player) => player.id === userId);
  const entry = view.word?.mine;
  const sequence = entry ? entry.attempts.length + Number(entry.clue) + Number(entry.letter) : undefined;
  const send: Send = async (type, data = {}) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await callRoomApi(code, 'live', {
        action: 'move',
        move: { type, ...data, round: view.round, version: view.version, sequence },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please retry.');
    } finally {
      try {
        await refresh();
      } finally {
        pending.current = false;
        setBusy(false);
      }
    }
  };
  if (seat < 0) return null;
  return <PairBoard view={view} seat={seat} busy={busy} send={send} error={error} />;
}

export function PairBoard({ error, ...props }: Props & { error?: string }) {
  const { view, seat } = props;
  const entry = view.word?.mine;
  const game = { heart: 'Between Us', grid: 'Tidebound', word: 'Word Vault' }[view.variant];
  return (
    <section className={styles.game} data-pair={view.variant} data-round={view.round} aria-label={game}>
      <header>
        <h2>{game}{view.players[0].id === 'solo' ? ' · Solo' : ''}</h2>
        <b>
          {{ heart: 'Card', grid: 'Move', word: 'Word' }[view.variant]} {view.round + 1} / {view.total}
        </b>
      </header>
      {view.word && view.players.length > 4 ? (
        <details className={styles.roster}>
          <summary>
            Score {view.scores[seat]} ·{' '}
            {
              view.players.filter(
                (p, i) =>
                  !view.left?.includes(p.id) && (view.word!.result ? view.word!.ready[i] : view.word!.locked[i]),
              ).length
            }{' '}
            of {view.players.length - (view.left?.length ?? 0)} {view.word.result ? 'ready' : 'finished'}
          </summary>
          <Totals view={view} seat={seat} />
        </details>
      ) : (
        <Totals view={view} seat={seat} />
      )}
      {view.variant === 'heart' ? (
        <Heart key={view.round} {...props} />
      ) : view.variant === 'grid' ? (
        <MapBoard key={view.round} {...props} />
      ) : (
        <Vault key={view.round + '-' + entry?.attempts.length} {...props} />
      )}
      {error && (
        <p role="alert" className="text-rose-200">
          {error}
        </p>
      )}
    </section>
  );
}

export function PairResults({ view }: { view: PairView }) {
  return (
    <div className={styles.game} data-pair={view.variant}>
      {view.forfeited ? (
        <p>{view.players.find((p) => p.id === view.forfeited)?.name} conceded.</p>
      ) : view.variant === 'grid' ? (
        <MapBoard view={view} seat={0} busy send={() => {}} />
      ) : view.word?.result ? (
        <Reveal view={view} />
      ) : (
        <p>{view.heart?.verdict}</p>
      )}
      <Totals view={view} />
    </div>
  );
}
