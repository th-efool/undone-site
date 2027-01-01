import type { SyncPace } from '@/src/modules/notes/shared/personal-workspace/cloudProviders';

/** Runs something some time after a change: after a pause, never too late, never too often, never twice at once. */
export function paced(pace: Pick<SyncPace, 'pause' | 'most'> & { gap: number | (() => number) }, run: () => Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let first = 0; // When the oldest change that still waits was made.
  let ended = -Infinity;
  let took = 0;
  let held = 0; // Not before this moment, whatever changes.
  let running: Promise<unknown> | null = null;
  let again = false;
  let stopped = false;

  const plan = () => {
    if (stopped || !first) return;
    if (timer) clearTimeout(timer);
    const now = Date.now();
    // A round that took long gets more air, so that saving never fills more than a tenth of the time.
    const due = Math.max(Math.min(now + pace.pause, first + pace.most), ended + Math.max(typeof pace.gap === 'function' ? pace.gap() : pace.gap, took * 10), held);
    timer = setTimeout(go, Math.max(0, due - now));
  };
  const go = (): Promise<unknown> => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (stopped) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    first = 0;
    const began = Date.now();
    running = run().catch(() => undefined).finally(() => {
      running = null;
      ended = Date.now();
      took = ended - began;
      if (again && !first) first = ended;
      again = false;
      plan();
    });
    return running;
  };
  return {
    changed: () => {
      first ||= Date.now();
      if (!running) plan();
    },
    /** At once, unless a service asked to wait. */
    now: () => {
      if (Date.now() >= held) return go();
      first ||= Date.now();
      plan();
      return Promise.resolve();
    },
    hold: (ms: number) => {
      held = Math.max(held, Date.now() + ms);
      first ||= Date.now();
      if (!running) plan();
    },
    release: () => void (held = 0),
    waiting: () => first > 0 || running !== null,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
