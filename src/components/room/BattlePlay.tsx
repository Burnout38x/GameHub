'use client';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { RoomBundle } from './RoomClient';
import EndScreen from './EndScreen';
import { callRoomApi } from '@/lib/room-api';
import { START_GOLD } from '@/lib/fortress/content';
import { DEFAULT_DESIGN, designCost } from '@/lib/fortress/design';
import { activePlayer, type MatchState } from '@/lib/fortress/match';
import { parseOnlineSiege, seatPlayer, type PublicSiege } from '@/lib/fortress/online';
import type { Side } from '@/lib/fortress/world';
import BuildScreen from '@/components/fortress/BuildScreen';
import SiegeBattle from '@/components/fortress/SiegeBattle';
import { themeFor } from '@/components/fortress/theme';
import { useOnlineSiege } from '@/components/fortress/useOnlineSiege';

/** Live Fortress Feud siege inside a room: build together, then trade shots. */
export default function BattlePlay(props: RoomBundle) {
  // The siege's identity is fixed at start; live state arrives through the battle poll.
  const [siege] = useState(() => parseOnlineSiege(props.room.round_state) as PublicSiege | null);
  const { code } = props.room;
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const quit = useCallback(async () => {
    const warning = !siege ? 'Leave this battle and return to the games list?' : siege.mode === 'coop' ? 'Leave and end this co-op battle for both of you? No result will be recorded.' : 'Leave now? Walking out of a duel counts as a loss once both sides have fired.';
    if (leaving || !window.confirm(warning)) return;
    setLeaving(true);
    setLeaveError(null);
    try {
      await callRoomApi(code, 'leave');
      router.push('/games');
    } catch (cause) {
      setLeaveError(cause instanceof Error ? cause.message : 'Could not leave. Try again.');
      setLeaving(false);
    }
  }, [siege, leaving, code, router]);

  const leaveButton = <div>
    <button className="btn-danger !w-auto !px-4 !py-2 !text-sm" type="button" disabled={leaving} onClick={quit}>
      {leaving ? 'Leaving…' : 'Leave battle'}
    </button>
    {leaveError && <p role="alert" className="mt-2 text-sm text-red-200">{leaveError}</p>}
  </div>;
  if (!siege) return <section className="glass mx-auto max-w-xl p-6 text-center">
    <p role="alert" className="mb-4">This battle could not be loaded. Leave the room and start a new one.</p>
    {leaveButton}
  </section>;
  return <OnlineSiegeView {...props} initial={siege} exit={{ quit, leaving, leaveError, leaveButton }} />;
}

interface BattleExit {
  quit: () => void;
  leaving: boolean;
  leaveError: string | null;
  leaveButton: ReactNode;
}

