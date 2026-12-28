/**
 * Transport-agnostic collaboration protocol for @undone/canvas.
 * Zero external deps, zero DOM. Can plug into Centrifugo, WebSocket, BroadcastChannel, or memory.
 */
import type { Op } from '../core/ops.js';
import type { CanvasDoc, Id, Vec } from '../core/types.js';

export interface PeerPresence {
  peerId: string;
  name: string;
  color: string;
  cursor: Vec | null;
  selection: Id[];
  updatedAt: number;
}

export type CollabEnvelope =
  | { kind: 'ops'; peerId: string; seq: number; ops: Op[] }
  | { kind: 'presence'; peerId: string; presence: PeerPresence }
  | { kind: 'sync-request'; peerId: string }
  | { kind: 'sync-state'; peerId: string; targetPeerId?: string; doc: CanvasDoc };

export interface CollabTransport {
  send(msg: CollabEnvelope): void;
  onMessage(handler: (msg: CollabEnvelope) => void): () => void;
}

export interface MemoryTransportHub {
  connect(peerId: string): CollabTransport;
}

/** In-memory multi-peer pub/sub hub for tests and local preview rooms. */
export function createMemoryTransportHub(): MemoryTransportHub {
  const peers = new Map<string, Set<(msg: CollabEnvelope) => void>>();

  return {
    connect(peerId) {
      let handlers = peers.get(peerId);
      if (!handlers) peers.set(peerId, (handlers = new Set()));

      return {
        send(msg) {
          for (const [otherId, set] of peers.entries()) {
            if (otherId === peerId) continue;
            for (const fn of [...set]) fn(msg);
          }
        },
        onMessage(handler) {
          handlers!.add(handler);
          return () => {
            handlers!.delete(handler);
          };
        },
      };
    },
  };
}
