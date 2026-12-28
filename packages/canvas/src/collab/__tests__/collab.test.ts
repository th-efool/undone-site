import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../../core/store.js';
import { rect } from '../../core/__tests__/fixtures.js';
import { createMemoryTransportHub } from '../protocol.js';
import { createCollabSession } from '../session.js';

describe('createCollabSession', () => {
  it('syncs ops across peers without echo loops and keeps remote ops out of local undo history', () => {
    const hub = createMemoryTransportHub();
    const storeA = createStore();
    const storeB = createStore();

    const sessionA = createCollabSession(storeA, hub.connect('peer-a'), {
      peerId: 'peer-a',
      name: 'Maya',
      color: '#38bdf8',
    });
    const sessionB = createCollabSession(storeB, hub.connect('peer-b'), {
      peerId: 'peer-b',
      name: 'Arjun',
      color: '#4ade80',
    });

    storeA.apply([{ op: 'put', object: rect('a1', { x: 20 }) }]);
    expect(storeB.getDoc().objects.a1).toMatchObject({ x: 20 });
    expect(storeB.canUndo()).toBe(false);

    storeB.apply([{ op: 'put', object: rect('b1', { x: 200 }) }]);
    expect(storeA.getDoc().objects.b1).toMatchObject({ x: 200 });

    // Local undo on A removes only a1, and broadcasts that removal to B
    expect(storeA.undo()).toBe(true);
    expect(storeA.getDoc().objects.a1).toBeUndefined();
    expect(storeB.getDoc().objects.a1).toBeUndefined();
    expect(storeB.getDoc().objects.b1).toBeDefined();

    sessionA.destroy();
    sessionB.destroy();
  });

  it('catches up late joiners via requestSync and tracks/prunes presence', () => {
    let clock = 1000;
    const hub = createMemoryTransportHub();
    const storeA = createStore();
    storeA.apply([{ op: 'put', object: rect('existing', { x: 50 }) }]);

    const sessionA = createCollabSession(storeA, hub.connect('peer-a'), {
      peerId: 'peer-a',
      name: 'Maya',
      color: '#38bdf8',
      presenceTtlMs: 5000,
      now: () => clock,
    });

    const storeLate = createStore();
    const sessionLate = createCollabSession(storeLate, hub.connect('peer-late'), {
      peerId: 'peer-late',
      name: 'Lena',
      color: '#facc15',
      presenceTtlMs: 5000,
      now: () => clock,
    });

    sessionLate.requestSync();
    expect(storeLate.getDoc().objects.existing).toMatchObject({ x: 50 });

    const listener = vi.fn();
    sessionLate.subscribePresence(listener);
    sessionA.updatePresence({ cursor: { x: 100, y: 200 }, selection: ['existing'] });
    expect(sessionLate.getPeers()).toHaveLength(1);
    expect(sessionLate.getPeers()[0]?.cursor).toEqual({ x: 100, y: 200 });

    clock += 10_000;
    sessionLate.prunePresence();
    expect(sessionLate.getPeers()).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(2);

    sessionA.destroy();
    sessionLate.destroy();
  });
});
