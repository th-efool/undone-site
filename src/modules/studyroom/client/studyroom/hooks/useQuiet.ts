'use client';

import { useCallback, useEffect, useState } from 'react';

const KEY = 'studyroom:quiet';
const STILL_MS = 60_000;

/** After a minute without a touch everything but the clock steps back. Somebody who writes or watches a video is not disturbed. */
export function useQuiet() {
  const [wanted, setWanted] = useState(() => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } });
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setQuiet(false);
      clearTimeout(timer);
      timer = setTimeout(() => { if (document.activeElement?.matches('input, textarea, iframe')) wake(); else setQuiet(true); }, STILL_MS);
    };
    wake();
    const signs = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'focusin'] as const;
    signs.forEach((sign) => window.addEventListener(sign, wake, { passive: true }));
    return () => { clearTimeout(timer); signs.forEach((sign) => window.removeEventListener(sign, wake)); };
  }, [wanted]);
  const want = useCallback((on: boolean) => { setWanted(on); if (!on) setQuiet(false); try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* until the window closes */ } }, []);
  return { quiet, wanted, want };
}