function OnlineSiegeView({ exit, initial, ...props }: RoomBundle & { initial: PublicSiege; exit: BattleExit }) {
  const { room, players, userId } = props;
  const { quit, leaving, leaveError, leaveButton } = exit;
  const driver = useOnlineSiege(room.code, initial, room.status);
  const { siege } = driver;
  const seat = siege.players.indexOf(userId);
  const coop = siege.mode === 'coop';
  const nameOf = useCallback((seatIndex: number) => {
    const id = siege.players[seatIndex];
    return id === userId ? 'You' : players.find(player => player.profile_id === id)?.display_name ?? `Player ${seatIndex + 1}`;
  }, [players, siege.players, userId]);
  const mySide: Side = coop ? 0 : (seat === 1 ? 1 : 0);

  const named = useCallback((match: MatchState | null): MatchState | null => match && {
    ...match,
    players: match.players.map((player, index) => ({ ...player, name: player.ai ? 'The Machine' : nameOf(coop && index === 2 ? 1 : index) })),
  }, [coop, nameOf]);
  const shown = useMemo(() => named(driver.shown ?? siege.match), [named, driver.shown, siege.match]);
  const playback = useMemo(() => driver.playback && { ...driver.playback, after: named(driver.playback.after)! }, [driver.playback, named]);

  // Wait for the final shot to land on this phone before showing the results.
  const finalTurn = Math.max(siege.replayTurn, parseOnlineSiege(room.round_state)?.replayTurn ?? -1);
  if ((room.status === 'finished' || driver.status === 'finished') && !driver.playback && driver.seen >= finalTurn) {
    // The battle poll can finish before the room snapshot contains the credits.
    if (room.status !== 'finished') return <p role="status" className="glass p-4 text-center">Updating final scores…</p>;
    return <><BattleResultBanner room={room} players={players} /><EndScreen {...props} /></>;
  }

  if (siege.stage === 'build' || !shown) {
    const slot = coop ? 0 : seat;
    const built = Boolean(siege.built?.[slot]);
    const secondsLeft = Math.max(0, Math.ceil((siege.deadline - driver.serverNow) / 1000));
    if (built) {
      return (
        <section className="glass mx-auto max-w-xl p-6 text-center" role="status">
          <div className="text-4xl" aria-hidden="true">🏗️</div>
          <h1 className="mt-2 text-2xl font-black">Fortress ready</h1>
          <p className="mt-2 text-white/70">Waiting for {nameOf(seat === 0 ? 1 : 0)} to finish building. The battle starts automatically in about {secondsLeft}s.</p>
          <div className="mt-4">{leaveButton}</div>
        </section>
      );
    }
    return (
      <BuildScreen
        title={coop ? 'Build your shared fortress' : `Build your fortress vs ${nameOf(seat === 0 ? 1 : 0)}`}
        budget={START_GOLD}
        coopSeat={coop ? (seat === 1 ? 1 : 0) : undefined}
        initial={DEFAULT_DESIGN}
        buildControls={<div className="flex flex-wrap items-center justify-between gap-2">
          <strong role="timer" className="text-sm tabular-nums">⏱ {secondsLeft}s left to build</strong>
          {leaveButton}
        </div>}
        confirmLabel={coop ? '🔒 Lock in our fortress' : '🔒 Lock in my fortress'}
        busy={driver.busy || leaving || secondsLeft === 0}
        onConfirm={design => { if (designCost(design) <= START_GOLD) driver.submitDesign(design); }}
        note={<>
          <p className="glass-sm p-3 text-sm text-white/75">If time runs out, you get the standard keep. {coop ? `You and ${nameOf(seat === 0 ? 1 : 0)} share one fortress: whoever locks in first builds it, and you split the cost.` : 'Your opponent can’t see your design until the battle starts.'}</p>
          {driver.error && <p role="alert" className="text-sm text-red-200">{driver.error}</p>}
        </>}
      />
    );
  }

  const shooter = activePlayer(shown);
  const myPlayer = seatPlayer(siege, seat);
  const waiting = shooter.ai ? '🤖 The Machine is lining up a shot…' : `Waiting for ${shooter.name}…`;
  const sideNames: [string, string] = coop ? ['Your team', '🤖 The Machine'] : [nameOf(0), nameOf(1)];
  return (
    <SiegeBattle
      match={shown}
      playback={playback}
      onPlaybackDone={driver.done}
      mine={seat >= 0 ? [myPlayer] : []}
      viewSide={mySide}
      sideNames={sideNames}
      theme={themeFor(shown.setup, siege.seed)}
      waiting={waiting}
      deadline={shooter.ai || shown.result ? null : siege.deadline}
      clockOffset={driver.clockOffset}
      busy={driver.busy || leaving}
      rush={driver.rushing}
      error={leaveError ?? driver.error}
      onAction={driver.order}
      onQuit={() => void quit()}
      quitLabel={coop ? 'Leave battle' : 'Forfeit'}
    />
  );
}

const REASONS = {
  royals: 'One fortress lost all its royals.',
  shots: 'All shots used. The stronger fortress wins.',
  forfeit: 'A commander left the battlefield.',
} as const;

/** Short battle report shown above the regular end screen. */
export function BattleResultBanner({ room, players }: Pick<RoomBundle, 'room' | 'players'>) {
  const siege = parseOnlineSiege(room.round_state);
  const result = siege?.result;
  if (!siege || !result) return null;
  const coop = siege.mode === 'coop';
  const reason = result.winner === null
    ? result.reason === 'royals' ? 'Both fortresses lost all their royals.' : 'All shots used. Both fortresses have equal strength.'
    : REASONS[result.reason];
  const nameOf = (seat: number) => players.find(player => player.profile_id === siege.players[seat])?.display_name ?? (seat === 0 ? 'Host' : 'Challenger');
  return (
    <section className="glass-sm mx-auto mt-6 w-full max-w-xl p-4 text-center" aria-label="Battle report">
      <p className="eyebrow">🏰 Fortress strength</p>
      <p className="mt-1 font-bold">{reason}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="glass-sm p-2 [overflow-wrap:anywhere]"><span className="block text-xs text-white/60">{coop ? 'Your team’s fortress' : `${nameOf(0)}’s fortress`}</span><strong>{result.score[0]}{result.winner === 0 ? ' · 🏆' : ''}</strong></div>
        <div className="glass-sm p-2 [overflow-wrap:anywhere]"><span className="block text-xs text-white/60">{coop ? 'The Machine’s fortress' : `${nameOf(1)}’s fortress`}</span><strong>{result.score[1]}{result.winner === 1 ? ' · 🏆' : ''}</strong></div>
      </div>
    </section>
  );
}
