import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';

/** The player lies on its side inside an upright phone. */
export const Turned = createContext(false);
export const useTurned = () => useContext(Turned);

/** Where a finger is on the player itself, whichever way it lies. */
export const spot = (turned: boolean, { clientX, clientY }: { clientX: number; clientY: number }) => (
  turned ? { x: clientY, y: window.innerWidth - clientX } : { x: clientX, y: clientY }
);

/** Left edge and width of something on the player itself. */
export const across = (turned: boolean, element: Element) => {
  const box = element.getBoundingClientRect();
  return turned ? { left: box.top, width: box.height } : { left: box.left, width: box.width };
};

const UPRIGHT = '(orientation: portrait) and (pointer: coarse)';
const subscribe = (onChange: () => void) => {
  const query = window.matchMedia?.(UPRIGHT);
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
};

/** A phone held upright. A narrow window on a computer is not one. */
export const useHeldUpright = () => useSyncExternalStore(subscribe, () => Boolean(window.matchMedia?.(UPRIGHT).matches), () => false);

const lockSideways = async () => {
  const orientation = window.screen?.orientation as (ScreenOrientation & { lock?: (to: string) => Promise<void> }) | undefined;
  if (!orientation?.lock || !document.fullscreenEnabled) return;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await orientation.lock('landscape');
  } catch {
    // Not allowed here: the player lies on its side by itself.
  }
};

/** Turns the whole screen where the browser can do that. It only listens to a real touch, so the first one asks. */
export function useSidewaysScreen(upright: boolean) {
  useEffect(() => {
    if (!upright) return;
    const ask = () => void lockSideways();
    // Opened by a tap on another page, that tap still counts.
    if ((navigator as { userActivation?: { isActive: boolean } }).userActivation?.isActive) ask();
    window.addEventListener('pointerup', ask, { once: true });
    return () => window.removeEventListener('pointerup', ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit: leaving full screen on purpose is not undone
  }, []);
}
