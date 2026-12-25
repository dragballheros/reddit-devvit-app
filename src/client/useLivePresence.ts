import { connectRealtime, disconnectRealtime } from '@devvit/web/client';
import { useEffect, useRef, useState } from 'react';
import type { RealtimeNavMessage } from '../shared/subreddit';

type PresenceState = {
  count: number;
  live: boolean;
};

const sessionId = () => {
  const existing = sessionStorage.getItem('communitypro-session');
  if (existing) return existing;
  const next = crypto.randomUUID();
  sessionStorage.setItem('communitypro-session', next);
  return next;
};

export const useLivePresence = (channel: string | null, onConfigUpdated?: () => void) => {
  const [presence, setPresence] = useState<PresenceState>({ count: 0, live: false });
  const onConfigUpdatedRef = useRef(onConfigUpdated);
  onConfigUpdatedRef.current = onConfigUpdated;

  useEffect(() => {
    let cancelled = false;
    const id = sessionId();

    const beat = async () => {
      try {
        const response = await fetch('/api/presence', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: id }),
        });
        if (!response.ok) return;
        const payload = await response.json() as { count?: number };
        if (!cancelled) {
          setPresence((current) => ({
            ...current,
            count: payload.count ?? current.count,
          }));
        }
      } catch {
        // Presence is decorative; the menu still works without it.
      }
    };

    void beat();
    const timer = window.setInterval(() => { void beat(); }, 15_000);

    if (channel) {
      try {
        connectRealtime<RealtimeNavMessage>({
          channel,
          onConnect: () => {
            if (!cancelled) setPresence((current) => ({ ...current, live: true }));
          },
          onDisconnect: () => {
            if (!cancelled) setPresence((current) => ({ ...current, live: false }));
          },
          onMessage: (message) => {
            if (cancelled || !message || typeof message !== 'object') return;
            if (message.type === 'presence') {
              setPresence((current) => ({
                ...current,
                count: message.count,
                live: true,
              }));
            }
            if (message.type === 'config-updated') {
              onConfigUpdatedRef.current?.();
            }
          },
        });
      } catch {
        // Local preview has no realtime bridge.
      }
    }

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      if (channel) {
        try { disconnectRealtime(channel); } catch { /* ignore */ }
      }
    };
  }, [channel]);

  return presence;
};
