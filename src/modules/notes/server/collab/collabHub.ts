import 'server-only';
import type { CollabEnvelope } from '@undone/canvas/collab';
import { centrifugoTransport } from '@/src/server/infrastructure/realtime/centrifugo-transport';

export const MAX_ROOMS = 200;
export const RING_BUFFER = 120;

export interface CollabRoomEvent {
  seq: number;
  envelope: CollabEnvelope;
}

interface CollabRoom {
  seq: number;
  events: CollabRoomEvent[];
  listeners: Set<(event: CollabRoomEvent) => void>;
}

const rooms = new Map<string, CollabRoom>();

function getOrCreateRoom(shareId: string): CollabRoom {
  const existing = rooms.get(shareId);
  if (existing) {
    // Refresh insertion order for LRU eviction.
    rooms.delete(shareId);
    rooms.set(shareId, existing);
    return existing;
  }

  if (rooms.size >= MAX_ROOMS) {
    const oldestKey = rooms.keys().next().value;
    if (oldestKey !== undefined) {
      rooms.delete(oldestKey);
    }
  }

  const created: CollabRoom = {
    seq: 0,
    events: [],
    listeners: new Set(),
  };
  rooms.set(shareId, created);
  return created;
}

const MAX_LISTENERS_PER_ROOM = 50;

export const collabHub = {
  publish(shareId: string, envelope: CollabEnvelope): CollabRoomEvent {
    const room = getOrCreateRoom(shareId);
    room.seq += 1;
    const event: CollabRoomEvent = { seq: room.seq, envelope };
    room.events.push(event);
    if (room.events.length > RING_BUFFER) {
      room.events.splice(0, room.events.length - RING_BUFFER);
    }

    for (const listener of [...room.listeners]) {
      try {
        listener(event);
      } catch {
        // Isolate broken SSE listeners from other peers in the room.
      }
    }

    if (process.env.CENTRIFUGO_API_KEY) {
      try {
        void centrifugoTransport
          .publish(
            `notes:collab:${shareId}`,
            event as unknown as Parameters<typeof centrifugoTransport.publish>[1],
          )
          .catch(() => undefined);
      } catch {
        // Optional Centrifugo fan-out must never break in-memory collab.
      }
    }

    return event;
  },

  since(shareId: string, afterSeq: number): { events: CollabRoomEvent[]; latestSeq: number } {
    const room = rooms.get(shareId);
    if (!room) {
      return { events: [], latestSeq: 0 };
    }
    return {
      events: room.events.filter((ev) => ev.seq > afterSeq),
      latestSeq: room.seq,
    };
  },

  subscribe(shareId: string, listener: (event: CollabRoomEvent) => void): (() => void) | null {
    const room = getOrCreateRoom(shareId);
    if (room.listeners.size >= MAX_LISTENERS_PER_ROOM) {
      return null;
    }
    room.listeners.add(listener);
    return () => {
      room.listeners.delete(listener);
    };
  },
};
