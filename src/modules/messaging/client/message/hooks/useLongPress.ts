import { useRef, type TouchEvent } from 'react';

const HOLD_MS = 450;
const MOVE_TOLERANCE = 10;

/** Touch handlers that call `onHold` after a still press. iOS fires no contextmenu event, so it cannot be relied on. */
export function useLongPress(onHold: (point: { x: number; y: number }) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);

  const cancel = () => clearTimeout(timer.current);

  return {
    onTouchStart(event: TouchEvent) {
      const { clientX: x, clientY: y } = event.touches[0];
      start.current = { x, y };
      held.current = false;
      cancel();
      if (event.touches.length > 1) return;
      timer.current = setTimeout(() => {
        held.current = true;
        onHold({ x, y });
      }, HOLD_MS);
    },
    onTouchMove(event: TouchEvent) {
      const { clientX, clientY } = event.touches[0];
      if (Math.hypot(clientX - start.current.x, clientY - start.current.y) > MOVE_TOLERANCE) cancel();
    },
    onTouchEnd(event: TouchEvent) {
      cancel();
      // Lifting the finger must not click what the hold just opened.
      if (held.current && event.cancelable) event.preventDefault();
    },
    onTouchCancel: cancel,
  };
}
