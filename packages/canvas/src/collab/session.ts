/**
 * Binds a CanvasStore to a CollabTransport without polluting local undo/redo history.
 */
import type { CanvasStore } from '../core/store.js';
import type { Id, Vec } from '../core/types.js';
import { parseCanvasDoc } from '../core/validate.js';
import { mergeCanvasDocs } from './merge.js';
import type { CollabEnvelope, CollabTransport, PeerPresence } from './protocol.js';

export interface CollabSessionOptions {
  peerId: string;
  name: string;
  color: string;
  presenceTtlMs?: number;
  now?: () => number;
}

export interface CollabSession {
  updatePresence(patch: { cursor?: Vec | null; selection?: readonly Id[] }): void;
  getPeers(): PeerPresence[];
  prunePresence(): void;
  requestSync(): void;
  subscribePresence(listener: (peers: PeerPresence[]) => void): () => void;
  destroy(): void;
}

export function createCollabSession(
  store: CanvasStore,
  transport: CollabTransport,
  options: CollabSessionOptions,
): CollabSession {
  const { peerId, name, color, presenceTtlMs = 15_000, now = () => Date.now() } = options;
  let seq = 0;
  let localPresence: PeerPresence = {
    peerId,
    name,
    color,
    cursor: null,
    selection: [],
    updatedAt: now(),
  };

  const peers = new Map<string, PeerPresence>();
  const presenceListeners = new Set<(list: PeerPresence[]) => void>();

  const emitPresence = () => {
    const list = [...peers.values()];
    for (const fn of [...presenceListeners]) fn(list);
  };

  const unsubStore = store.subscribe(({ ops, origin }) => {
    if ((origin !== 'local' && origin !== 'history') || ops.length === 0) return;
    seq += 1;
    transport.send({
      kind: 'ops',
      peerId,
      seq,
      ops: [...ops],
    });
  });

  const unsubTransport = transport.onMessage((msg: CollabEnvelope) => {
    if (msg.peerId === peerId) return;

    switch (msg.kind) {
      case 'ops':
        store.apply(msg.ops, { origin: 'remote' });
        break;

      case 'presence':
        peers.set(msg.peerId, msg.presence);
        emitPresence();
        break;

      case 'sync-request':
        transport.send({
          kind: 'sync-state',
          peerId,
          targetPeerId: msg.peerId,
          doc: store.getDoc(),
        });
        break;

      case 'sync-state': {
        if (msg.targetPeerId && msg.targetPeerId !== peerId) return;
        const parsed = parseCanvasDoc(msg.doc);
        if (!parsed.ok) return;
        const current = store.getDoc();
        if (Object.keys(current.objects).length === 0) {
          store.load(parsed.doc);
        } else {
          const merged = mergeCanvasDocs(current, current, parsed.doc);
          store.load(merged.doc);
        }
        break;
      }
    }
  });

  return {
    updatePresence(patch) {
      localPresence = {
        ...localPresence,
        ...(patch.cursor !== undefined ? { cursor: patch.cursor } : {}),
        ...(patch.selection !== undefined ? { selection: [...patch.selection] } : {}),
        updatedAt: now(),
      };
      transport.send({
        kind: 'presence',
        peerId,
        presence: localPresence,
      });
    },

    getPeers: () => [...peers.values()],

    prunePresence() {
      const cutoff = now() - presenceTtlMs;
      let removed = false;
      for (const [id, peer] of peers.entries()) {
        if (peer.updatedAt < cutoff) {
          peers.delete(id);
          removed = true;
        }
      }
      if (removed) emitPresence();
    },

    requestSync() {
      transport.send({ kind: 'sync-request', peerId });
    },

    subscribePresence(listener) {
      presenceListeners.add(listener);
      return () => presenceListeners.delete(listener);
    },

    destroy() {
      unsubStore();
      unsubTransport();
      peers.clear();
      presenceListeners.clear();
    },
  };
}
