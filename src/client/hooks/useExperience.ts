'use client';

import { useSyncExternalStore } from 'react';
import { isNativeApp } from '@/src/client/utils/isNative';

export type Experience = 'desktop' | 'mobile';

const MOBILE_BREAKPOINT = 768;

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

/** Turning a phone sideways on Play must not swap the player and restart the video. */
function isSidewaysPhoneOnPlay(): boolean {
  return window.location.pathname === '/play' && window.innerHeight <= 500 && navigator.maxTouchPoints > 0;
}

function getSnapshot(): Experience {
  return isNativeApp() || window.innerWidth <= MOBILE_BREAKPOINT || isSidewaysPhoneOnPlay() ? 'mobile' : 'desktop';
}

const getServerSnapshot = (): Experience => 'desktop';

/**
 * `'mobile'` inside the Capacitor app or at widths up to 768px (and on a sideways phone on /play), else `'desktop'`.
 *
 * The server and the hydration pass use `'desktop'`. After that the real value is known on the first render,
 * so client-side navigation on a phone never mounts the desktop screen first.
 */
export function useExperience(): Experience {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
