'use client';

import type { CollabEnvelope, CollabTransport } from '@undone/canvas/collab';

const PRESENCE_THROTTLE_MS = 120;
const POLL_INTERVAL_MS = 1500;

interface CollabRoomEvent {
  seq: number;
  envelope: CollabEnvelope;
}

export interface HttpCollabTransport extends CollabTransport {
  destroy(): void;
}

/**
 * Browser CollabTransport backed by SSE (`EventSource`) with automatic
 * `?mode=poll` fallback and POST delivery (presence throttled to 120ms).
 */
export function httpCollabTransport(shareId: string): HttpCollabTransport {
  const endpoint = `/api/notes/shared/${encodeURIComponent(shareId)}/collab`;
  const handlers = new Set<(msg: CollabEnvelope) => void>();

  let latestSeq = 0;
  let started = false;
  let destroyed = false;
  let usingPoll = false;
  let eventSource: EventSource | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  let lastPresenceAt = 0;
  let pendingPresence: CollabEnvelope | null = null;
  let presenceTimer: ReturnType<typeof setTimeout> | null = null;

  const deliver = (event: CollabRoomEvent) => {
    if (typeof event.seq !== 'number' || !event.envelope) return;
    if (event.seq <= latestSeq) return;
    latestSeq = event.seq;
    for (const handler of [...handlers]) {
      handler(event.envelope);
    }
  };

  const isTabHidden = () =>
    typeof document !== 'undefined' && document.visibilityState === 'hidden';

  const pollOnce = async () => {
    if (destroyed || handlers.size === 0 || isTabHidden()) return;
    try {
      const res = await fetch(`${endpoint}?mode=poll&since=${latestSeq}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { events?: CollabRoomEvent[] };
      if (Array.isArray(data.events)) {
        for (const ev of data.events) deliver(ev);
      }
    } catch {
      // Transient poll errors retry on the next tick.
    }
  };

  let visibilityListener: (() => void) | null = null;

  const startPolling = () => {
    if (destroyed || pollTimer) return;
    usingPoll = true;
    void pollOnce();
    pollTimer = setInterval(() => {
      void pollOnce();
    }, POLL_INTERVAL_MS);
    if (typeof document !== 'undefined' && !visibilityListener) {
      visibilityListener = () => {
        if (document.visibilityState === 'visible') {
          void pollOnce();
        }
      };
      document.addEventListener('visibilitychange', visibilityListener);
    }
  };

  const startSSE = () => {
    if (destroyed || started) return;
    started = true;

    if (typeof EventSource === 'undefined' || usingPoll) {
      startPolling();
      return;
    }

    const es = new EventSource(`${endpoint}?since=${latestSeq}`);
    eventSource = es;

    es.addEventListener('collab', (rawEvent) => {
      try {
        const parsed = JSON.parse((rawEvent as MessageEvent).data) as CollabRoomEvent;
        deliver(parsed);
      } catch {
        // Ignore malformed SSE frames.
      }
    });

    es.onerror = () => {
      es.close();
      if (eventSource === es) eventSource = null;
      if (!destroyed && handlers.size > 0) {
        startPolling();
      }
    };
  };

  const stopReceiving = () => {
    started = false;
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visibilityListener);
      visibilityListener = null;
    }
  };

  const postEnvelope = (msg: CollabEnvelope) => {
    if (destroyed) return;
    void fetch(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(msg),
    }).catch(() => undefined);
  };

  return {
    send(msg) {
      if (destroyed) return;

      if (msg.kind !== 'presence') {
        postEnvelope(msg);
        return;
      }

      const now = Date.now();
      const elapsed = now - lastPresenceAt;
      if (elapsed >= PRESENCE_THROTTLE_MS && !presenceTimer) {
        lastPresenceAt = now;
        postEnvelope(msg);
        return;
      }

      pendingPresence = msg;
      if (!presenceTimer) {
        presenceTimer = setTimeout(() => {
          presenceTimer = null;
          if (pendingPresence && !destroyed) {
            const toSend = pendingPresence;
            pendingPresence = null;
            lastPresenceAt = Date.now();
            postEnvelope(toSend);
          }
        }, Math.max(0, PRESENCE_THROTTLE_MS - elapsed));
      }
    },

    onMessage(handler) {
      handlers.add(handler);
      if (!started && !destroyed) {
        startSSE();
      }
      return () => {
        handlers.delete(handler);
        if (handlers.size === 0) {
          stopReceiving();
        }
      };
    },

    destroy() {
      destroyed = true;
      stopReceiving();
      handlers.clear();
      pendingPresence = null;
      if (presenceTimer) {
        clearTimeout(presenceTimer);
        presenceTimer = null;
      }
    },
  };
}
