'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { gameCover } from '@/lib/game-library';
import './PlayStage.css';
import dynamic from 'next/dynamic';
import type { Game, Prompt, Room, RoomPlayer, RoundAnswer } from '@/lib/types';
import Lobby from './Lobby';
import EndScreen from './EndScreen';
import QuizPlay from './QuizPlay';
import PromptPlay from './PromptPlay';
import MemoryPlay from './MemoryPlay';
import GuessPlay from './GuessPlay';
import PredictPlay from './PredictPlay';
import CodePlay from './CodePlay';
import RulePlay from './RulePlay';
import ChainPlay from './ChainPlay';
import Scoreboard from './Scoreboard';
import LeaveButton from './LeaveButton';
import { isLiveType, isUntimedPairGame } from '@/lib/live/types';

function LoadingGame() {
  return <p className="glass p-6 text-center" role="status">Loading game…</p>;
}

const MarketPlay = dynamic(() => import('./MarketPlay'), { loading: LoadingGame });
const BattlePlay = dynamic(() => import('./BattlePlay'), { loading: LoadingGame });
const BattleResultBanner = dynamic(() => import('./BattlePlay').then(m => m.BattleResultBanner), { loading: LoadingGame });
const LivePlay = dynamic(() => import('@/components/live/LivePlay'), { loading: LoadingGame });
const LiveResults = dynamic(() => import('@/components/live/LivePlay').then(m => m.LiveResults), { loading: LoadingGame });

export interface RoomBundle {
  room: Room;
  game: Game;
  players: RoomPlayer[];
  answers: RoundAnswer[];
  prompt: Prompt | null;
  userId: string;
  refresh: () => void;
  /** Milliseconds from this tab's monotonic clock to the room's server time. */
  clockOffset?: number;
}

