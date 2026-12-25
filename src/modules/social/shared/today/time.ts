'use client';

import { useEffect, useState } from 'react';

/** The time, once every `step`. Looks again as soon as the page is back in sight. */
export function useNow(step = 1000, active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    let timer = 0;
    const tick = () => {
      window.clearTimeout(timer);
      const at = Date.now();
      setNow(at);
      timer = window.setTimeout(tick, step - (at % step) + 4);
    };
    timer = window.setTimeout(tick, 0);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', tick); };
  }, [step, active]);
  return now;
}
