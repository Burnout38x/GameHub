'use client';
import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

// Lossy, short-lived control hints only. Never send a name, room code, score
// or user ID. The normal room API is the sole authority for moves and results.
export function useArcadeSignal(topic: string | undefined, receive: (packet: unknown) => void) {
  const socket = useRef<RealtimeChannel | null>(null);
  const dispatch = useEffectEvent(receive);
  useEffect(() => {
    if (!topic) return;
    let active = true;
    const client = createClient();
    const channel = client.channel('arcade-' + topic, { config: { broadcast: { self: false } } });
    channel.on('broadcast', { event: 'control' }, ({payload}) => {
      if (active) dispatch(payload);
    }).subscribe(status => {
      if (active) socket.current = status === 'SUBSCRIBED' ? channel : null;
    });
    return () => {
      active = false;
      socket.current = null;
      void client.removeChannel(channel).catch(() => {});
    };
  }, [topic]);
  return useCallback((payload: object) => {
    const channel = socket.current;
    if (channel?.state === 'joined') void channel.send({ type: 'broadcast', event: 'control', payload }).catch(() => {});
  }, []);
}
