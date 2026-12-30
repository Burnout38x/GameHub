'use client';

import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import RoomHeading from '@/components/room/RoomHeading';
import { GuessBoard, type GuessState } from '@/components/room/GuessPlay';
import { PairBoard, PairResults } from '@/components/pairs/PairPlay';
import { captain, fresh, islands, territory, attemptWord, type PairView } from '@/lib/pairs/types';
import { computerMove, takeIsland } from '@/lib/pairs/computer';
import { animalHints, matchesAnimal } from '@/lib/animals';
import { guessRange, numberPoints } from '@/lib/round-rules';
import { practiceDeck } from './deal';
import styles from './practice.module.css';

type Deck = Awaited<ReturnType<typeof practiceDeck>>;
type Run = {
  length: number;
  hard: boolean;
  deck: Deck;
  numbers: number[];
  seed: number;
};
type Finish = (score: number, opponent?: number) => void;
const you = { id: 'solo', name: 'You' };
const base = { kind: 'duet', version: 1, forfeited: null } as const;

function Fleet({ run, finish }: { run: Run; finish: Finish }) {
  const total = run.length * 2;
  const [board, setBoard] = useState(() => islands(Math.random, 2));
  const round = board.owners.filter((i) => i >= 0).length - 2;
  const ended = round === total;
  const cpu = captain(round) === 1;
  const scores = [territory(board, 0), territory(board, 1)];
  function play(cell: number) {
    const next = takeIsland(board, round, cell);
    if (next === board) return;
    setBoard(next);
    if (round + 1 === total) finish(territory(next, 0), territory(next, 1));
  }
  useEffect(() => {
    if (!cpu || ended) return;
    const timer = window.setTimeout(() => {
      const cell = computerMove(board, round, total, run.hard);
      const next = takeIsland(board, round, cell);
      setBoard(next);
      if (round + 1 === total) finish(territory(next, 0), territory(next, 1));
    }, 620);
    return () => window.clearTimeout(timer);
  }, [cpu, ended, board, round, total, run.hard, finish]);
  const view: PairView = {
    ...base,
    variant: 'grid',
    players: [you, { id: 'cpu', name: 'Computer' }],
    board,
    scores,
    round: Math.min(round, total - 1),
    total,
    ended,
  };
  return <PairBoard view={view} seat={0} busy={cpu || ended} send={(_, data) => play(Number(data?.cell))} />;
}

function Words({ run, finish }: { run: Run; finish: Finish }) {
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [mine, setMine] = useState(fresh);
  const [error, setError] = useState('');
  const { clue, category, letters, answer } = run.deck.words[round];
  const locked = mine.points !== null;
  const ended = locked && round + 1 === run.length;
  const view: PairView = {
    ...base,
    variant: 'word',
    players: [you],
    scores: [score],
    round,
    total: run.length,
    ended,
    word: {
      category,
      letters,
      mine,
      clue: mine.clue ? clue : null,
      first: mine.letter ? answer[0] : null,
      locked: [locked],
      ready: [false],
      result: locked ? { answer, clue, points: [mine.points!] } : null,
    },
  };
  function send(type: string, data?: Record<string, unknown>) {
    if (ended) return;
    setError('');
    if (type === 'next' && locked) {
      setRound(round + 1);
      setMine(fresh());
      return;
    }
    const next = { ...mine, attempts: mine.attempts.slice() };
    const message = attemptWord(next, { type, ...data }, answer);
    if (message) {
      setError(message);
      return;
    }
    setMine(next);
    if (next.points !== null) {
      setScore(score + next.points);
      if (round + 1 === run.length) finish(score + next.points);
    }
  }
  return ended ? (
    <PairResults view={view} />
  ) : (
    <PairBoard view={view} seat={0} busy={false} send={send} error={error} />
  );
}

