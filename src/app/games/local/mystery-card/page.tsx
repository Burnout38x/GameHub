'use client';
import { useEffect, useRef, useState } from 'react';
import { useTurnClock } from '@/components/local/useTurnClock';
import { LocalResults, LocalScores } from '@/components/local/LocalScores';
import LocalSetup from '@/components/local/LocalSetup';
import LocalProgress from '@/components/local/LocalProgress';
import { shuffle } from '@/lib/game-utils';
import { MYSTERY_QUESTIONS, type MysteryQuestion } from '@/lib/local-games/mystery-questions';

import PlayersEditor from '@/components/local/PlayersEditor';
import { sampleQuestions, validateNames } from '@/lib/local-games/logic';

type Phase = 'setup' | 'play' | 'handoff' | 'result';
type Mode = 'race' | 'turn';

export default function MysteryCardPage() {
  const [phase, setPhase] = useState<Phase>('setup');
  const [mode, setMode] = useState<Mode>('race');
  const [names, setNames] = useState<string[]>(['Player 1', 'Player 2']);
  const [difficulty, setDifficulty] = useState('mixed');
  const [category, setCategory] = useState('all');
  const [counts, setCounts] = useState({ race: '10', turn: '3' });
  const rounds = counts[mode];
  const [timerLen, setTimerLen] = useState('15');
  const [error, setError] = useState('');

  const [players, setPlayers] = useState<string[]>([]);
  const [scores, setScores] = useState<number[]>([]);
  const [questions, setQuestions] = useState<MysteryQuestion[]>([]);
  const [current, setCurrent] = useState(0);
  const [timeLeft, setTimeLeft] = useState(15);
  const [locked, setLocked] = useState<number[]>([]);
  const [roundOver, setRoundOver] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const nextTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const q = questions[current];
  const duration = Number(timerLen);
  const turnPlayer = players.length ? current % players.length : 0;

  useEffect(() => () => clearTimeout(nextTimeout.current ?? undefined), []);

  const questionTotal = Number(rounds) * (mode === 'turn' ? names.length : 1);
  const pool = MYSTERY_QUESTIONS.filter(item =>
    (difficulty === 'mixed' || item.difficulty === difficulty) &&
    (category === 'all' || item.category === category)
  );

  function start() {
    const trimmed = names.map((n) => n.trim());
    const validation = validateNames(trimmed);
    if (validation) return setError(validation);
    setError('');
    if (!pool.length) return setError('Choose a different difficulty or card type.');
    setPlayers(trimmed);
    setScores(trimmed.map(() => 0));
    setQuestions(sampleQuestions(pool, questionTotal).map((item) => ({ ...item, options: shuffle(item.options) })));
    setCurrent(0);
    setTimeLeft(Number(timerLen));
    setLocked([]);
    setRoundOver(false);
    setPicked(null);
    setStatus('');
    setPhase('play');
  }

  function advance() {
    if (current + 1 >= questions.length) {
      setPhase('result');
      return;
    }
    setCurrent(current + 1);
    if (mode === 'turn') setPhase('handoff');
    setTimeLeft(duration);
    setLocked([]);
    setRoundOver(false);
    setPicked(null);
    setStatus('');
  }

  function submitRace(playerIndex: number, answer: string) {
    const remaining = secondsLeft();
    if (!remaining || roundOver || locked.includes(playerIndex)) return;
    if (answer === q.answer) {
      const bonus = remaining * 2;
      setScores((s) => s.map((v, i) => (i === playerIndex ? v + 100 + bonus : v)));
      setStatus(`${players[playerIndex]} wins the round! +${100 + bonus} points`);
      setRoundOver(true);
      nextTimeout.current = setTimeout(advance, 1500);
    } else {
      const nowLocked = [...locked, playerIndex];
      setLocked(nowLocked);
      setScores((s) => s.map((v, i) => (i === playerIndex ? Math.max(0, v - 10) : v)));
      if (nowLocked.length === players.length) {
        setStatus(`Everyone missed it. The answer was ${q.answer}.`);
        setRoundOver(true);
        nextTimeout.current = setTimeout(advance, 1800);
      } else {
        setStatus(`${players[playerIndex]} is locked out for this round.`);
      }
    }
  }

  function submitTurn(answer: string) {
    const remaining = secondsLeft();
    if (!remaining || roundOver) return;
    setPicked(answer);
    setRoundOver(true);
    if (answer === q.answer) {
      const bonus = remaining * 2;
      setScores((s) => s.map((v, i) => (i === turnPlayer ? v + 100 + bonus : v)));
      setStatus(`Correct! +${100 + bonus} points`);
    } else {
      setStatus(`Not quite. The answer was ${q.answer}.`);
    }
    nextTimeout.current = setTimeout(advance, 1500);
  }

  function quit() {
    if (!confirm('End this game and return to setup?')) return;
    clearTimeout(nextTimeout.current ?? undefined);
    setPhase('setup');
  }

  const secondsLeft = useTurnClock(phase === 'play' && !roundOver ? 'running' : 'stopped', current, duration, setTimeLeft, () => {
    setRoundOver(true);
    setStatus(`Time is up. The answer was ${q.answer}.`);
    nextTimeout.current = setTimeout(advance, 1800);
  });

  if (phase === 'setup') {
    return (
      <LocalSetup slug="mystery-card" onStart={start} error={error}
        rules="Identify a card from its clues. Earn 100 points plus 2 for every second left. Pick a race or give everyone the same number of turns."
        summary={<>{names.length} players · {questionTotal} questions · {duration}s each</>}>
        <span className="field-label">Game mode</span>
        <div className="grid grid-cols-2 gap-2">
          {(['race', 'turn'] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`option-btn text-center ${mode === m ? 'border-[var(--accent-cool)] ring-1 ring-[var(--accent-cool)]' : ''}`}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m === 'race' ? '⚡ Everyone at once' : '🔄 Player by player'}
            </button>
          ))}
        </div>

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

        <label className="field-label" htmlFor="category">Card type</label>
        <select id="category" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="all">Living and non-living</option>
          <option value="living">Living only</option>
          <option value="nonliving">Non-living only</option>
        </select>

        <label className="field-label" htmlFor="rounds">
          {mode === 'race' ? 'Number of rounds' : 'Questions per player'}
        </label>
        <select id="rounds" className="input" value={rounds} onChange={(e) => setCounts({ ...counts, [mode]: e.target.value })}>
          {(mode === 'race' ? ['5', '10', '15', '20'] : ['2', '3', '5', '7']).map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>

        <label className="field-label" htmlFor="timer">Timer per question</label>
        <select id="timer" className="input" value={timerLen} onChange={(e) => setTimerLen(e.target.value)}>
          {['10', '15', '20', '30'].map((t) => (
            <option key={t} value={t}>{t} seconds</option>
          ))}
        </select>

        <p className="mt-3 text-sm text-white/75">{mode === 'race'
          ? 'Tap your name under your answer. A miss costs up to 10 points and locks you out for the round.'
          : 'The first player starts immediately. Pass the phone after each question. The next player starts their own timer.'}</p>
        {questionTotal > pool.length && <p className="mt-3 text-sm text-white/75">The {pool.length} matching clues will reshuffle during this game.</p>}
      </LocalSetup>
    );
  }

  if (phase === 'result') {
    return <LocalResults players={players} scores={scores} title="Game complete" onReplay={() => setPhase('setup')} />;
  }

  if (phase === 'handoff') {
    return (
      <div className="mx-auto mt-4 flex w-full max-w-xl flex-col gap-4">
        <LocalProgress step={current + 1} total={questions.length} title="Question" detail="Player by player" />
        <div className="glass p-5 text-center sm:p-8">
          <div className="text-4xl" aria-hidden="true">📱</div>
          <h1 className="mt-3 text-2xl font-black tracking-tight">Pass to {players[turnPlayer]}</h1>
          <p className="mt-3 text-sm text-white/80">Your {duration} seconds start when you reveal the clue.</p>
          <button className="btn mt-5" onClick={() => setPhase('play')}>Reveal my clue</button>
        </div>
        <button className="btn-danger" onClick={quit}>End game</button>
      </div>
    );
  }

  return (
    <div className="mx-auto mt-4 flex w-full max-w-xl flex-col gap-4">
      <LocalProgress step={current + 1} total={questions.length} title={mode === 'race' ? 'Round' : 'Question'} detail={mode === 'race' ? 'Everyone at once' : 'Player by player'} seconds={timeLeft} urgent={5} />

      <LocalScores players={players} scores={scores} active={mode === 'turn' ? turnPlayer : null} locked={locked} />

      <div className="glass flex flex-col items-center justify-center gap-2 p-3 text-center sm:p-6">
        <div className="pill">
          {q.category === 'living' ? '🌱 Living' : '🧱 Non-living'} · {q.difficulty}
        </div>
        {mode === 'turn' && <div className="pill">🎯 {players[turnPlayer]}&apos;s turn</div>}
        <div className="text-lg font-black leading-snug tracking-tight sm:text-2xl">{q.clue}</div>
      </div>

      {mode === 'race' ? (
        <div className="grid grid-cols-2 gap-2">
          {q.options.map((option, oi) => (
            <div
              key={option}
              className={`glass-sm flex flex-col justify-between p-2 sm:p-3 ${roundOver && option === q.answer ? '!border-emerald-400/75 bg-emerald-400/[0.12]' : ''}`}
            >
              <div className="font-bold" id={`option-${oi}`}>
                {String.fromCharCode(65 + oi)}. {option}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {players.map((p, pi) => (
                  <button
                    key={p}
                    aria-describedby={`option-${oi}`}
                    className="min-h-11 rounded-xl border border-white/20 bg-white/10 px-0.5 py-1.5 text-xs font-bold disabled:opacity-35 sm:text-sm"
                    disabled={roundOver || locked.includes(pi)}
                    onClick={() => submitRace(pi, option)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-2.5">
          {q.options.map((option, oi) => {
            const cls = roundOver
              ? option === q.answer
                ? 'option-correct'
                : picked === option
                  ? 'option-wrong'
                  : ''
              : '';
            return (
              <button
                key={option}
                className={`option-btn ${cls}`}
                disabled={roundOver}
                onClick={() => submitTurn(option)}
              >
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
