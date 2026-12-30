import { useEffect, useRef } from 'react';
import { carry, type Load } from '@/src/client/feel/carry';
import { holdPage, swallowClick } from '@/src/client/feel/still';
import type { MenuSpot } from '@/src/client/components/ui/PaperMenu';

const HOLD_MS = 450;
/**
 * Right-click, the menu key and, on touch, holding still: all open the same menu.
 * With `lift` a finger that moves on after that takes the thing with it, and the menu goes away again.
 */
export function useLongPress(open: (at: MenuSpot, target: HTMLElement) => void, lift?: (target: HTMLElement) => Load | null) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const opened = useRef(false);
  const free = useRef<(() => void) | null>(null);
  const stop = () => clearTimeout(timer.current);
  const letGo = () => { stop(); free.current?.(); free.current = null; };
  useEffect(() => () => { clearTimeout(timer.current); free.current?.(); }, []);
  return {
    onPointerDown: (event: React.PointerEvent) => {
      opened.current = false;
      if (event.pointerType !== 'touch') return;
      const at = { x: event.clientX, y: event.clientY };
      const target = event.target as HTMLElement;
      start.current = at;
      letGo();
      timer.current = setTimeout(() => { opened.current = true; if (lift) free.current = holdPage(); navigator.vibrate?.(8); open(at, target); }, HOLD_MS);
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) < 10) return;
      stop();
      if (!free.current) return;
      const load = lift?.(event.target as HTMLElement);
      if (load) carry({ x: event.clientX, y: event.clientY, pointerId: event.pointerId, touch: true }, load);
      letGo();
    },
    // The menu has come up under the finger: letting go must not press what is there now.
    onPointerUp: () => { if (opened.current) swallowClick(); letGo(); },
    onPointerCancel: letGo,
    // The finger that opened the menu also ends as a click.
    onClickCapture: (event: React.MouseEvent) => { if (opened.current) { opened.current = false; event.preventDefault(); event.stopPropagation(); } },
    onContextMenu: (event: React.MouseEvent) => {
      const target = event.target as HTMLElement;
      event.preventDefault();
      stop();
      if (!opened.current) open(event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : target, target);
    },
  };
}