function Guesses({ run, finish }: { run: Run; finish: Finish }) {
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [last, setLast] = useState<GuessState['lastWin']>();
  const [guesses, setGuesses] = useState<GuessState['guesses']>([]);
  const [error, setError] = useState('');
  const card = run.deck.animals[round];
  const secret = run.numbers[round];
  const state: GuessState = {
    min: 1,
    max: run.hard ? 1000 : 100,
    guesses,
    guessRound: round,
    ...(card ? animalHints(card, guesses.length, run.hard, 1) : {}),
  };
  const ended = round + 1 === run.length && !!last;
  function guess(value: string | number) {
    if (last) return false;
    if (card) {
      value = String(value).trim().replace(/\s+/g, ' ');
      if (!/^[a-zA-Z][a-zA-Z -]{0,44}$/.test(value)) {
        setError('Enter an animal name using letters, spaces or hyphens.');
        return false;
      }
      if (guesses.some((g) => String(g.value).toLowerCase() === String(value).toLowerCase())) {
        setError('Already tried. Think of another animal.');
        return false;
      }
    } else {
      const { low, high } = guessRange({ ...state, guesses: guesses.map((g) => ({ ...g, value: Number(g.value) })) });
      if (typeof value !== 'number' || !Number.isInteger(value) || value < low || value > high) {
        setError('Choose a number in the range.');
        return false;
      }
    }
    const dir = card
      ? matchesAnimal(card, String(value))
        ? 'correct'
        : 'miss'
      : value === secret
        ? 'correct'
        : Number(value) < secret
          ? 'higher'
          : 'lower';
    if (dir === 'correct') {
      const points = numberPoints(guesses.length + 1);
      setScore(score + points);
      setLast({ name: 'You', secret: card?.name ?? secret, points });
      if (round + 1 === run.length) finish(score + points);
    } else setGuesses([...guesses, { by: 'solo', name: 'You', value, dir }]);
    return true;
  }
  return (
    <>
      <div className={styles.bar}>
        <b>
          Round {round + 1} / {run.length}
        </b>
        <strong>{score} pts</strong>
      </div>
      {last ? (
        <section className="glass grid gap-3 p-6 text-center" role="status">
          <b className="text-sm">
            Correct in {guesses.length + 1} {guesses.length ? 'guesses' : 'guess'}
          </b>
          <h2 className="text-3xl font-black">
            {last.secret} · +{last.points}
          </h2>
          {card && <p>{card.hints.at(-1)}</p>}
          {!ended && (
            <button
              className="btn"
              onClick={() => {
                setGuesses([]);
                setLast(undefined);
                setRound(round + 1);
                setError('');
              }}
            >
              Next round
            </button>
          )}
        </section>
      ) : (
        <GuessBoard
          state={state}
          error={error}
          setError={setError}
          busy={false}
          animal={!!card}
          hard={run.hard}
          solo
          isMyTurn
          guess={guess}
        />
      )}
    </>
  );
}

