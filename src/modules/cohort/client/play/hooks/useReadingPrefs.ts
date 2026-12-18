'use client';

import { useCallback, useEffect, useState } from 'react';

export type ReadingTheme = 'dark' | 'paper' | 'light';
/** select: drag selects text (on) or swipes through the feed (off). */
export interface ReadingPrefs { size: 0 | 1 | 2 | 3; theme: ReadingTheme; select: boolean }

const KEY = 'undone_reading_prefs_v2';
const DEFAULTS: ReadingPrefs = { size: 1, theme: 'dark', select: false };
/** Body font scale per size step. */
export const READING_SCALES = [0.9, 1, 1.12, 1.25] as const;

/** Learner's reading size and theme, kept on this device. */
export function useReadingPrefs() {
  const [prefs, setPrefs] = useState<ReadingPrefs>(DEFAULTS);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<ReadingPrefs>;
      setPrefs({
        size: [0, 1, 2, 3].includes(parsed.size as number) ? (parsed.size as ReadingPrefs['size']) : DEFAULTS.size,
        theme: parsed.theme === 'paper' || parsed.theme === 'light' ? parsed.theme : 'dark',
        select: parsed.select === true,
      });
    } catch { /* unreadable prefs fall back to defaults */ }
  }, []);

  const update = useCallback((patch: Partial<ReadingPrefs>) => {
    setPrefs(previous => {
      const next = { ...previous, ...patch };
      try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage may be unavailable */ }
      return next;
    });
  }, []);

  return { prefs, update };
}
