'use client';

import { useEffect, useState } from 'react';

function waitingRoom(ms: number) {
  let waiting: { timer: number; run: () => void } | null = null;
  const cancel = () => { window.clearTimeout(waiting?.timer); waiting = null; };
  const now = () => { const next = waiting; cancel(); next?.run(); };
  return {
    cancel, now,
    /** `same`: it takes the place of the one that waits, instead of coming after it. */
    later(run: () => void, same = false) {
      if (same) cancel(); else now();
      waiting = { run, timer: window.setTimeout(now, ms) };
    },
  };
}

export const LATER_MS = 4500;
/** Does something in a moment, so that there is time to take it back. The next one, leaving the page and closing it do it right away: nothing is lost. */
export function useLater(ms = LATER_MS) {
  const [api] = useState(() => waitingRoom(ms));
  useEffect(() => {
    const gone = () => { if (document.visibilityState === 'hidden') api.now(); };
    document.addEventListener('visibilitychange', gone);
    window.addEventListener('pagehide', api.now);
    return () => { document.removeEventListener('visibilitychange', gone); window.removeEventListener('pagehide', api.now); api.now(); };
  }, [api]);
  return api;
}
