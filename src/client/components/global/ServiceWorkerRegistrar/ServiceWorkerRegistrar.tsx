'use client';

import { useEffect } from 'react';

/**
 * Registers `/push-sw.js` during browser idle time in production so repeat visits
 * get cached immutable static assets without competing with initial LCP.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      process.env.NODE_ENV !== 'production' ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }

    const register = () => {
      void navigator.serviceWorker
        .register('/push-sw.js', { scope: '/' })
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          reg.active?.postMessage({
            type: 'WARM_ASSETS',
            urls: ['/images/studyrooms/scenes/lake-day.webp'],
          });
        })
        .catch(() => undefined);
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(register, { timeout: 4000 });
      return () => {
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(register, 2500);
    return () => {
      window.clearTimeout(timerId);
    };
  }, []);

  return null;
}
