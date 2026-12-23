import { useCallback, useEffect, useRef, useState } from 'react';
import { whenOpen } from '../pageOpen';
import { WORLDS, worldFor } from './worlds';

const HOLD = 6200;
const TYPE = 48;
const ERASE = 14;
/** A world is two pictures: the place, and her in it. */
const PICTURES = 2;

/**
 * The search box types something big to learn, then the page becomes the place it leads to.
 * Only the first world is in the page to begin with. The others are fetched one after another once it is open, and none is
 * shown before both its pictures are there.
 * It waits while the visitor is using the box or cannot see it, and stops once they have chosen for themselves.
 */
export function useWorlds() {
  const root = useRef<HTMLDivElement>(null);
  const [{ at, was }, setWorld] = useState<{ at: number; was: number | null }>({ at: 0, was: null });
  const [typed, setTyped] = useState(WORLDS[0].goal);
  const chosen = useRef(false);
  const now = useRef(0);

  const [held, setHeld] = useState<number[]>([0]);
  const loaded = useRef<number[]>([PICTURES]);
  const wanted = useRef<number | null>(null);
  const hold = useCallback((index: number) => setHeld((old) => (old.includes(index) ? old : [...old, index])), []);

  const show = useCallback((next: number) => {
    if ((loaded.current[next] ?? 0) < PICTURES) {
      wanted.current = next;
      hold(next);
      return;
    }
    wanted.current = null;
    if (next === now.current) return;
    setWorld({ at: next, was: now.current });
    now.current = next;
  }, [hold]);

  const arrived = useCallback((index: number) => {
    loaded.current[index] = (loaded.current[index] ?? 0) + 1;
    if (loaded.current[index] !== PICTURES || index === 0) return;
    if (wanted.current === index) show(index);
    const next = WORLDS.findIndex((_, world) => world > 0 && !loaded.current[world]);
    if (next > 0) hold(next);
  }, [hold, show]);
  useEffect(() => whenOpen(() => hold(1)), [hold]);

  const choose = useCallback((next: number) => { chosen.current = true; setTyped(WORLDS[next].goal); show(next); }, [show]);
  /** Follow what the visitor types. */
  const follow = useCallback((text: string) => { const next = worldFor(text); if (next >= 0) choose(next); }, [choose]);

  useEffect(() => {
    const node = root.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = 0;
    let seen = true;
    const busy = () => {
      const box = node.querySelector('textarea');
      return !seen || document.hidden || Boolean(box && (box.value || box === document.activeElement));
    };
    const wait = (ms: number, then: () => void) => { timer = window.setTimeout(() => { if (!chosen.current) then(); }, ms); };
    const rest = () => wait(HOLD, () => (busy() ? rest() : erase(WORLDS[now.current].goal.length)));
    const erase = (left: number) => {
      const { goal } = WORLDS[now.current];
      setTyped(`${goal.slice(0, left)}|`);
      if (left > 0) wait(ERASE, () => erase(left - 1));
      else wait(260, () => type(1, (now.current + 1) % WORLDS.length));
    };
    const type = (count: number, next: number) => {
      const { goal } = WORLDS[next];
      setTyped(count < goal.length ? `${goal.slice(0, count)}|` : goal);
      if (count < goal.length) wait(TYPE, () => type(count + 1, next));
      else wait(220, () => { show(next); rest(); });
    };
    const watch = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; }, { threshold: 0.35 });
    watch.observe(node);
    const close = whenOpen(rest);
    return () => { close(); window.clearTimeout(timer); watch.disconnect(); };
  }, [show]);

  return { root, at, was, held, arrived, typed, choose, follow };
}
