'use client';
import { useState } from 'react';
import { chainLink } from '@/lib/server/multiplayer-rules';
import { normalize, isAssociationWord } from '@/lib/local-games/logic';
import type { RoomBundle } from './RoomClient';
import { useRoundAction, useRoundDeadline } from './useRoundAction';

/** Word Association Chain — keep the chain alive; weak links go to a vote. */
export default function ChainPlay({ room, players, userId, refresh, clockOffset }: RoomBundle) {
  const { busy, error, send, setError } = useRoundAction({ room, refresh });
  const [word, setWord] = useState('');

  const state = room.round_state ?? {};
  const chain: { word: string; by: string | null; name: string | null }[] = state.chain ?? [];
  const challenge = state.challenge ?? null;
  const isMyTurn = room.turn_player_id === userId;
  const turnPlayer = players.find((p) => p.profile_id === room.turn_player_id);
  const lastWord = chain[chain.length - 1];

  // Countdown to the server deadline (timed rooms only, paused during votes).
  const deadline = room.answer_seconds && !challenge && !state.finalReview ? state.deadline : null;
  const { seconds: secondsLeft, retrying } = useRoundDeadline({ room, refresh, clockOffset }, deadline, 'chain');
  const canSubmit = isMyTurn && secondsLeft !== 0 && !busy;

  const warning = !word.trim() ? null
    : !isAssociationWord(word) ? 'Enter one word using letters.'
      : chain.some(entry => normalize(entry.word) === normalize(word)) ? 'Already in the chain. Choose another word.'
        : lastWord && state.rejectedLinks?.includes(chainLink(lastWord.word, word)) ? 'This link was voted out. Try another.' : null;

  async function act(body: Record<string, unknown>) {
    if (await send('chain', body)) setWord('');
  }

  const canChallenge =
    isMyTurn && secondsLeft !== 0 && !state.skipped && !challenge && state.challengedTurn !== state.turnIndex &&
    players.length >= 3 && chain.length >= 2 && lastWord?.by !== userId && players.some(p => p.profile_id === lastWord?.by);

  if (challenge) {
    const involved = userId === challenge.submitterId || userId === challenge.challengerId;
    const voted = !!challenge.votes?.[userId];
    return (
      <div className="flex flex-col gap-3">
        <div className="glass p-7 text-center">
          <div className="text-5xl">⚖️</div>
          <div className="pill mx-auto mt-3">Challenge vote</div>
          <h2 className="mt-3 text-xl font-black tracking-tight">
            Is “{challenge.word}” a reasonable association with “{challenge.prev}”?
          </h2>
          <p className="mt-2 text-sm text-white/60">
            {challenge.challengerName} challenged {challenge.submitterName}&apos;s word.
          </p>
          <p className="mt-2 text-sm font-bold" role="status">
            {Object.keys(challenge.votes ?? {}).length} of {players.length - 2} votes in. A tie keeps the word.
          </p>
          {involved ? (
            <div className="glass-sm mt-5 p-4 text-sm text-white/70">
              You&apos;re involved — the other players are voting…
            </div>
          ) : voted ? (
            <div className="glass-sm mt-5 p-4 text-sm text-white/70">Vote cast ✔ Waiting for the rest…</div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                className="option-btn !border-emerald-400/50 text-center"
                disabled={busy}
                onClick={() => act({ vote: 'strong' })}
              >
                💪 Strong connection
              </button>
              <button
                className="option-btn !border-red-400/50 text-center"
                disabled={busy}
                onClick={() => act({ vote: 'weak' })}
              >
                🥴 Weak connection
              </button>
            </div>
          )}
          {error && <p role="alert" className="mt-3 text-sm font-bold text-red-300">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {retrying && <p role="status" className="text-sm text-amber-200">Connection interrupted. Retrying the turn timer…</p>}
      {state.skipped && <p role="status" className="text-sm text-white/70">The previous turn timed out. Continue from the last word.</p>}
      {state.lastChallenge && (
        <div className="glass-sm p-4 text-center text-sm font-bold text-white/85">
          {state.lastChallenge.succeeded
            ? `Challenge succeeded — “${state.lastChallenge.word}” was removed.`
            : `Challenge failed — “${state.lastChallenge.word}” stays.`}
          {state.lastChallenge.submitterName && <p className="mt-1 text-white/75">
            {state.lastChallenge.succeeded ? state.lastChallenge.challengerName : state.lastChallenge.submitterName} +1
            {state.lastChallenge.lostPoint && ` · ${state.lastChallenge.succeeded ? state.lastChallenge.submitterName : state.lastChallenge.challengerName} −1`}
          </p>}
        </div>
      )}

      <div className="glass flex flex-col items-center gap-4 p-6 text-center">
        <div className="chain-timing">
          <span>{state.finalReview ? 'Final review' : lastWord?.name ? `${lastWord.name}’s word` : 'Starting word'}</span>
          {secondsLeft !== null && (
            <strong role="timer" data-urgent={secondsLeft <= 4}>
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="10" cy="11" r="7"/><path d="M10 7v4l3 2M7 1h6M10 1v3"/>
              </svg>
              {secondsLeft}s
            </strong>
          )}
        </div>
        <div className="chain-head">{lastWord?.word}</div>
        {state.finalReview ? <div className="w-full"><p className="text-sm text-white/70">Last word! {isMyTurn ? (canChallenge ? "Accept this link or challenge it before the results." : "Accept this link to see the results.") : `Waiting for ${turnPlayer?.display_name ?? "the next player"} to review the final link.`}</p>{isMyTurn && <button className="btn mt-4" disabled={busy} onClick={() => act({ accept: true })}>Accept & see results</button>}</div> : <form
          className="flex w-full max-w-sm flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit && !warning && word.trim()) act({ word });
          }}
        >
          <input
            className="input"
            aria-label="Your connected word"
            maxLength={28}
            autoComplete="off"
            placeholder="Type a connected word"
            value={word}
            disabled={!canSubmit}
            onChange={(e) => { setWord(e.target.value); setError(''); }}
          />
          {warning && <p role="status" className="text-sm font-bold text-amber-200">{warning}</p>}
          <button type="submit" className="btn !py-3" disabled={!canSubmit || !!warning || !word.trim()}>
            Submit word (+1)
          </button>
        </form>}
        {!state.finalReview && <p className="text-sm text-white/70">Use one new word.{room.answer_seconds ? ' A timeout costs 1 point.' : ''}{players.length < 3 ? ' Challenges need 3 players.' : ''}</p>}
        {canChallenge && (
          <button className="btn-danger !w-auto px-4 !py-2 text-sm" disabled={busy} onClick={() => act({ challenge: true })}>
            ⚖️ Challenge “{lastWord?.word}” instead
          </button>
        )}
        {error && <div role="alert" className="text-sm font-bold text-red-300">{error}</div>}
      </div>

      <div className="glass p-5">
        <h2 className="text-lg font-black">Chain ({chain.length})</h2>
        <div className="chain-links mt-3 flex flex-wrap gap-2">
          {chain.map((c, i) => (
            <span key={`${c.word}-${i}`} className="pill !py-1.5" title={c.name ?? 'starter'}>
              {c.word}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
