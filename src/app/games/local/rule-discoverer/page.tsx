'use client';
import { useEffect, useRef, useState } from 'react';
import { LocalResults, LocalScores } from '@/components/local/LocalScores';
import LocalSetup from '@/components/local/LocalSetup';
import LocalProgress from '@/components/local/LocalProgress';
import { shuffle } from '@/lib/game-utils';
import { validateNames } from '@/lib/local-games/logic';
import { priorRuleExample } from '@/lib/round-rules';
import { RULES, ruleAccepts, ruleDecoys, validRuleExample, type HiddenRule } from '@/lib/local-games/rule-bank';
import PlayersEditor from '@/components/local/PlayersEditor';

type Phase = 'setup' | 'play' | 'guess' | 'result';

interface Evidence {
  value: string;
  accepted: boolean;
  system: boolean;
}

export default function RuleDiscovererPage() {
  const [phase, setPhase] = useState<Phase>('setup');
  const [names, setNames] = useState<string[]>(['Player 1', 'Player 2', 'Player 3']);
  const [ruleType, setRuleType] = useState('mixed');
  const [cycles, setCycles] = useState(1);
  const [error, setError] = useState('');

  const [players, setPlayers] = useState<string[]>([]);
  const [scores, setScores] = useState<number[]>([]);
  const [round, setRound] = useState(1);
  const [current, setCurrent] = useState(0);
  const [rule, setRule] = useState<HiddenRule | null>(null);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<HiddenRule[]>([]);
  const [ruledOut, setRuledOut] = useState<string[]>([]);
  const [guessStatus, setGuessStatus] = useState('');
  const usedRef = useRef<Set<string>>(new Set());
  const nextTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(nextTimeout.current ?? undefined), []);

  // Each rule can be solved immediately from the starter clues. Rotate
  // openers independently of who happened to solve the previous rule.
  const available = RULES.filter(rule => ruleType === 'mixed' || rule.kind === ruleType);
  const maxCycles = Math.min(3, Math.floor(available.length / names.length));
  const openersEach = Math.min(cycles, maxCycles);
  const rounds = openersEach * names.length;

  function pickRule(): HiddenRule {
    const pool = available.filter((r) => !usedRef.current.has(r.id));
    const chosen = shuffle(pool)[pool.length - 1];
    usedRef.current.add(chosen.id);
    return chosen;
  }

  function beginRound() {
    const r = pickRule();
    setRule(r);
    setRuledOut([]);
    setChoices(shuffle([r, ...shuffle(ruleDecoys(r)).slice(0, 3)]));
    setEvidence([
      ...r.examples.slice(0, 2).map((value) => ({ value, accepted: true, system: true })),
      ...r.rejects.slice(0, 2).map((value) => ({ value, accepted: false, system: true })),
    ]);
    setInput('');
    setStatus('');
    setBusy(false);
  }

  function start() {
    const trimmed = names.map((n) => n.trim());
    const err = validateNames(trimmed, 2);
    if (err) return setError(err);
    setError('');
    usedRef.current.clear();
    setPlayers(trimmed);
    setScores(trimmed.map(() => 0));
    setRound(1);
    setCurrent(0);
    beginRound();
    setPhase('play');
  }

  function testExample(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy || !rule) return;
    const value = input.trim();
    if (!value) return setStatus('Enter an example first.');
    if (!validRuleExample(rule.kind, value)) {
      return setStatus(rule.kind === 'number' ? 'Enter a whole number between −1 billion and 1 billion.' : 'Use only letters A–Z for a word rule.');
    }
    const prior = priorRuleExample(rule.kind, evidence, value);
    if (prior) return setStatus(`Already ${prior.accepted ? 'accepted' : 'rejected'}. Try a new example.`);
    const accepted = ruleAccepts(rule, value);
    setEvidence((ev) => [{ value, accepted, system: false }, ...ev]);
    setStatus(`${value} is ${accepted ? 'accepted ✅' : 'rejected ❌'}.`);
    setBusy(true);
    nextTimeout.current = setTimeout(() => {
      setCurrent((c) => (c + 1) % players.length);
      setInput('');
      setStatus('');
      setBusy(false);
    }, 900);
  }

  function openGuess() {
    if (busy || !rule) return;
    setStatus('');
    setGuessStatus('');
    setPhase('guess');
  }

  function submitGuess(id: string) {
    if (!rule || guessStatus || ruledOut.includes(id)) return;
    if (id === rule.id) {
      setScores((s) => s.map((v, i) => (i === current ? v + 100 : v)));
      setGuessStatus(`Correct! The rule was “${rule.name}”. +100 points`);
      nextTimeout.current = setTimeout(() => {
        if (round < rounds) {
          setRound(round + 1);
          setCurrent(round % players.length);
          beginRound();
          setPhase('play');
        } else {
          setPhase('result');
        }
      }, 1400);
    } else {
      setRuledOut(prev => [...prev, id]);
      setScores((s) => s.map((v, i) => (i === current ? Math.max(0, v - 10) : v)));
      setGuessStatus(scores[current] ? `Wrong rule. You lose ${Math.min(scores[current], 10)} points.` : 'Wrong rule. Pass to the next player.');
      nextTimeout.current = setTimeout(() => {
        setCurrent((current + 1) % players.length);
        setInput('');
        setStatus('');
        setPhase('play');
      }, 1200);
    }
  }

  function quit() {
    if (!confirm('End this game?')) return;
    clearTimeout(nextTimeout.current ?? undefined);
    setPhase('setup');
  }

  if (phase === 'setup') {
    return (
      <LocalSetup slug="rule-discoverer" onStart={start} error={error}
        rules="Test one example or guess the hidden rule. A correct guess earns 100 points. A wrong guess costs up to 10 points and passes the turn."
        summary={<>{names.length} players · {rounds} rounds · Each player starts {openersEach === 1 ? 'once' : openersEach + ' times'}</>}>
        <span className="field-label">Players ({names.length}/6)</span>
        <PlayersEditor names={names} onChange={setNames} />

        <label className="field-label" htmlFor="type">Rule type</label>
        <select id="type" className="input" value={ruleType} onChange={(e) => setRuleType(e.target.value)}>
          <option value="mixed">🎲 Mixed</option>
          <option value="number">🔢 Numbers</option>
          <option value="word">🔤 Words</option>
        </select>

        <label className="field-label" htmlFor="rounds">Rounds</label>
        <select id="rounds" className="input" value={rounds} onChange={(e) => setCycles(Number(e.target.value) / names.length)}>
          {Array.from({ length: maxCycles }, (_, i) => (i + 1) * names.length).map(n =>
            <option key={n} value={n}>{n} rules · {n / names.length} {n === names.length ? 'first turn' : 'first turns'} each</option>
          )}
        </select>
      </LocalSetup>
    );
  }

  if (phase === 'guess') {
    return (
      <div className="mx-auto mt-10 w-full max-w-xl">
        <div className="glass p-8 text-center">
          <div className="text-5xl">💡</div>
          <div className="pill mx-auto mt-3">Choose carefully</div>
          <h1 className="mt-3 text-2xl font-black tracking-tight">
            {players[current]}, which rule fits the evidence?
          </h1>
          <div className="mt-5 grid gap-2.5">
            {choices.map((r) => (
              <button
                key={r.id}
                className="option-btn"
                disabled={!!guessStatus || ruledOut.includes(r.id)}
                onClick={() => submitGuess(r.id)}
              >
                <strong>{r.name}{ruledOut.includes(r.id) && ' · Ruled out'}</strong>
                <div className="mt-0.5 text-sm font-normal text-white/80">{r.desc}</div>
              </button>
            ))}
          </div>
          {!guessStatus && <button className="btn-secondary mt-4" onClick={() => setPhase('play')}>Review evidence</button>}
          {guessStatus && <div role="status" className="mt-4 text-sm font-bold text-white/85">{guessStatus}</div>}
        </div>
        <button className="btn-danger mt-4" onClick={quit}>End game</button>
      </div>
    );
  }

  if (phase === 'result') {
    return <LocalResults players={players} scores={scores} title="Rules discovered" onReplay={() => setPhase('setup')} />;
  }

  return (
    <div className="mx-auto mt-4 flex w-full max-w-xl flex-col gap-4">
      <LocalProgress step={round} total={rounds} title="Round" detail={`${players[current]}'s turn`} />

      <LocalScores players={players} scores={scores} active={current} />

      <div className="glass flex flex-col items-center gap-4 p-6 text-center">
        <div className="pill capitalize">{rule?.kind} rule</div>
        <div className="text-xl font-black tracking-tight sm:text-2xl">Discover the hidden rule</div>
        <form className="flex w-full max-w-sm flex-col gap-2" onSubmit={testExample}>
          <input
            className="input"
            autoComplete="off"
            aria-label="Example to test against the rule"
            maxLength={30}
            placeholder={rule?.kind === 'number' ? 'Enter a whole number' : 'Enter a word using A–Z'}
            value={input}
            disabled={busy}
            onChange={(e) => { setInput(e.target.value); setStatus(''); }}
          />
          <button type="submit" className="btn-secondary !py-3" disabled={busy}>Test example</button>
        </form>
        <button className="btn !py-3 w-full max-w-sm" disabled={busy} onClick={openGuess}>
          💡 Guess the rule
        </button>
        {status && <div role="status" className="text-sm font-bold text-white/80">{status}</div>}
      </div>

      <div className="glass p-5">
        <h2 className="text-lg font-black">Evidence</h2>
        <div className="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto">
          {evidence.map((e, i) => (
            <div key={i} className="glass-sm flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <span className="font-bold">{e.value}</span>
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className={`font-black ${e.accepted ? 'text-emerald-300' : 'text-red-300'}`}>
                  {e.accepted ? 'Accepted' : 'Rejected'}
                </span>
                {e.system && <span className="pill !px-2.5 !py-1 !text-[11px]">starter clue</span>}
              </span>
            </div>
          ))}
        </div>
      </div>

      <button className="btn-danger" onClick={quit}>End game</button>
    </div>
  );
}
