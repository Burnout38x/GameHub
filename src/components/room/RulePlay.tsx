'use client';
import { useState } from 'react';
import type { RoomBundle } from './RoomClient';
import { useRoundAction } from './useRoundAction';

/** Rule Discoverer — test examples or identify the hidden rule. */
export default function RulePlay({ room, players, userId, refresh }: RoomBundle) {
  const { busy, error, send, setError } = useRoundAction({ room, refresh });
  const [input, setInput] = useState('');

  const state = room.round_state ?? {};
  const evidence: { value: string; accepted: boolean; system: boolean; by?: string }[] =
    state.evidence ?? [];
  const choices: { id: string; name: string; desc: string }[] = state.choices ?? [];
  const isMyTurn = room.turn_player_id === userId;
  const turnPlayer = players.find((p) => p.profile_id === room.turn_player_id);

  async function act(body: Record<string, unknown>) {
    if (await send('rule', body)) setInput('');
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="pill">
          {isMyTurn ? '🎯 Your turn — test or guess' : `${turnPlayer?.display_name ?? '…'}'s turn`}
        </div>
        <div className="pill capitalize">
          🧩 {state.kind} rule
        </div>
      </div>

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
        <h2 className="text-lg font-bold">Evidence</h2>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {[true, false].map(accepted => (
            <div key={String(accepted)} className="min-w-0">
              <h3 className={`text-sm font-bold ${accepted ? 'text-emerald-300' : 'text-red-300'}`}>
                {accepted ? 'Accepted' : 'Rejected'}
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

      <div className="glass flex flex-col items-center gap-3 p-4 text-center">
        <form
          className="flex w-full max-w-sm flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim()) act({ test: input });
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
          <button type="submit" className="btn-secondary !py-3" disabled={!isMyTurn || busy || !input.trim()}>
            Test example
          </button>
        </form>
        <p id="rule-test-help" className="text-sm text-white/65">An example uses your turn. Use the evidence to identify the rule below.</p>
        {error && <div role="alert" className="text-sm font-bold text-red-300">{error}</div>}
      </div>

      <div className="glass p-5">
        <h2 className="text-lg font-black">💡 Or identify the rule (+5, wrong −1)</h2>
        <div className="mt-3 grid gap-2">
          {choices.map((c) => (
            <button
              key={c.id}
              className={state.ruledOut?.includes(c.id) ? 'option-btn opacity-50' : 'option-btn'}
              disabled={!isMyTurn || busy || state.ruledOut?.includes(c.id)}
              onClick={() => act({ guessId: c.id })}
            >
              <strong>{c.name}{state.ruledOut?.includes(c.id) && ' · Ruled out'}</strong>
              <div className="mt-0.5 text-sm font-normal text-white/60">{c.desc}</div>
            </button>
          ))}
        </div>
      </div>

    </div>
  );
}
