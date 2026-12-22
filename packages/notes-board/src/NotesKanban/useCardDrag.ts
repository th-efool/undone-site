import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import { animate } from './motion';

export interface DropTarget {
  /** The card being dragged. */
  id: string;
  column: string;
  /** The card it would land in front of, or null for the end of the column. */
  before: string | null;
  height: number;
}

interface Options {
  root: RefObject<HTMLElement | null>;
  track: RefObject<HTMLElement | null>;
  ghostClass: string;
  phone: boolean;
  /** Phone only: brings a column into view, by id or as a step from the visible one. */
  showColumn: (column: string | number) => void;
  onDrop: (target: DropTarget) => void;
}

const HOLD_MS = 260;
const PAGE_MS = 550;

/**
 * Mouse: press and move. Touch: hold, then move, so a plain swipe still scrolls.
 * The dragged card stays mounted (hidden) because a phone ends the touch when its element goes away.
 */
export function useCardDrag(options: Options) {
  const [target, setTarget] = useState<DropTarget | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const stopRef = useRef<(() => void) | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const root = optionsRef.current.root.current;
    // Has to be in place before the touch starts, or the browser ignores preventDefault.
    const block = (event: Event) => {
      if (draggingRef.current) event.preventDefault();
    };
    root?.addEventListener('touchmove', block, { passive: false });
    root?.addEventListener('contextmenu', block);
    return () => {
      root?.removeEventListener('touchmove', block);
      root?.removeEventListener('contextmenu', block);
      stopRef.current?.();
    };
  }, []);

  const startDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || stopRef.current) return;
    const el = event.currentTarget;
    const id = el.closest<HTMLElement>('[data-card]')!.dataset.card!;
    const { pointerId, clientX: startX, clientY: startY } = event;
    const touch = event.pointerType !== 'mouse';
    const box = el.getBoundingClientRect();
    let x = startX;
    let y = startY;
    let ghost: HTMLElement | null = null;
    let current: DropTarget | null = null;
    let frame = 0;
    let edgeSince = 0;

    const aim = (column: string, before: string | null) => {
      if (current && current.column === column && current.before === before) return;
      current = { id, column, before, height: box.height };
      setTarget(current);
    };

    const tick = () => {
      const { track, phone, showColumn } = optionsRef.current;
      ghost!.style.transform = `translate(${x - startX}px, ${y - startY}px) scale(1.02)`;
      const under = document.elementFromPoint(x, y);
      const tab = under?.closest<HTMLElement>('[data-tab]');
      const column = under?.closest<HTMLElement>('[data-column]');

      if (tab) {
        if (current?.column !== tab.dataset.tab) showColumn(tab.dataset.tab!);
        aim(tab.dataset.tab!, null);
      } else if (column) {
        const list = column.querySelector<HTMLElement>('[data-list]');
        if (list) {
          const listBox = list.getBoundingClientRect();
          if (y < listBox.top + 48) list.scrollTop -= 8;
          else if (y > listBox.bottom - 48) list.scrollTop += 8;
          const middle = y - startY + box.top + box.height / 2;
          const offset = listBox.top - list.scrollTop - list.offsetTop;
          const next = [...list.querySelectorAll<HTMLElement>('[data-card]:not([data-lifted])')].find(
            (card) => offset + card.offsetTop + card.offsetHeight / 2 > middle,
          );
          aim(column.dataset.column!, next?.dataset.card ?? null);
        } else {
          aim(column.dataset.column!, null);
        }
      }

      const area = track.current?.getBoundingClientRect();
      const edge = phone ? 32 : 64;
      const side = !area || tab ? 0 : x < area.left + edge ? -1 : x > area.right - edge ? 1 : 0;
      if (!side) edgeSince = 0;
      else if (!phone) track.current!.scrollLeft += side * 12;
      else if (!edgeSince) edgeSince = performance.now();
      else if (performance.now() - edgeSince > PAGE_MS) {
        showColumn(side);
        edgeSince = 0;
      }
      frame = requestAnimationFrame(tick);
    };

    const lift = () => {
      const { root, ghostClass } = optionsRef.current;
      draggingRef.current = true;
      ghost = el.cloneNode(true) as HTMLElement;
      ghost.classList.add(ghostClass);
      ghost.setAttribute('aria-hidden', 'true');
      Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` });
      root.current!.append(ghost);
      if (touch) navigator.vibrate?.(8);
      frame = requestAnimationFrame(tick);
    };

    const stop = () => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('selectstart', keepText);
      window.removeEventListener('dragstart', keepText);
      draggingRef.current = false;
    };
    const finish = () => {
      stop();
      ghost?.remove();
      stopRef.current = null;
    };
    const cancel = () => {
      finish();
      setTarget(null);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      if (ghost) return;
      const distance = Math.hypot(x - startX, y - startY);
      if (touch && distance > 8) cancel();
      else if (!touch && distance > 5) lift();
    };
    const drop = async (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (!ghost || !current) return cancel();
      const landing = current;
      stop();
      // The press that ends a drag is not a click on the card.
      const swallow = (click: Event) => {
        click.stopPropagation();
        click.preventDefault();
      };
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true), 60);

      const slot = optionsRef.current.track.current?.querySelector('[data-slot]')?.getBoundingClientRect();
      if (slot) {
        const to = `translate(${slot.left - box.left}px, ${slot.top - box.top}px)`;
        await animate(ghost, [{ transform: ghost.style.transform }, { transform: to }], 200);
      }
      if (!ghost.isConnected) return;
      flushSync(() => {
        setTarget(null);
        optionsRef.current.onDrop(landing);
      });
      finish();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !ghost) return;
      e.stopPropagation();
      cancel();
    };

    // Selecting text or the browser's own drag would cancel the pointer.
    const keepText = (e: Event) => e.preventDefault();

    const hold = touch ? setTimeout(lift, HOLD_MS) : undefined;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('selectstart', keepText);
    window.addEventListener('dragstart', keepText);
    stopRef.current = finish;
  }, []);

  return { target, startDrag };
}
