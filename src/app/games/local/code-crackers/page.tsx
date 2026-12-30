'use client';
import { useEffect, useRef, useState } from 'react';
import { LocalResults, LocalScores } from '@/components/local/LocalScores';
import LocalSetup from '@/components/local/LocalSetup';
import LocalProgress from '@/components/local/LocalProgress';
import { shuffle } from '@/lib/game-utils';
import { codeFeedback, validateNames } from '@/lib/local-games/logic';
import { codeTurnLimit } from '@/lib/round-rules';
import PlayersEditor from '@/components/local/PlayersEditor';

type Phase = 'setup' | 'play' | 'result';

interface HistoryEntry {
  player: string;
  guess: string;
  exact: number;
  misplaced: number;
}

export default function CodeCrackersPage() {
  const [phase, setPhase] = useState<Phase>('setup');
  const [names, setNames] = useState<string[]>(['Player 1', 'Player 2']);
  const [codeLength, setCodeLength] = useState('4');
  const [roundCount, setRoundCount] = useState('3');
  const [maxTurns, setMaxTurns] = useState('18');
  const [duplicates, setDuplicates] = useState('no');
  const [error, setError] = useState('');

  const [players, setPlayers] = useState<string[]>([]);
  const [scores, setScores] = useState<number[]>([]);
  const [round, setRound] = useState(1);
  const [turn, setTurn] = useState(0);
  const [currentPlayer, setCurrentPlayer] = useState(0);
  const [secret, setSecret] = useState<number[]>([]);
  const [guess, setGuess] = useState<number[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [status, setStatus] = useState('');
  const [roundOver, setRoundOver] = useState(false);
  const nextTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(nextTimeout.current ?? undefined), []);

  const length = Number(codeLength);
  const turnsFor = (target: string) => codeTurnLimit(Number(target), names.length);
  const turns = turnsFor(maxTurns);
  // Everyone's first guess has the same value. The bonus drops only
  // when a full lap has been played and every seat has tried once.
  const personalGuesses = turns / names.length - Math.floor(turn / names.length);
  const solvePoints = 100 + personalGuesses * 10;
  const totalRounds = Number(roundCount);
  const allowDupes = duplicates === 'yes';

  function makeSecret(len: number, dupes: boolean): number[] {
    if (dupes) return Array.from({ length: len }, () => Math.floor(Math.random() * 10));
    return shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, len);
  }

  function beginRound(len: number, dupes: boolean, starter = 0) {
    setSecret(makeSecret(len, dupes));
    setTurn(0);
    setCurrentPlayer(starter);
    setGuess([]);
    setHistory([]);
    setStatus('');
    setRoundOver(false);
  }

  function start() {
    const trimmed = names.map((n) => n.trim());
    const err = validateNames(trimmed, 2);
    if (err) return setError(err);
    setError('');
    setPlayers(trimmed);
    setScores(trimmed.map(() => 0));
    setRound(1);
    beginRound(length, allowDupes);
    setPhase('play');
  }

  function pressKey(n: number) {
    if (roundOver || guess.length >= length) return;
    if (!allowDupes && guess.includes(n)) {
      setStatus('Repeated digits are disabled.');
      return;
    }
    setGuess([...guess, n]);
    setStatus('');
  }

  function endRound(nextScores: number[]) {
    if (round < totalRounds) {
      setRound(round + 1);
      beginRound(length, allowDupes, round % players.length);
    } else {
      setScores(nextScores);
      setPhase('result');
    }
  }

  function submit() {
    if (roundOver) return;
    if (guess.length !== length) {
      setStatus(`Enter all ${length} digits.`);
      return;
    }
    const digits = guess.join('');
    if (history.some(entry => entry.guess === digits)) {
      setStatus('That code was already tried. Change a digit and try again.');
      return;
    }
    const result = codeFeedback(guess, secret);
    const player = players[currentPlayer];
    setHistory([{ player, guess: digits, ...result }, ...history]);

    if (result.exact === length) {
      const nextScores = scores.map((v, i) => (i === currentPlayer ? v + solvePoints : v));
      setScores(nextScores);
      setStatus(`${player} cracked it! +${solvePoints} points`);
      setRoundOver(true);
      nextTimeout.current = setTimeout(() => endRound(nextScores), 1500);
      return;
    }
    const nextTurn = turn + 1;
    if (nextTurn >= turns) {
      setStatus(`No one cracked it. The code was ${secret.join('')}.`);
      setRoundOver(true);
      nextTimeout.current = setTimeout(() => endRound(scores), 1800);
      return;
    }
    setTurn(nextTurn);
    setCurrentPlayer((currentPlayer + 1) % players.length);
    setGuess([]);
  }

  function quit() {
    if (!confirm('End this game?')) return;
    clearTimeout(nextTimeout.current ?? undefined);
    setPhase('setup');
  }

  if (phase === 'setup') {
    return (
      <LocalSetup slug="code-crackers" onStart={start} error={error}
        rules="Take turns testing new codes. Exact means the right digit in the right spot. Misplaced means the right digit in the wrong spot. Score 100 plus 10 per guess you have left, including this one."
        summary={<>{names.length} players · {length} digits · {totalRounds} {totalRounds === 1 ? 'round' : 'rounds'} · {turns} guesses per round</>}>
        <span className="field-label">Players ({names.length}/6)</span>
        <PlayersEditor names={names} onChange={setNames} />

        <label className="field-label" htmlFor="len">Code length</label>
        <select id="len" className="input" value={codeLength} onChange={(e) => setCodeLength(e.target.value)}>
          <option value="4">4 digits</option>
          <option value="5">5 digits</option>
          <option value="6">6 digits</option>
        </select>

        <label className="field-label" htmlFor="rounds">Rounds</label>
        <select id="rounds" className="input" value={roundCount} onChange={(e) => setRoundCount(e.target.value)}>
          {['1', '3', '5'].map((r) => <option key={r} value={r}>{r}</option>)}
        </select>

        <label className="field-label" htmlFor="turns">Maximum total turns per round</label>
        <select id="turns" className="input" value={maxTurns} onChange={(e) => setMaxTurns(e.target.value)}>
          {['12', '18', '24'].map((t) =>
            <option key={t} value={t}>{turnsFor(t)} total · {turnsFor(t) / names.length} each</option>
          )}
        </select>

        <label className="field-label" htmlFor="dupes">Repeated digits</label>
        <select id="dupes" className="input" value={duplicates} onChange={(e) => setDuplicates(e.target.value)}>
          <option value="no">Not allowed</option>
          <option value="yes">Allowed</option>
        </select>
      </LocalSetup>
    );
  }

  if (phase === 'result') {
    return <LocalResults players={players} scores={scores} title={scores.some(score => score > 0) ? 'Code cracked' : 'No codes cracked'} onReplay={() => setPhase('setup')} />;
  }

  return (
    <div className="mx-auto mt-4 flex w-full max-w-xl flex-col gap-4">
      <LocalProgress step={turn + 1} total={turns} title="Turn" detail={`Round ${round} of ${totalRounds}`} />

      <LocalScores players={players} scores={scores} active={roundOver ? null : currentPlayer} />

      <div className="glass flex flex-col items-center gap-4 p-6 text-center">
        <div className="pill">{roundOver ? 'Round complete' : `${players[currentPlayer]}'s turn · ${allowDupes ? 'repeats allowed' : 'no repeats'}`}</div>
        {!roundOver && <p className="-mt-2 text-sm text-white/80">Solve now for <strong>{solvePoints} points</strong></p>}
        <div className="flex w-full max-w-sm justify-center gap-1.5">
          {Array.from({ length }, (_, i) => (
            <div key={i} className="grid h-14 min-w-0 max-w-12 flex-1 place-items-center rounded-2xl border border-white/[0.14] bg-black/[0.25] text-xl font-black">
              {guess[i] ?? '•'}
            </div>
          ))}
        </div>
        <div className="grid w-full max-w-sm grid-cols-5 gap-2">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
            <button
              key={n}
              className="rounded-xl border border-white/[0.14] bg-white/10 py-3 font-black hover:border-indigo-300/60 disabled:opacity-40"
              disabled={roundOver || guess.length >= length || (!allowDupes && guess.includes(n))}
              onClick={() => pressKey(n)}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="grid w-full max-w-sm grid-cols-2 gap-2">
          <button className="btn-secondary flex-1 !py-3" disabled={roundOver || !guess.length} onClick={() => { setGuess([]); setStatus(''); }}>
            Clear
          </button>
          <button type="button" className="btn-secondary flex-1 !py-3" disabled={roundOver || !guess.length} onClick={() => { setGuess(guess.slice(0, -1)); setStatus(''); }}>
            Undo
          </button>
          <button className="btn col-span-2 !py-3" disabled={roundOver || guess.length !== length} onClick={submit}>
            Submit guess
          </button>
        </div>
        {status && <div role="status" className="text-sm font-bold text-white/80">{status}</div>}
      </div>

      {history.length > 0 && (
        <div className="glass p-5">
          <h2 className="text-lg font-black">Guess history</h2>
          <div className="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto">
            {history.map((h, i) => (
              <div key={i} className="glass-sm px-4 py-3 text-sm">
                <strong>{h.player}</strong> guessed{' '}
                <span className="font-mono font-black tracking-widest text-indigo-200">{h.guess}</span>
                <div className="mt-1 text-xs">
                  <span className="font-bold text-emerald-300">{h.exact} exact</span>
                  <span className="text-white/40"> · </span>
                  <span className="font-bold text-amber-300">{h.misplaced} misplaced</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <button className="btn-danger" onClick={quit}>End game</button>
    </div>
  );
}
