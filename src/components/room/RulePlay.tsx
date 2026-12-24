'use client';
import { useState } from 'react';
import { priorRuleExample } from '@/lib/round-rules';
import type { RoomBundle } from './RoomClient';
import { useRoundAction } from './useRoundAction';

/** Rule Discoverer — test examples or identify the hidden rule. */
export default function RulePlay({ room, userId, refresh }: RoomBundle) {
  const { busy, error, send, setError } = useRoundAction({ room, refresh });
  const [input, setInput] = useState('');
  const [explain, setExplain] = useState(false);

  const state = room.round_state ?? {};
  const evidence: { value: string; accepted: boolean; system: boolean; by?: string }[] =
    state.evidence ?? [];
  const choices: { id: string; name: string; desc: string }[] = state.choices ?? [];
  const isMyTurn = room.turn_player_id === userId;
  const previous = priorRuleExample(state.kind, evidence, input);

  async function act(body: Record<string, unknown>) {
    if (await send('rule', body)) setInput('');
  }

  return (
    <div className="flex flex-col gap-3">
      {state.lastResult && (
        <div className="glass-sm p-4 text-center text-sm font-bold text-white/85">
          {state.lastResult.name} identified “{state.lastResult.ruleName}” (+{state.lastResult.points}) 🎉
        </div>
      )}
      {state.lastGuess && (
        <div className="glass-sm p-4 text-center text-sm font-bold text-amber-300">
          {state.lastGuess.name} guessed “{state.lastGuess.ruleName}” — wrong rule{state.lastGuess.lostPoint ? ' (−1)' : ''}.
        </div>
      )}

      <section className="glass p-4" aria-label="Evidence">
        <h2 className="text-lg font-bold capitalize">{state.kind} evidence</h2>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {[true, false].map(accepted => (
            <div key={String(accepted)} className="rule-clues" data-accepted={accepted}>
              <h3 className={`text-sm font-bold ${accepted ? 'text-emerald-300' : 'text-red-300'}`}>
                <span aria-hidden="true">{accepted ? '✓' : '×'} </span>{accepted ? 'Accepted' : 'Rejected'}
              </h3>
              <ul className="mt-2 flex max-h-40 flex-wrap gap-1 overflow-y-auto">
                {evidence.filter(item => item.accepted === accepted).reverse().map((item, i) => (
                  <li key={i} className="rounded-md bg-white/10 px-2 py-1 text-sm" title={item.by ?? 'Starter clue'}>
                    {item.value}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <details className="glass p-4">
        <summary className="cursor-pointer font-bold">Test an example · uses a turn</summary>
        <form
          className="mx-auto mt-3 flex w-full max-w-sm flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim() && !previous) act({ test: input });
          }}
        >
          <label htmlFor="rule-example" className="text-left text-sm font-semibold">{state.kind === 'number' ? 'Test a number' : 'Test a word'}</label>
          <input
            id="rule-example"
            aria-describedby="rule-test-help"
            className="input"
            autoComplete="off"
            maxLength={30}
            placeholder={state.kind === 'number' ? 'Enter a whole number' : 'Enter one word, A–Z'}
            value={input}
            disabled={!isMyTurn || busy}
            onChange={(e) => { setInput(e.target.value); setError(''); }}
          />
          {previous && <p role="status" className="text-sm">Already {previous.accepted ? 'accepted' : 'rejected'}. Try a new example.</p>}
          <button type="submit" className="btn-secondary !py-3" disabled={!isMyTurn || busy || !input.trim() || !!previous}>
            Test example
          </button>
        </form>
        <p id="rule-test-help" className="text-sm text-white/65">Test a new clue or make a guess below.</p>
      </details>
      {error && <div role="alert" className="text-sm font-bold text-red-300">{error}</div>}

      <div className="glass p-4">
        <h2 className="text-lg font-black">Identify the rule · +5 / −1</h2>
        {!isMyTurn && <p className="mt-1 text-sm text-white/75">Study these clues while you wait for your turn.</p>}
        <button type="button" className="rule-guide" aria-expanded={explain} aria-controls="rule-options"
          onClick={() => setExplain(!explain)}>{explain ? 'Hide explanations −' : 'Show explanations +'}</button>
        <div className="rule-options grid grid-cols-2 gap-2" id="rule-options" data-expanded={explain}>
          {choices.map((c) => (
            <button
              key={c.id}
              className={state.ruledOut?.includes(c.id) ? 'option-btn opacity-50' : 'option-btn'}
              disabled={!isMyTurn || busy || state.ruledOut?.includes(c.id)}
              onClick={() => act({ guessId: c.id })}
            >
              <strong>{c.name}{state.ruledOut?.includes(c.id) && ' · Ruled out'}</strong>
              {explain && <div className="mt-0.5 text-sm font-normal text-white/75">{c.desc}</div>}
            </button>
          ))}
        </div>
      </div>

    </div>
  );
}
