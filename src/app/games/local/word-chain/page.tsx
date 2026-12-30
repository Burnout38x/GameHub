'use client';
import { useEffect, useRef, useState } from 'react';
import { useTurnClock } from '@/components/local/useTurnClock';
import { LocalResults, LocalScores } from '@/components/local/LocalScores';
import LocalSetup from '@/components/local/LocalSetup';
import LocalProgress from '@/components/local/LocalProgress';
import { isAssociationWord, normalize, resolveWordChallenge, validateNames } from '@/lib/local-games/logic';
import PlayersEditor from '@/components/local/PlayersEditor';

type Phase = 'setup' | 'play' | 'handoff' | 'vote' | 'result';

const STARTERS = ['ocean', 'music', 'school', 'fire', 'dream', 'coffee', 'moon', 'travel', 'garden', 'money', 'movie', 'family', 'summer', 'phone', 'rain'];

export default function WordChainPage() {
  const [phase, setPhase] = useState<Phase>('setup');
  const [names, setNames] = useState<string[]>(['Player 1', 'Player 2', 'Player 3']);
  const [turnCount, setTurnCount] = useState('25');
  const [timerLen, setTimerLen] = useState('12');
  const [error, setError] = useState('');

  const [players, setPlayers] = useState<string[]>([]);
  const [scores, setScores] = useState<number[]>([]);
  const [{ turn, current }, setTurnState] = useState({ turn: 0, current: 0 });
  const [timeLeft, setTimeLeft] = useState(12);
  const [chain, setChain] = useState<string[]>([]);
  const [word, setWord] = useState('');
  const [status, setStatus] = useState('');
  const [paused, setPaused] = useState(false);
  const [canChallenge, setCanChallenge] = useState(false);
  const [lastAward, setLastAward] = useState(0);
  const [finalReview, setFinalReview] = useState(false);
  const [lastSubmitter, setLastSubmitter] = useState<number | null>(null);
  const [challenger, setChallenger] = useState(0);
  const [voters, setVoters] = useState<number[]>([]);
  const [votes, setVotes] = useState<string[]>([]);
  const [voteStatus, setVoteStatus] = useState('');
  const voterInHand = useRef<number | null>(null);
  const nextTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const duration = Number(timerLen);
  // Complete the final cycle so no player receives an extra scoring opportunity.
  const totalFor = (target: string) => Math.ceil(Number(target) / names.length) * names.length;
  const turns = totalFor(turnCount);

  useEffect(() => {
    if (phase === 'play' && !paused) inputRef.current?.focus();
  }, [phase, turn, paused]);

  useEffect(() => () => clearTimeout(nextTimeout.current ?? undefined), []);

  function start() {
    const trimmed = names.map((n) => n.trim());
    const err = validateNames(trimmed, 2);
    if (err) return setError(err);
    setError('');
    setPlayers(trimmed);
    setScores(trimmed.map(() => 0));
    setTurnState({ turn: 0, current: 0 });
    setChain([STARTERS[Math.floor(Math.random() * STARTERS.length)]]);
    setCanChallenge(false);
    setFinalReview(false);
    setLastAward(0);
    setLastSubmitter(null);
    voterInHand.current = null;
    setWord('');
    setStatus('');
    setPaused(false);
    setTimeLeft(duration);
    setPhase('play');
  }

  function nextTurn(reviewLast: boolean) {
    setTurnState((state) => ({ turn: state.turn + 1, current: (state.current + 1) % players.length }));
    setWord('');
    setStatus('');
    setTimeLeft(duration);
    if (turn + 1 >= turns) {
      if (reviewLast && players.length >= 3) {
        setFinalReview(true);
        setPaused(true);
      } else setPhase('result');
    } else setPaused(false);
  }

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const remaining = secondsLeft();
    if (!remaining || paused) return;
    if (!isAssociationWord(word)) return setStatus('Enter one word with at least two letters.');
    const w = normalize(word);
    if (w.length < 2) return setStatus('Enter a real word with at least two characters.');
    if (chain.map(normalize).includes(w)) return setStatus('That word has already been used.');
    setPaused(true);
    setChain([...chain, word.trim()]);
    setScores((s) => s.map((v, i) => (i === current ? v + 10 + remaining : v)));
    setLastAward(10 + remaining);
    setLastSubmitter(current);
    setCanChallenge(true);
    nextTimeout.current = setTimeout(() => nextTurn(true), 400);
  }

  function beginChallenge() {
    if (!canChallenge || lastSubmitter === null || current === lastSubmitter || players.length < 3) return;
    if (!finalReview) {
      const remaining = secondsLeft();
      if (!remaining) return;
      setTimeLeft(remaining);
    }
    setCanChallenge(false);
    setPaused(true);
    setChallenger(current);
    const v = players.map((_, i) => i).filter((i) => i !== current && i !== lastSubmitter);
    setVoters(v);
    setVotes([]);
    setVoteStatus('');
    setPhase('handoff');
  }

  function castVote(voter: number, vote: 'strong' | 'weak') {
    // Lock this ballot before the next render. A second tap must never
    // become a decision for the next person holding the phone.
    if (voterInHand.current !== voter || voter !== voters[votes.length] ||
        voter === challenger || lastSubmitter === null || voter === lastSubmitter) return;
    voterInHand.current = null;
    const nowVotes = [...votes, vote];
    setVotes(nowVotes);
    if (nowVotes.length < voters.length) {
      setPhase('handoff');
      return;
    }
    const result = resolveWordChallenge(scores, lastSubmitter, challenger, lastAward, nowVotes);
    setScores(result.scores);
    if (result.succeeded) {
      const removed = chain[chain.length - 1];
      setChain(chain.slice(0, -1));
      setVoteStatus(`Challenge succeeds. “${removed}” is removed.`);
    } else {
      setVoteStatus('Challenge fails. The connection stays.');
    }
  }

  function returnPhone() {
    setPhase(finalReview ? 'result' : 'play');
    setStatus('');
    setPaused(false);
  }

  function quit() {
    if (!confirm('End this game?')) return;
    voterInHand.current = null;
    clearTimeout(nextTimeout.current ?? undefined);
    setPhase('setup');
  }

  const clock = phase === 'play' && !paused ? 'running' :
    phase === 'vote' || phase === 'handoff' ? 'paused' : 'stopped';
  const secondsLeft = useTurnClock(clock, turn, duration, setTimeLeft, () => {
    setPaused(true);
    setScores((scores) => scores.map((score, i) => i === current ? Math.max(0, score - 5) : score));
    setStatus(scores[current] ? `Time is up. ${players[current]} loses ${Math.min(scores[current], 5)} points.` : 'Time is up. No points this turn.');
    setCanChallenge(false);
    nextTimeout.current = setTimeout(() => nextTurn(false), 1000);
  });

  if (phase === 'setup') {
    return (
      <LocalSetup slug="word-chain" onStart={start} error={error}
        rules="Connect one word to the last before time runs out. Earn 10 points plus your remaining seconds. Repeats are blocked. Running out of time costs up to 5 points."
        summary={<>{names.length} players · {turns} turns · {duration}s per turn</>}>
        <span className="field-label">Players ({names.length}/6)</span>
        <PlayersEditor names={names} onChange={setNames} />

        <label className="field-label" htmlFor="turns">Turns</label>
        <select id="turns" className="input" value={turnCount} onChange={(e) => setTurnCount(e.target.value)}>
          {['15', '25', '40'].map((t) => <option key={t} value={t}>{totalFor(t)} total · {totalFor(t) / names.length} each</option>)}
        </select>

        <label className="field-label" htmlFor="timer">Seconds per turn</label>
        <select id="timer" className="input" value={timerLen} onChange={(e) => setTimerLen(e.target.value)}>
          {['8', '12', '20'].map((t) => <option key={t} value={t}>{t} seconds</option>)}
        </select>

        <p className="mt-4 text-sm text-white/75">
          {names.length < 3 ? 'Add a third player to enable challenge votes.'
            : 'Challenge the previous word and let the other players vote. A majority against removes the word and its points and earns you 10. Otherwise you lose up to 10 and the author earns 5.'}
        </p>
      </LocalSetup>
    );
  }

  if (phase === 'handoff' || phase === 'vote') {
    const voter = voters[votes.length];
    const weak = votes.filter(vote => vote === 'weak').length;
    return (
      <div className="mx-auto mt-4 w-full max-w-xl" key={phase + votes.length}>
        <div className="glass p-5 text-center sm:p-8">
          <div className="text-4xl" aria-hidden="true">{phase === 'handoff' ? '📱' : '⚖️'}</div>
          <div className="pill mx-auto mt-3">Challenge vote{!voteStatus && ` · ${votes.length + 1} of ${voters.length}`}</div>
          {phase === 'handoff' ? (
            <>
              <h1 className="mt-3 text-2xl font-black tracking-tight">Pass to {players[voter]}</h1>
              <p className="mt-3 text-sm text-white/80">
                {players[challenger]} challenged {players[lastSubmitter!]}’s word. Only the other players vote.
              </p>
              <p className="mt-2 text-sm text-white/70">Keep your vote private. The turn clock is paused.</p>
              <button className="btn mt-5" onClick={() => {
                voterInHand.current = voter;
                setPhase('vote');
              }}>I’m ready to vote</button>
            </>
          ) : voteStatus ? (
            <>
              <h1 className="mt-3 text-2xl font-black tracking-tight">{voteStatus}</h1>
              <p className="mt-3 text-sm text-white/80">
                {weak} weak · {votes.length - weak} strong{weak * 2 === voters.length && ' · Tie keeps the word'}
              </p>
              {!finalReview && <p className="mt-3 font-semibold">Pass back to {players[current]} · {timeLeft}s left</p>}
              <button className="btn mt-5" onClick={returnPhone}>{finalReview ? 'See results' : 'Resume my turn'}</button>
            </>
          ) : (
            <>
              <h1 className="mt-3 text-2xl font-black tracking-tight">
                {players[voter]}, cast your vote
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-white/85">
                Is “{chain[chain.length - 1]}” a reasonable association with “{chain[chain.length - 2]}”?
              </p>
              <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button className="option-btn !border-emerald-400/50 text-center" onClick={() => castVote(voter, 'strong')}>
                  💪 Strong connection
                </button>
                <button className="option-btn !border-red-400/50 text-center" onClick={() => castVote(voter, 'weak')}>
                  🥴 Weak connection
                </button>
              </div>
            </>
          )}
        </div>
        <button className="btn-danger mt-4" onClick={quit}>End game</button>
      </div>
    );
  }

  if (phase === 'result') {
    return <LocalResults players={players} scores={scores} title="Chain complete" onReplay={() => setPhase('setup')} />;
  }

  const showChallenge = canChallenge && players.length >= 3 && current !== lastSubmitter;
  return (
    <div className="mx-auto mt-4 flex w-full max-w-xl flex-col gap-4">
      <LocalProgress step={Math.min(turn + 1, turns)} total={turns} title="Turn" detail={finalReview ? 'Final review' : `${players[current]}'s turn`} seconds={finalReview ? undefined : timeLeft} />

      <LocalScores players={players} scores={scores} active={current} />

      <div className="glass flex flex-col items-center gap-4 p-6 text-center">
        <div className="pill">Previous word</div>
        <div className="text-2xl font-black tracking-tight">{chain[chain.length - 1]}</div>
        {finalReview ? (
          <div className="grid gap-3">
            <p className="text-sm text-white/80">Final word: {players[current]}, challenge or accept the last connection.</p>
            <button className="btn" onClick={() => setPhase('result')}>Accept word & see results</button>
          </div>
        ) : (
          <form className="flex w-full max-w-sm flex-col gap-2" onSubmit={submit}>
            <input
              ref={inputRef}
              className="input"
              maxLength={28}
              autoComplete="off"
              aria-label="Your connected word"
              placeholder="Type a connected word"
              value={word}
              disabled={paused}
              onChange={(e) => { setWord(e.target.value); setStatus(''); }}
            />
            <button className="btn !py-3" disabled={paused}>Submit word</button>
          </form>
        )}
        {status && <div role="status" className="text-sm font-bold text-white/80">{status}</div>}
      </div>

      <div className="glass p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-black">Chain</h2>
          {showChallenge && (
            <button className="btn-danger !w-auto px-4 !py-2 text-sm" onClick={beginChallenge}>
              Challenge last word
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {chain.map((w, i) => (
            <span key={`${w}-${i}`} className="pill !py-1.5">{w}</span>
          ))}
        </div>
      </div>

      <button className="btn-danger" onClick={quit}>End game</button>
    </div>
  );
}
