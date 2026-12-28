import { describe, expect, it, vi } from 'vitest';
import { createStore, type Change } from '../store.js';
import { emptyDoc } from '../types.js';
import { rect } from './fixtures.js';

describe('createStore', () => {
  it('undoes and redoes a local change', () => {
    const store = createStore();
    store.apply([{ op: 'put', object: rect('a') }]);
    expect(store.getDoc().objects.a).toBeDefined();
    expect(store.undo()).toBe(true);
    expect(store.getDoc().objects.a).toBeUndefined();
    expect(store.redo()).toBe(true);
    expect(store.getDoc().objects.a).toBeDefined();
    expect(store.canRedo()).toBe(false);
  });

  it('merges a drag into one undo step', () => {
    const store = createStore();
    store.apply([{ op: 'put', object: rect('a') }]);
    store.apply([{ op: 'patch', id: 'a', set: { x: 10 } }]);
    store.apply([{ op: 'patch', id: 'a', set: { x: 20 } }], { history: 'merge' });
    store.apply([{ op: 'patch', id: 'a', set: { x: 30 } }], { history: 'merge' });
    store.undo();
    expect(store.getDoc().objects.a?.x).toBe(0);
    store.redo();
    expect(store.getDoc().objects.a?.x).toBe(30);
  });

  it('keeps remote changes out of history and still undoes the person’s own step', () => {
    const store = createStore();
    store.apply([{ op: 'put', object: rect('mine') }]);
    store.apply([{ op: 'put', object: rect('theirs') }], { origin: 'remote' });
    store.undo();
    expect(store.getDoc().objects.mine).toBeUndefined();
    expect(store.getDoc().objects.theirs).toBeDefined();
    expect(store.canUndo()).toBe(false);
  });

  it('clears redo after a new local step', () => {
    const store = createStore();
    store.apply([{ op: 'put', object: rect('a') }]);
    store.undo();
    store.apply([{ op: 'put', object: rect('b') }]);
    expect(store.canRedo()).toBe(false);
  });

  it('tells listeners what changed and who changed it, and nothing when nothing changed', () => {
    const store = createStore();
    const listener = vi.fn<(change: Change) => void>();
    const stop = store.subscribe(listener);
    store.apply([{ op: 'put', object: rect('a') }]);
    store.apply([{ op: 'remove', id: 'missing' }]);
    store.apply([{ op: 'patch', id: 'a', set: { x: 5 } }], { origin: 'remote' });
    store.undo();
    expect(listener.mock.calls.map(([change]) => change.origin)).toEqual(['local', 'remote', 'history']);
    stop();
    store.apply([{ op: 'remove', id: 'a' }]);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('caps history and clears it on load', () => {
    const store = createStore(emptyDoc(), { historyLimit: 2 });
    for (const id of ['a', 'b', 'c']) store.apply([{ op: 'put', object: rect(id) }]);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(false);
    expect(store.getDoc().objects.a).toBeDefined();
    store.load(emptyDoc());
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
  });
});
