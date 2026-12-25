'use client';

import { useEffect, useState } from 'react';

/** How far this device's clock is from the server's. Two friends look at the same clock, also when one of their phones is off. */
let skew = 0;
const NOTICE_MS = 2500;
/** Takes the time an answer was sent from its header, which only knows whole seconds. */
export function setServerTime(date: string | null, now = Date.now()) {
  const off = Date.parse(date ?? '') - now;
  if (!Number.isNaN(off)) skew = Math.abs(off) > NOTICE_MS ? off : 0;
}
export const serverNow = () => Date.now() + skew;

/** Always worked out from when it ends, never counted down, so it is right after a laptop wakes up. */
export const leftOf = (endsAt: string, now: number) => Math.max(0, Date.parse(endsAt) - now);
export const isOver = (endsAt: string, now: number) => leftOf(endsAt, now) === 0;
/** "14:20", "0:07". */
export function clockText(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
const plural = (count: number) => `${count} minute${count === 1 ? '' : 's'}`;
/** "14 minutes", "1 minute", and seconds at the very end. */
export const minutesText = (ms: number) => (ms < 60_000 ? 'less than a minute' : plural(Math.floor(ms / 60_000)));
/** Whole minutes somebody was there, up to the end. */
export const stayed = ({ startedAt, endsAt }: { startedAt: string; endsAt: string }, now: number) => Math.floor((Math.min(now, Date.parse(endsAt)) - Date.parse(startedAt)) / 60_000);

/** The time, once every `step`. Looks again as soon as the page is back in sight. */
export function useNow(step = 1000, active = true): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!active) return;
    let timer = 0;
    const tick = () => {
      window.clearTimeout(timer);
      const at = serverNow();
      setNow(at);
      timer = window.setTimeout(tick, step - (at % step) + 4);
    };
    timer = window.setTimeout(tick, 0);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', tick); };
  }, [step, active]);
  return now;
}