export default function RoomClient({ code, userId }: { code: string; userId: string }) {
  const router = useRouter();
  const [bundle, setBundle] = useState<Omit<RoomBundle, 'userId' | 'refresh'> | null>(null);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const lastSnapshot = useRef<{ code: string; userId: string; tag: string } | null>(null);
  const generationRef = useRef(0);
  const wasInRoomRef = useRef(false);
  const battleLiveRef = useRef(false);

  const load = useCallback(async () => {
    if (unavailable) return;
    const generation = ++generationRef.current;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    // A hung response must not block every subsequent results poll.
    const timeout = setTimeout(() => {
      controller.abort();
      if (generation === generationRef.current) setError('The room is slow to respond. Retrying…');
    }, 12000);
    try {
      const last = lastSnapshot.current;
      const response = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        signal: controller.signal, cache: 'no-store',
        headers: last && last.code === code && last.userId === userId ? { 'If-None-Match': last.tag } : {},
      });
      if (generation !== generationRef.current) return;
      const serverTime = Number(response.headers.get('X-Room-Time'));
      const clockOffset = serverTime > 0 ? serverTime - performance.now() : undefined;
      if (response.status === 304) {
        // Mobile browsers may suspend their monotonic clocks while asleep.
        if (clockOffset !== undefined) setBundle(previous =>
          previous && Math.abs((previous.clockOffset ?? 0) - clockOffset) > 500 ? { ...previous, clockOffset } : previous);
        setError('');
        return;
      }
      const data = await response.json().catch(() => null);
      if (generation !== generationRef.current) return;
      if ([401, 403, 404].includes(response.status)) {
        lastSnapshot.current = null;
        setBundle(null);
        setUnavailable(true);
        if (response.status === 401) router.replace('/login?next=' + encodeURIComponent('/room/' + code));
        setError(response.status === 401 ? 'Log in to return to this room.' : data?.error || 'This room is no longer available.');
        return;
      }
      if (!response.ok || !data?.room) throw new Error(data?.error || 'Could not load this room. Please retry.');
      const tag = response.headers.get('etag');
      lastSnapshot.current = tag ? { code, userId, tag } : null;
      setBundle({ ...data, clockOffset });
      setError('');
    } catch (cause) {
      if (controller.signal.aborted || generation !== generationRef.current) return;
      setError(cause instanceof Error ? cause.message : 'Connection interrupted. Please retry.');
    } finally {
      clearTimeout(timeout);
      if (requestRef.current === controller) requestRef.current = null;
    }
  }, [code, userId, router, unavailable]);

  useEffect(() => {
    if (unavailable) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (document.visibilityState === 'visible' && !requestRef.current) await load();
      // Live battles sync through their own fast order poll; the room snapshot can relax.
      if (!stopped) timer = setTimeout(poll, battleLiveRef.current ? 4000 : 1500);
    }
    const resume = () => { if (document.visibilityState === 'visible') void load(); };
    void poll();
    document.addEventListener('visibilitychange', resume);
    return () => {
      stopped = true;
      clearTimeout(timer);
      requestRef.current?.abort();
      requestRef.current = null;
      document.removeEventListener('visibilitychange', resume);
    };
  }, [load, unavailable]);

  // Kick players back to /games when the room closes under them (host left / too few players).
  useEffect(() => {
    if (!bundle) return;
    battleLiveRef.current = (bundle.game.type === 'battle' || (isLiveType(bundle.game.type) && bundle.game.type !== 'lagoon' && !isUntimedPairGame(bundle.game.type))) && bundle.room.status === 'playing';
    const { room, players } = bundle;
    const amIn = players.some((p) => p.profile_id === userId);
    const closedReason = room.status === 'finished' ? room.round_state?.closedReason : null;
    if (closedReason && (amIn || wasInRoomRef.current)) {
      router.replace(`/games?notice=${closedReason}`);
      return;
    }
    if (wasInRoomRef.current && !amIn && room.status !== 'finished') {
      router.replace('/games?notice=removed');
      return;
    }
    if (amIn) wasInRoomRef.current = true;
  }, [bundle, router, userId]);

  if (error && !bundle)
    return <div className="glass mx-auto mt-16 max-w-md p-8 text-center"><h1 className="text-xl font-bold">{unavailable ? 'Room unavailable' : 'Let’s reconnect'}</h1><p role="alert" className="mt-3 text-red-200">{error}</p>{!unavailable && <button className="btn mt-5" onClick={() => void load()}>Retry connection</button>}<Link href="/games" className="btn-secondary mt-3">Back to games</Link></div>;
  if (!bundle)
    return (
      <div className="mt-24 text-center text-white/60">
        <div className="animate-pulse text-4xl">🎮</div>
        <p className="mt-3">Loading room…</p>
      </div>
    );

  const full: RoomBundle = { ...bundle, userId, refresh: load };
  const { room, game } = bundle;
  const inRoom = bundle.players.some((p) => p.profile_id === userId);

  const connectionNotice = error ? <div role="alert" className="glass-sm mx-auto mb-4 max-w-xl p-4 text-sm text-red-200">{error}<button className="btn-secondary mt-3 !py-2" onClick={() => void load()}>Retry connection</button></div> : null;
  return <div className="room-stage" data-engine={game.type} data-game={game.slug}>
    {room.status !== 'lobby' && <div className="room-context" aria-label="Room information">
      <Image src={gameCover(game.slug)} width={56} height={56} alt="" />
      <div><h1>{game.name}</h1><p>Room {code}</p></div>
      <strong>{room.status === 'finished' ? 'Results' : room.status === 'playing' ? 'In play' : 'Lobby'}</strong>
    </div>}
    <RoomStage key={room.id} full={full} code={code} inRoom={inRoom} connectionNotice={connectionNotice} />
  </div>;
}

