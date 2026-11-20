'use client';
import { useState } from 'react';
import { callRoomApi } from '@/lib/room-api';
import type { DuetView } from '@/lib/duet/types';
import { DuetRound } from './DuetCards';

export default function DuetOnline({ view, userId, code, refresh }: { view: DuetView; userId: string; code: string; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const seat = view.players[0].id === userId ? 0 : 1;
  return <><DuetRound key={view.index} view={view} seat={seat} busy={busy} submit={async move => {
    setBusy(true); setError('');
    try { await callRoomApi(code, 'live', { action: 'move', move: { ...move, round: view.index } }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Please try again.'); }
    finally { await refresh(); setBusy(false); }
  }} />{error && <p role="alert">{error}</p>}</>;
}
