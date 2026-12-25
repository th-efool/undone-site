import { useRef } from 'react';
import type { MenuSpot } from '@/src/client/components/ui/PaperMenu';

const HOLD_MS = 450;
/** Right-click, the menu key and, on touch, holding still: all open the same menu. */
export function useLongPress(open: (at: MenuSpot, target: HTMLElement) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const opened = useRef(false);
  const stop = () => clearTimeout(timer.current);
  return {
    onPointerDown: (event: React.PointerEvent) => {
      opened.current = false;
      if (event.pointerType !== 'touch') return;
      const at = { x: event.clientX, y: event.clientY };
      const target = event.target as HTMLElement;
      start.current = at;
      stop();
      timer.current = setTimeout(() => { opened.current = true; navigator.vibrate?.(8); open(at, target); }, HOLD_MS);
    },
    onPointerMove: (event: React.PointerEvent) => { if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 10) stop(); },
    onPointerUp: stop,
    onPointerCancel: stop,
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
