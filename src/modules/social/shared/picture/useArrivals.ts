'use client';

import { useEffect, useState } from 'react';

const KEY = 'undone_photo';

/** Who got into today's photo since this browser last showed it, so that they turn from pencil to colour in front of me. */
export function useArrivals(done: readonly string[]): ReadonlySet<string> {
  const [arrived, setArrived] = useState<ReadonlySet<string>>(new Set());
  const list = done.join();
  useEffect(() => {
    const day = new Date().toDateString();
    let seen: { day?: string; done?: string[] } = {};
    try { seen = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* Nothing kept: nobody is new. */ }
    const now = list ? list.split(',') : [];
    const fresh = seen.day === day ? now.filter((id) => !seen.done?.includes(id)) : [];
    localStorage.setItem(KEY, JSON.stringify({ day, done: now }));
    if (!fresh.length) return;
    const later = window.setTimeout(() => setArrived(new Set(fresh)), 0);
    return () => window.clearTimeout(later);
  }, [list]);
  return arrived;
}
