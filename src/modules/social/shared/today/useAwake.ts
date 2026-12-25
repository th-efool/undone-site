import { useEffect } from 'react';

/** Keeps the screen on, where the browser can. It lets go when the page is hidden, so it is asked for again. */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const hold = async () => {
      if (document.hidden) return;
      const next = await navigator.wakeLock.request('screen').catch(() => null);
      if (stopped) void next?.release(); else lock = next;
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => { stopped = true; document.removeEventListener('visibilitychange', hold); void lock?.release(); };
  }, [on]);
}
