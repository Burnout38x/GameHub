'use client';
import { AFTER_DARK_NOTICE, RETIRED_AFTER_DARK } from '@/lib/game-visibility';
import Link from 'next/link';
import RoomHeading from './RoomHeading';
import styles from './RoomWelcome.module.css';
import { roomLength, roomInstructions } from '@/lib/room-settings';
import LiveLobbyInfo from '@/components/live/LiveLobbyInfo';
import { isLiveType, isUntimedPairGame } from '@/lib/live/types';
import { useState } from 'react';
import type { RoomBundle } from './RoomClient';
import { callRoomApi } from '@/lib/room-api';
import LeaveButton from './LeaveButton';
import RoomFriendsInvite from '@/components/social/RoomFriendsInvite';
import { TRUTH_OR_DARE_VIBES } from '@/lib/truth-or-dare';
import { chainTurnCount, isTurnBased, minimumRoomPlayers, roomCapacity, ruleRoundCount, spotlightEligible } from '@/lib/game-utils';
import { BATTLE_DIFFICULTY_LABELS } from '@/lib/fortress/rooms';

export default function Lobby(props: RoomBundle & { code: string; inRoom: boolean }) {
  const { room, game, players, userId, code, inRoom, refresh } = props;
  const isHost = room.host_id === userId;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const [manualCopy, setManualCopy] = useState('');
  if (game.slug === RETIRED_AFTER_DARK) {
    return (
      <section className="glass mx-auto grid max-w-lg gap-4 p-6">
        <h1 className="text-2xl font-bold">This room has been retired</h1>
        <p>{AFTER_DARK_NOTICE}</p>
        <Link className="btn" href="/rooms/new?game=truth-or-dare">Set up Truth or Dare</Link>
        <Link className="btn-secondary" href="/games">Back to games</Link>
        {inRoom && <LeaveButton code={code} status={room.status} isHost={isHost} />}
      </section>
    );
  }
  const isPredict = game.type === 'predict';
  const isBattle = game.type === 'battle';
  const live = isLiveType(game.type) ? game.type : null;
  const minimum = minimumRoomPlayers(game.type, game.slug);
  const needsPartner = minimum > 1;
  const capacity = roomCapacity(game.type, game.slug, room.seat_limit);
  const canInvite = inRoom && players.length < capacity;
  const canStart = players.length >= minimum && players.length <= capacity;
  const rounds = game.type === 'chain' ? chainTurnCount(room.total_rounds, players.length)
    : game.type === 'rule' ? ruleRoundCount(room.total_rounds, players.length) : room.total_rounds;
  const deckLimited = game.type === 'quiz' || game.type === 'prompt' || game.type === 'predict';
  const equalTurns = deckLimited && isTurnBased(game.slug, game.type, room.mode);
  const length = roomLength(game, rounds);
  const lengthLabel = equalTurns ? `${length} planned` : deckLimited ? `Up to ${length}` : length;

  function playerHint() {
    if (!inRoom) return players.length >= capacity ? 'All seats are taken. Try a different room.' : 'Join to play when the host starts.';
    if (isBattle) return room.mode === 'coop' ? 'Exactly two players, side by side against the Machine.' : 'Exactly two players. May the best fortress win.';
    if (isPredict) return game.config?.freeText ? 'Both players answer privately before comparing memories.' : 'Exactly two players. You’ll take turns answering and predicting.';
    if (capacity > 2 && game.type === 'duet') return canStart
      ? players.length === capacity ? 'All seats are taken.' : 'Ready to start. More players can join until the host starts.'
      : `Invite at least one more player. Up to ${capacity} can play.`;
    if (game.type === 'lagoon' || game.type === 'racing' || isUntimedPairGame(game.type)) return canStart ? 'Both players are here.' : 'Exactly two players. Invite your partner to join.';
    if (game.type === 'whot') return 'Two to four players around the table.';
    if (needsPartner) return 'At least two players are needed to start.';
    return isHost ? 'Invite your group or start a solo game.' : 'Play together on your own devices.';
  }

  async function act(action: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await callRoomApi(code, action);
      await refresh();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function copyCode(link = false) {
    const value = link ? new URL('/room/' + code, window.location.origin).href : code;
    setManualCopy('');
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage(link ? 'Invite link copied.' : 'Room code copied.');
    } catch {
      setCopyMessage(`Select the ${link ? 'link' : 'code'} below to copy it manually.`);
      setManualCopy(value);
    }
  }

  return (
    <div className={`lobby-layout ${styles.lobby}`} data-joined={inRoom}>
      <section className={styles.brief} aria-labelledby="lobby-title">
        <RoomHeading id="lobby-title" game={game} caption={`${room.is_public ? 'Public' : 'Private'} lobby${canInvite ? '' : ' · ' + code}`} />
        <div className={`lobby-rules ${styles.rules}`} aria-label="Game rules and settings">
        {!live && !isBattle && game.type !== 'market' && <p className="setup-guide">{roomInstructions(game)}</p>}
        {deckLimited && <p className="mt-2 text-sm text-white/75">
          {equalTurns ? 'The count adjusts for equal turns and the available cards.' : 'The game may be shorter if the deck runs out.'}
          {game.type === 'quiz' && ' Repeated and incomplete cards are skipped.'}
        </p>}
        {game.type === 'market' && <div className="glass-sm mt-4 p-4 text-left">
          <h2 className="font-bold">Your goal: finish with the most prosperity</h2>
          <p className="mt-2 text-sm text-white/70">Buy businesses, build district sets and fulfill shared contracts before your rivals. Trade to complete a set or secure supplies. Everyone gets ten turns; equal final scores share the win.</p>
          <p className="mt-2 text-xs text-white/60">Each turn: choose a route, take one business action, then trade or finish. First player rotates each round. Nobody is eliminated.</p>
        </div>}
        {isBattle && <div className="glass-sm mt-4 p-4 text-left">
          <h2 className="font-bold">{room.mode === 'coop' ? 'Team up and topple the Machine' : 'Smash your rival’s keep'}</h2>
          <p className="mt-2 text-sm text-white/70">{room.mode === 'coop' ? 'The first design either teammate locks in becomes your shared fortress. Split the cost and take turns shooting. The Machine fires after each of you.' : 'Each of you builds a fortress from timber, stone and steel in secret, then you take turns launching at each other.'} Drag back to aim, let go to fire, and knock out the enemy King and Knights.</p>
          <p className="mt-2 text-xs text-white/60">45 seconds a turn and 10 shots each. Gold buys ammo. Elixir builds up for Barrages and Titan Boulders. {room.mode === 'coop' ? 'Leaving ends the battle for both teammates without a result.' : 'Leaving a duel after both sides have fired counts as a loss and gives you zero points.'}</p>
          <Link href="/play/fortress-feud" className="mt-3 inline-block text-sm font-bold text-indigo-200">Practice against the Machine first →</Link>
        </div>}
        {game.type === 'rule' && <p className="mt-2 text-sm text-white/75">
          {canStart
            ? `Each player opens ${rounds / players.length} ${rounds === players.length ? 'rule' : 'rules'}.`
            : 'The count rounds up so everyone goes first equally often.'}
          {rounds !== room.total_rounds && ` Adjusted from ${room.total_rounds} to ${rounds} rules.`}
        </p>}
        {game.type === 'chain' && <p className="mt-2 text-sm text-white/75">
          {canStart
            ? `${rounds / players.length} ${rounds === players.length ? 'turn' : 'turns'} each with ${players.length} players.`
            : 'The count adjusts for equal turns when players join.'}
          {rounds !== room.total_rounds && ` Adjusted from ${room.total_rounds} turns.`}
        </p>}
        {live && <LiveLobbyInfo slug={game.slug} type={live} room={room} />}
        {!live && <div className="mt-4 flex flex-wrap gap-2 text-xs">
          {isBattle ? <span className="pill">{room.mode === 'coop' ? `🤝 Co-op vs Machine · ${BATTLE_DIFFICULTY_LABELS[room.difficulty].split(' — ')[0]}` : '⚔️ 1v1 Duel'}</span> : <span className="pill">{lengthLabel}</span>}
          {game.type === 'memory' && <span className="pill">{room.round_state?.theme ?? 'Random theme'}</span>}
          {game.type === 'prompt' && !game.config?.pickTruthOrDare && <span className="pill">{room.difficulty} difficulty</span>}
          {!!game.config?.timerSeconds && <span className="pill">{game.config.timerSeconds}s challenge</span>}
          {game.config?.pickTruthOrDare && <span className="pill">{TRUTH_OR_DARE_VIBES[room.difficulty]?.short ?? 'Classic'}</span>}
          <span className="pill">{room.is_public ? 'Public room' : 'Private room'}</span>
          {spotlightEligible(game.slug, game.type) && <span className="pill">{room.mode === 'spotlight' ? 'Spotlight mode' : 'Classic mode'}</span>}
          {game.type === 'guess' && <span className="pill">{room.difficulty === 'hard' ? 'Hard · Private guesses' : 'Easy · Shared guesses'}</span>}
          {['quiz', 'code'].includes(game.type) && <span className="pill">{game.type === 'code' ? `Code length: ${room.difficulty === 'easy' ? 4 : room.difficulty === 'hard' ? 6 : 5} digits` : `${room.difficulty} difficulty`}</span>}
          {['quiz', 'chain'].includes(game.type) && <span className="pill">{room.answer_seconds ? `${room.answer_seconds}s timer` : 'No timer'}</span>}
        </div>}
        </div>
      </section>
      <div className={styles.actions}>
        {canInvite && <section className={styles.ticket} aria-label="Invite players">
          <h2>Room code</h2>
          <div className={styles.copy}>
            <button type="button" onClick={() => copyCode()} aria-label={`Copy room code ${code}`}>{code}</button>
            <button type="button" onClick={() => copyCode(true)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M9.5 14.5l5-5M7 10l-2.5 2.5a5 5 0 0 0 7 7L14 17M17 14l2.5-2.5a5 5 0 0 0-7-7L10 7" />
              </svg>
              Copy invite link
            </button>
          </div>
          <p role="status">{copyMessage || 'Tap the code to copy it.'}</p>
          {manualCopy && <input aria-label="Invitation to copy" readOnly value={manualCopy} onFocus={event => event.target.select()} />}
        </section>}
      <section className={`glass ${styles.roster}`} aria-labelledby="players-title" aria-busy={busy}>
        <div className={styles.seats}>
          <h2 id="players-title" aria-live="polite">Players <span>{players.length}/{capacity}</span></h2>
          <div aria-hidden="true">
            {Array.from({ length: capacity }, (_, index) => <span key={index} data-occupied={index < players.length} />)}
          </div>
        </div>
        <p className="mt-1 text-sm text-white/75">{playerHint()}</p>
        {players.length === 0 && <p role="status" className="mt-4 text-sm text-white/65">No players have joined yet.</p>}
        <ul className={styles.players}>
          {players.map((p) => (
            <li key={p.id} className="lobby-member">
              <span aria-hidden="true">{Array.from(p.display_name)[0]?.toUpperCase()}</span>
              <div className="min-w-0">
                <span className="break-words font-bold">{p.display_name}</span>
                <p className="text-xs text-white/60">{p.profile_id === room.host_id ? 'Host' : 'Player'}{p.profile_id === userId ? ' · You' : ''}</p>
              </div>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="mt-3 text-sm font-bold text-red-300">{error}</p>}
        <div className={styles.start}>
          {!inRoom && (
            <button className="btn" disabled={busy || players.length >= capacity} onClick={() => act('join')}>
              {busy ? 'Joining…' : players.length >= capacity ? 'Room is full' : 'Join this room'}
            </button>
          )}
          {isHost && inRoom && (
            <button className="btn" disabled={busy || !canStart} onClick={() => act('start')}>
              {busy ? 'Starting…' : !canStart ? 'Waiting for a second player' : players.length === 1 ? 'Start solo game' : `Start with ${players.length} players`}
            </button>
          )}
          {!isHost && inRoom && <p role="status" className="text-center text-sm text-white/65">You’re in! Waiting for the host to start…</p>}
          {!inRoom && <Link href="/rooms" className="btn-secondary">Back to rooms</Link>}
          {inRoom && <LeaveButton code={code} status={room.status} isHost={isHost} />}
        </div>
      </section>
      {canInvite && <RoomFriendsInvite code={code} />}
      </div>
    </div>
  );
}
