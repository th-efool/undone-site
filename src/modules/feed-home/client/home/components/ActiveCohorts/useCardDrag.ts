import { useEffect, useRef, type DragEvent, type MouseEvent, type PointerEvent } from 'react';
import { hang, play, sparks, SPRING, still } from '@undone/notes-board/feel';

const SLOP = 6;
/** A target pulls from this far away. */
const REACH = 26;

/**
 * Picks up a card with the mouse, lets it swing from the pointer and drops it on another element.
 * Goes on the element whose children are the cards. A touch keeps scrolling the page.
 */
export function useCardDrag({ target, onDrop, disabled }: {
  /** Where the cards can go. */
  target: () => HTMLElement | null;
  onDrop: (index: number) => void;
  disabled?: boolean;
}) {
  const held = useRef<{ card: HTMLElement; index: number; x: number; y: number; dx: number; dy: number; on: boolean; near: boolean; frame: number; swing: ReturnType<typeof hang> } | null>(null);
  const dragged = useRef(false);

  const put = () => {
    const now = held.current;
    held.current = null;
    if (!now) return;
    cancelAnimationFrame(now.frame);
    now.card.style.cssText = '';
    const goal = target();
    goal?.removeAttribute('data-wanted');
    goal?.removeAttribute('data-near');
    document.body.style.removeProperty('cursor');
  };
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && held.current?.on) put(); };
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('keydown', escape); put(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads refs only
  }, []);

  const draw = () => {
    const now = held.current;
    if (!now?.on) return;
    const { angle } = now.swing.step();
    now.card.style.transform = `translate(${now.dx}px, ${now.dy}px) rotate(${angle.toFixed(2)}deg) scale(${now.near ? 0.6 : 1.04})`;
    now.frame = requestAnimationFrame(draw);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    dragged.current = false;
    if (disabled || event.button !== 0 || event.pointerType === 'touch' || (event.target as Element).closest('button, input, select, [role="dialog"], [role="menu"]')) return;
    const card = [...event.currentTarget.children].find((child) => child.contains(event.target as Node)) as HTMLElement | undefined;
    if (!card) return;
    held.current = { card, index: [...event.currentTarget.children].indexOf(card), x: event.clientX, y: event.clientY, dx: 0, dy: 0, on: false, near: false, frame: 0, swing: hang(9) };
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const now = held.current;
    if (!now) return;
    if (!event.buttons) { put(); return; }
    const [dx, dy] = [event.clientX - now.x, event.clientY - now.y];
    if (!now.on) {
      if (Math.hypot(dx, dy) < SLOP) return;
      now.on = dragged.current = true;
      const box = now.card.getBoundingClientRect();
      Object.assign(now.card.style, { position: 'relative', zIndex: '50', pointerEvents: 'none', transformOrigin: `${now.x - box.left}px ${now.y - box.top}px`, filter: 'drop-shadow(0 18px 22px rgb(8 20 61 / 28%))' });
      document.body.style.cursor = 'grabbing';
      target()?.setAttribute('data-wanted', '');
      try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* released */ }
      now.frame = requestAnimationFrame(draw);
    }
    now.swing.push(dx - now.dx);
    [now.dx, now.dy] = [dx, dy];
    const goal = target()?.getBoundingClientRect();
    now.near = Boolean(goal && event.clientX > goal.left - REACH && event.clientX < goal.right + REACH && event.clientY > goal.top - REACH && event.clientY < goal.bottom + REACH);
    target()?.toggleAttribute('data-near', now.near);
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const now = held.current;
    if (!now) return;
    const { on, near, card, index } = now;
    const from = card.style.transform;
    put();
    if (!on) return;
    if (event.type === 'pointerup' && near) {
      const goal = target();
      if (goal) {
        const { left, top, width, height } = goal.getBoundingClientRect();
        play(goal, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: 0.35 }, { transform: 'scale(1)' }], 420, SPRING);
        sparks(left + width / 2, top + height / 2, ['#1f2a8f', '#ffd477', '#b93822', '#2a5a41']);
      }
      onDrop(index);
    } else if (!still()) play(card, [{ transform: from }, { transform: 'none' }], 460, SPRING);
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
    onDragStart: (event: DragEvent) => event.preventDefault(),
    /** Letting go of a card is not a click on its link. */
    onClickCapture: (event: MouseEvent) => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } },
  };
}