function RoomStage({ full, code, inRoom, connectionNotice }: {
  full: RoomBundle; code: string; inRoom: boolean; connectionNotice: React.ReactNode;
}) {
  const { room, game, players, userId, refresh } = full;
  // Let the spectator see the deciding shot. A reload of a finished room
  // goes directly to the results, as does a forfeit.
  const [seenFinish, setSeenFinish] = useState(room.status === 'finished');
  const view = room.round_state?.view;
  const finalShot = inRoom && !seenFinish && (view?.kind === 'lagoon' || view?.variant === 'bank') && view.ended &&
    !view.forfeited && view.shots.length > 0 && (view.variant === 'bank' || view.players[(view.shots.length-1)%2].id !== userId);
  if (room.status === 'finished' && room.round_state?.closedReason) return <div className="glass mx-auto max-w-xl p-6" role="status">This match has closed. No results were awarded. <Link href="/games" className="btn-secondary mt-4">Back to games</Link></div>;
  if (room.status === 'lobby') return <>{connectionNotice}<Lobby {...full} code={code} inRoom={inRoom} /></>;
  // Battles stay mounted when they finish so the last shot can land before the results.
  if (game.type === 'battle' && (room.status === 'playing' || room.status === 'finished') && inRoom) return <>{connectionNotice}<BattlePlay {...full} /></>;
  const live = isLiveType(game.type);
  if (live && room.status === 'finished' && !finalShot) {
    const results = room.round_state?.view && <LiveResults view={room.round_state.view} players={players} />;
    return <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      {connectionNotice}
      {isUntimedPairGame(game.type) && !view?.variant && results
        ? <>{results}<EndScreen {...full} controlsOnly /></>
        : <EndScreen {...full} podium={results} />}
    </div>;
  }
  if (live && (room.status === 'playing' || finalShot) && inRoom) return (
    <div className={`mx-auto flex w-full ${game.type === 'whot' || view?.variant === 'bank' ? 'max-w-4xl' : 'max-w-2xl'} flex-col gap-4`}>
      {connectionNotice}
      <LivePlay key={room.id} onComplete={() => setSeenFinish(true)} code={code} view={room.round_state?.view} userId={userId} refresh={refresh} />
      {game.type !== 'lagoon' && game.type !== 'racing' && <LeaveButton code={code} status={room.status} isHost={room.host_id === userId} concedes={!isUntimedPairGame(game.type) || !!view?.variant} />}
    </div>
  );
  if (room.status === 'finished' && game.type === 'battle') return <>{connectionNotice}<BattleResultBanner room={room} players={players} /><EndScreen {...full} /></>;
  if (room.status === 'finished') return game.type === 'market'
    ? <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">{connectionNotice}<MarketPlay {...full} /><EndScreen {...full} controlsOnly /></div>
    : <>{connectionNotice}<EndScreen {...full} /></>;

  if (!inRoom)
    return (
      <div className="glass mx-auto mt-16 max-w-md p-8 text-center">
        <div className="text-4xl">🔒</div>
        <p className="mt-3 text-white/70">This game already started without you. Ask for a rematch!</p><Link href="/games" className="btn-secondary mt-5">Back to games</Link>
      </div>
    );


  return (
    <div className={`mx-auto flex w-full ${game.type === 'market' ? 'max-w-6xl' : 'max-w-xl'} flex-col gap-4`}>
      {connectionNotice}
      {game.type !== 'market' && <Scoreboard {...full} />}
      {game.type === 'quiz' && <QuizPlay key={`${room.id}-${room.current_round}`} {...full} />}
      {game.type === 'prompt' && <PromptPlay key={`${room.id}-${room.current_round}`} {...full} />}
      {game.type === 'memory' && <MemoryPlay {...full} />}
      {game.type === 'guess' && <GuessPlay key={`${room.id}-${room.current_round}`} {...full} />}
      {game.type === 'predict' && <PredictPlay key={`${room.id}-${room.current_round}`} {...full} />}
      {game.type === 'code' && <CodePlay key={`${room.id}-${room.current_round}`} {...full} />}
      {game.type === 'rule' && <RulePlay key={`${room.id}-${room.current_round}`} {...full} />}
      {game.type === 'market' && <MarketPlay {...full} />}
      {game.type === 'chain' && <ChainPlay key={`${room.id}-${room.current_round}`} {...full} />}
      <LeaveButton code={code} status={room.status} isHost={room.host_id === userId} endsMatch={game.type === 'market'} />
    </div>
  );
}
