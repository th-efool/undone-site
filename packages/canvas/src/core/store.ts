/**
 * Holds one document, applies ops, keeps undo/redo, and tells listeners what changed and who changed it.
 * Remote changes (sync, other tabs, lesson captures) never enter the undo history.
 */
import { applyOps, type Op } from './ops.js';
import { emptyDoc, type CanvasDoc } from './types.js';

/** `local`: the person, `remote`: anyone else, `history`: undo or redo, `load`: a whole new document. */
export type Origin = 'local' | 'remote' | 'history' | 'load';

/** `push` starts a new undo step, `merge` joins the latest step (a drag), `skip` stays out of history. */
export type HistoryMode = 'push' | 'merge' | 'skip';

export interface Change {
  prev: CanvasDoc;
  doc: CanvasDoc;
  ops: readonly Op[];
  origin: Origin;
}

export interface ApplyOptions {
  origin?: Exclude<Origin, 'history' | 'load'>;
  history?: HistoryMode;
}

export interface CanvasStore {
  getDoc(): CanvasDoc;
  /** Returns the ops that changed something. Remote ops default to `history: 'skip'`. */
  apply(ops: readonly Op[], options?: ApplyOptions): Op[];
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Swaps in another document and clears history. */
  load(doc: CanvasDoc): void;
  subscribe(listener: (change: Change) => void): () => void;
}

interface Step {
  undo: Op[];
  redo: Op[];
}

export function createStore(initial: CanvasDoc = emptyDoc(), options: { historyLimit?: number } = {}): CanvasStore {
  const limit = Math.max(1, options.historyLimit ?? 200);
  let doc = initial;
  let undoStack: Step[] = [];
  let redoStack: Step[] = [];
  const listeners = new Set<(change: Change) => void>();

  const emit = (change: Change) => {
    for (const listener of [...listeners]) listener(change);
  };

  const run = (ops: readonly Op[], origin: Origin) => {
    const prev = doc;
    const result = applyOps(doc, ops);
    doc = result.doc;
    if (result.applied.length) emit({ prev, doc, ops: result.applied, origin });
    return result;
  };

  const record = (stack: Step[], step: Step) => {
    stack.push(step);
    if (stack.length > limit) stack.shift();
  };

  return {
    getDoc: () => doc,

    apply(ops, { origin = 'local', history = origin === 'remote' ? 'skip' : 'push' } = {}) {
      const result = run(ops, origin);
      if (!result.applied.length || history === 'skip') return result.applied;
      const top = undoStack[undoStack.length - 1];
      if (history === 'merge' && top) {
        top.undo = [...result.inverse, ...top.undo];
        top.redo = [...top.redo, ...result.applied];
      } else {
        record(undoStack, { undo: result.inverse, redo: result.applied });
      }
      redoStack = [];
      return result.applied;
    },

    undo() {
      const step = undoStack.pop();
      if (!step) return false;
      const result = run(step.undo, 'history');
      record(redoStack, { undo: step.undo, redo: result.inverse });
      return true;
    },

    redo() {
      const step = redoStack.pop();
      if (!step) return false;
      const result = run(step.redo, 'history');
      record(undoStack, { undo: result.inverse, redo: step.redo });
      return true;
    },

    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,

    load(next) {
      const prev = doc;
      doc = next;
      undoStack = [];
      redoStack = [];
      emit({ prev, doc, ops: [], origin: 'load' });
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