export default function Practice({ game }: { game: { name: string; slug: string } }) {
  const [length, setLength] = useState(3);
  const [hard, setHard] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [result, setResult] = useState<{ score: number; opponent?: number; best: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const slug = game.slug;
  const fleet = slug === 'tidebound',
    word = slug === 'word-vault',
    animal = slug === 'animal-guess';
  const unit = fleet ? 'moves each' : word ? 'words' : 'rounds';
  const mode = !run ? 'setup' : result ? 'result' : 'play';
  useEffect(() => {
    if (mode !== 'setup') heading.current?.focus();
  }, [mode, run]);
  async function start() {
    const seed = ++request.current;
    setLoading(true);
    setError('');
    try {
      const deck = word || animal ? await practiceDeck(slug, hard, length) : { animals: [], words: [] };
      if (seed !== request.current) return;
      const numbers = Array.from({ length }, () => 1 + Math.floor(Math.random() * (hard ? 1000 : 100)));
      setRun({ deck, length, hard, seed, numbers });
      setResult(null);
    } catch {
      setError('Could not deal the puzzles. Check your connection and try again.');
    } finally {
      if (seed === request.current) setLoading(false);
    }
  }
  function finish(score: number, opponent?: number) {
    const key = ['gamehub', slug, length, hard ? 'hard' : 'easy', 'best'].join(':');
    let best = score;
    try {
      const previous = Number(localStorage.getItem(key));
      if (Number.isSafeInteger(previous)) best = Math.max(score, previous);
      localStorage.setItem(key, String(best));
    } catch {
      /* Storage is optional. */
    }
    setResult({ score, opponent, best });
  }
  const controls = (
    <>
      <button className="btn" disabled={loading} onClick={start}>
        {loading ? 'Dealing…' : result ? 'Play again' : 'Start practice'}
      </button>
      {result && (
        <button
          className="btn-secondary"
          disabled={loading}
          onClick={() => {
            setRun(null);
            setResult(null);
            setError('');
          }}
        >
          Change settings
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
  const Game = fleet ? Fleet : word ? Words : Guesses;
  return (
    <div className={styles.practice}>
      <nav className={styles.bar}>
        <Link href="/games#solo">← {run ? 'Exit practice' : 'Solo games'}</Link>
        <Link href={'/rooms/new?game=' + slug}>Create room ↗</Link>
      </nav>
      {!run ? (
        <div className={styles.setup}>
          <RoomHeading game={game} caption={fleet ? 'Solo · Against the computer' : 'Solo · Personal best'} />
          <section className={'glass ' + styles.options}>
            <h2>Practice settings</h2>
            <p>
              {fleet
                ? 'Grow your fleet by claiming islands. Own three in a row or column for 3 bonus points. Use the ferry once to jump.'
                : word
                  ? 'Use all the letters to crack each word in three tries. Start at 6 points. A miss or clue costs 1, the first letter costs 2.'
                  : animal
                    ? 'Name the animal from the clues. Start at 10 points. Each miss costs one, down to 1. Clues appear first, then letters.'
                    : 'Find the hidden number. Use higher and lower hints to narrow the range. Start at 10 points and lose one per miss, down to 1.'}
            </p>
            {!word && (
              <fieldset disabled={loading}>
                <legend>{fleet ? 'Computer' : 'Difficulty'}</legend>
                <div>
                  {[false, true].map((level) => (
                    <button key={String(level)} aria-pressed={level === hard} onClick={() => setHard(level)}>
                      {level ? 'Hard' : 'Easy'}
                    </button>
                  ))}
                </div>
                <small>
                  {fleet
                    ? hard
                      ? 'Plans ahead and blocks your lines.'
                      : 'Chooses among promising islands.'
                    : animal
                      ? hard
                        ? 'Elusive animals · Start with one clue'
                        : 'Familiar animals · Start with two clues'
                      : hard
                        ? '1 to 1,000'
                        : '1 to 100'}
                </small>
              </fieldset>
            )}
            <fieldset disabled={loading}>
              <legend>Length</legend>
              <div>
                {[3, 5, 7].map((n) => (
                  <button key={n} aria-pressed={n === length} onClick={() => setLength(n)}>
                    {n} {unit}
                  </button>
                ))}
              </div>
            </fieldset>
            {controls}
            <small>Unranked · Best scores stay on this device.</small>
          </section>
        </div>
      ) : (
        <section className={styles.run}>
          <h1 ref={heading} tabIndex={-1} className={!result && (word || fleet) ? 'sr-only' : undefined}>
            {result
              ? fleet
                ? result.score === result.opponent
                  ? 'Draw'
                  : result.score > result.opponent!
                    ? 'You won'
                    : 'Computer won'
                : 'Practice complete'
              : game.name + ' · Solo'}
          </h1>
          {result && (
            <div className={'glass ' + styles.summary} role="status">
              <strong>
                {result.score}
                {fleet ? ' – ' + result.opponent : ' pts'}
              </strong>
              <p>Personal best · {result.best} pts</p>
              {controls}
            </div>
          )}
          <Game run={run} key={run.seed} finish={finish} />
          {!result && (
            <button className="btn-secondary" onClick={() => setRun(null)}>
              Change settings
            </button>
          )}
        </section>
      )}
    </div>
  );
}
