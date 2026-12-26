import { useEffect, useRef } from 'react';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { takeLeft } from './left';

const STILL_HERE_MS = 4 * 60_000;
const post = (body: object) => {
  const left = takeLeft();
  return fetch(apiUrl('/api/social/sitting'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', keepalive: true, body: JSON.stringify(left.length ? { ...body, left } : body),
    // Watching goes on without it; the next sign of life tries again.
  }).catch(() => undefined);
};

/** The player's sign of life: friends see that somebody is here, never what they watch. */
export function useSitting(active: boolean) {
  const sat = useRef(false);
  useEffect(() => {
    if (!active) return;
    const say = () => { sat.current = true; void post({}); };
    const first = window.setTimeout(say, 0);
    const again = window.setInterval(say, STILL_HERE_MS);
    return () => { window.clearTimeout(first); window.clearInterval(again); };
  }, [active]);
  useEffect(() => {
    const leave = () => { if (sat.current) { sat.current = false; void post({ leaving: true }); } };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, []);
}
