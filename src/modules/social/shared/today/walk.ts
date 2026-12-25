import { flushSync } from 'react-dom';

const WALK_MS = 560;
const LOAD_MS = 500;

/** Swaps what the pane shows. People who stand in both views walk to their new place; everything else fades over. */
export function walk(change: () => void) {
  if (!document.startViewTransition || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  const going = document.startViewTransition(() => flushSync(change));
  going.ready.then(() => {
    for (const { effect } of document.getAnimations()) {
      if ((effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition')) effect!.updateTiming({ duration: WALK_MS, easing: 'cubic-bezier(0.3, 0.1, 0.1, 1)' });
    }
  }, () => undefined);
}

/** Has a picture ready before it is shown, so that nobody walks into an empty place. Never waits long. */
export async function ready(...pictures: string[]) {
  const load = Promise.all(pictures.map((src) => { const image = new Image(); image.src = src; return image.decode().catch(() => undefined); }));
  await Promise.race([load, new Promise((resolve) => window.setTimeout(resolve, LOAD_MS))]);
}
