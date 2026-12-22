import { useEffect, useState } from 'react';

const QUIET_AFTER_MS = 4000;
const WAKE_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'focusin'] as const;

/** True once nobody has touched anything for a few seconds while `active`. Any input wakes it. */
export function useQuietStage(active: boolean): boolean {
  const [quiet, setQuiet] = useState(false);

  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setQuiet(false);
      clearTimeout(timer);
      timer = setTimeout(() => setQuiet(true), QUIET_AFTER_MS);
    };
    timer = setTimeout(() => setQuiet(true), QUIET_AFTER_MS);
    WAKE_EVENTS.forEach((name) => window.addEventListener(name, wake));
    return () => {
      clearTimeout(timer);
      WAKE_EVENTS.forEach((name) => window.removeEventListener(name, wake));
      setQuiet(false);
    };
  }, [active]);

  return quiet;
}
