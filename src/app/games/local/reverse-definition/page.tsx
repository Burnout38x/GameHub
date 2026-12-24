'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { LocalResults, LocalScores } from '@/components/local/LocalScores';
import LocalSetup from '@/components/local/LocalSetup';
import LocalProgress from '@/components/local/LocalProgress';
import { shuffle } from '@/lib/game-utils';
import { sampleQuestions, validateNames } from '@/lib/local-games/logic';
import { REVERSE_CLUES, type ReverseClue } from '@/lib/local-games/reverse-definition-bank';
import PlayersEditor from '@/components/local/PlayersEditor';

type Phase = 'setup' | 'play' | 'result';

export default function ReverseDefinitionPage() {
  const [phase, setPhase] = useState<Phase>('setup');
  const [names, setNames] = useState<string[]>(['Player 1', 'Player 2', 'Player 3']);
  const [difficulty, setDifficulty] = useState('mixed');
  const [questionCount, setQuestionCount] = useState('15');
  const [timerLen, setTimerLen] = useState('8');
  const [error, setError] = useState('');

  const [players, setPlayers] = useState<string[]>([]);
  const [scores, setScores] = useState<number[]>([]);
  const [questions, setQuestions] = useState<ReverseClue[]>([]);
  const [index, setIndex] = useState(0);
  const [locked, setLocked] = useState<number[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const [opts, setOpts] = useState<string[]>([]);
  const [timeLeft, setTimeLeft] = useState(8);
  const [chosen, setChosen] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [status, setStatus] = useState('');
  const nextTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const duration = Number(timerLen);
  const q = questions[index];
  const pool = REVERSE_CLUES.filter(c => difficulty === 'mixed' || c.difficulty === difficulty);

  useEffect(() => () => clearTimeout(nextTimeout.current ?? undefined), []);

  function start() {
    const trimmed = names.map((n) => n.trim());
    const err = validateNames(trimmed, 2);
    if (err) return setError(err);
    setError('');
    setPlayers(trimmed);
    setScores(trimmed.map(() => 0));
    setQuestions(sampleQuestions(pool, Number(questionCount)));
    setIndex(0);
    resetRound();
    setPhase('play');
  }

  function resetRound() {
    setLocked([]);
    setActive(null);
    setOpts([]);
    setChosen(null);
    setDone(false);
    setStatus('');
  }

  function next() {
    if (index + 1 >= questions.length) {
      setPhase('result');
      return;
    }
    setIndex(index + 1);
    resetRound();
  }

  function buzz(i: number) {
    if (active !== null || locked.includes(i) || done) return;
    setStatus('');
    setActive(i);
    setOpts(shuffle(q.options));
    setChosen(null);
    setTimeLeft(duration);
  }

  function miss(reason: string) {
    const player = active!;
    const nowLocked = [...locked, player];
    setScores((s) => s.map((v, i) => (i === player ? Math.max(0, v - 10) : v)));
    setActive(null);
    setOpts([]);
    if (nowLocked.length >= players.length) {
      setLocked(nowLocked);
      setDone(true);
      setStatus(`No one solved it. The answer was ${q.answer}.`);
      nextTimeout.current = setTimeout(next, 1500);
    } else {
      setLocked(nowLocked);
      setStatus(`${reason} ${players[player]} is locked out — buzz again!`);
    }
  }

  function answer(option: string) {
    if (done || active === null) return;
    if (option === q.answer) {
      const pts = 100 + timeLeft * 5;
      setScores((s) => s.map((v, i) => (i === active ? v + pts : v)));
      setChosen(option);
      setDone(true);
      setStatus(`Correct! ${players[active]} earns ${pts} points.`);
      nextTimeout.current = setTimeout(next, 1300);
    } else {
      miss('Wrong answer.');
    }
  }

  function quit() {
    if (!confirm('End this game?')) return;
    clearTimeout(nextTimeout.current ?? undefined);
    setPhase('setup');
  }

  // The clock owns ticks; input edits and score updates must not restart it.
  const onTick = useEffectEvent(() => {
    if (timeLeft > 1) setTimeLeft(timeLeft - 1);
    else if (active !== null && !done) {
      setTimeLeft(0);
      miss('Time is up.');
    }
  });
  useEffect(() => {
    if (phase !== 'play' || active === null || done) return;
    const timer = setInterval(() => onTick(), 1000);
    return () => clearInterval(timer);
  }, [phase, active, done]);

  if (phase === 'setup') {
    return (
      <LocalSetup slug="reverse-definition" onStart={start} error={error}
        rules="Buzz to identify a word from a cryptic clue. Score 100 points plus 5 per second left. A miss costs up to 10 points and locks you out until the next clue."
        summary={<>{names.length} players · {questionCount} clues · {duration}s to answer</>}>
        <span className="field-label">Players ({names.length}/6)</span>
        <PlayersEditor names={names} onChange={setNames} />

        <label className="field-label" htmlFor="difficulty">Difficulty</label>
        <select id="difficulty" className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="mixed">🎲 Mixed</option>
          <option value="easy">😌 Easy</option>
          <option value="medium">🙂 Medium</option>
          <option value="hard">🔥 Hard</option>
          <option value="expert">🧠 Expert</option>
        </select>

        <label className="field-label" htmlFor="count">Questions</label>
        <select id="count" className="input" value={questionCount} onChange={(e) => setQuestionCount(e.target.value)}>
          {['10', '15', '20'].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <label className="field-label" htmlFor="timer">Answer timer after buzzing</label>
        <select id="timer" className="input" value={timerLen} onChange={(e) => setTimerLen(e.target.value)}>
          {['5', '8', '12'].map((t) => <option key={t} value={t}>{t} seconds</option>)}
        </select>
        {Number(questionCount) > pool.length && <p className="mt-3 text-sm text-white/75">The {pool.length} matching clues will reshuffle during this game.</p>}
      </LocalSetup>
    );
  }

  if (phase === 'result') {
    return <LocalResults players={players} scores={scores} title="Definitions decoded" onReplay={() => setPhase('setup')} />;
  }

  return (
    <div className="mx-auto mt-4 flex w-full max-w-xl flex-col gap-4">
      <LocalProgress step={index + 1} total={questions.length} title="Question" detail={done ? 'Answer revealed' : active === null ? 'Buzz now' : `${players[active]} is answering`} seconds={active === null || done ? undefined : timeLeft} urgent={3} />

      <LocalScores players={players} scores={scores} active={active} locked={locked} />

      <div className="glass flex flex-col items-center justify-center gap-2 p-3 text-center sm:p-6">
        <div className="pill capitalize">{q.difficulty}</div>
        <div className="text-lg font-black leading-snug tracking-tight sm:text-2xl">{q.clue}</div>
      </div>

      {active === null && !done && (
        <div className="grid grid-cols-2 gap-2">
          {players.map((p, i) => (
            <button
              key={p}
              className="option-btn text-center disabled:opacity-60 last:odd:col-span-2"
              disabled={locked.includes(i)}
              onClick={() => buzz(i)}
            >
              🔔 {p}
            </button>
          ))}
        </div>
      )}

      {(active !== null || (done && chosen)) && (
        <div className="grid gap-2.5">
          {opts.map((option, oi) => {
            const cls = done ? (option === q.answer ? 'option-correct' : chosen === option ? 'option-wrong' : '') : '';
            return (
              <button key={option} className={`option-btn ${cls}`} disabled={done} onClick={() => answer(option)}>
                {String.fromCharCode(65 + oi)}. {option}
              </button>
            );
          })}
        </div>
      )}

      {status && <div role="status" className="glass-sm p-4 text-center text-sm font-bold text-white/80">{status}</div>}

      <button className="btn-danger" onClick={quit}>End game</button>
    </div>
  );
}
