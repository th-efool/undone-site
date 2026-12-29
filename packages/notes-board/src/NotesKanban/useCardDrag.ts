import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import { animate, vibrate } from './motion';

export interface DropTarget {
  /** The primary card being dragged. */
  id: string;
  /** All cards moving together (1 for single drag, N for multi-pick drag). */
  ids: string[];
  column: string;
  /** Optional swimlane row target when Rows view is active. */
  lane?: string;
  /** The card it would land in front of, or null for the end of the column. */
  before: string | null;
  height: number;
}

export interface ColumnDropTarget {
  id: string;
  overId: string;
}

interface Options {
  root: RefObject<HTMLElement | null>;
  track: RefObject<HTMLElement | null>;
  ghostClass: string;
  phone: boolean;
  selectedIds?: ReadonlySet<string>;
  /** Phone only: brings a column into view, by id or as a step from the visible one. */
  showColumn: (column: string | number) => void;
  onDrop: (target: DropTarget) => void;
  onColumnDrop?: (dragId: string, overId: string) => void;
}

/** Stands for a card that does not exist yet: the + button carried to where it should go. */
export const NEW_CARD = '__new';

const HOLD_MS = 260;
const PAGE_MS = 520;

/**
 * Mouse: press and move. Touch: hold, then move, so a plain swipe still scrolls.
 * Caches card vertical midpoints per column on lift so 1,000-card boards stay locked at 60fps.
 */
export function useCardDrag(options: Options) {
  const [target, setTarget] = useState<DropTarget | null>(null);
  const [columnTarget, setColumnTarget] = useState<ColumnDropTarget | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const stopRef = useRef<(() => void) | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const root = optionsRef.current.root.current;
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
    if ((event.target as Element).closest('[data-no-drag]')) return;
    const isNew = event.currentTarget.hasAttribute('data-new-card');
    const cardItem = event.currentTarget.closest<HTMLElement>('[data-card]');
    if (!cardItem && !isNew) return;
    const id = isNew ? NEW_CARD : cardItem!.dataset.card!;
    const el = event.currentTarget;
    const { pointerId, clientX: startX, clientY: startY } = event;
    const touch = event.pointerType !== 'mouse' || optionsRef.current.phone;
    const box = el.getBoundingClientRect();
    let x = startX;
    let y = startY;
    let ghost: HTMLElement | null = null;
    let current: DropTarget | null = null;
    let frame = 0;
    let edgeSince = 0;

    // Cache card vertical midpoints (offsetTop + offsetHeight / 2) per list element on lift.
    const cachedLists = new WeakMap<HTMLElement, { at: number; mids: { id: string; mid: number }[] }>();

    const selected = optionsRef.current.selectedIds;
    const ids = selected && selected.has(id) && selected.size > 1 ? [...selected] : [id];
    const liftedSet = new Set(ids);

    const readListMids = (list: HTMLElement) => {
      let cached = cachedLists.get(list);
      // Cards far down a long list only get their real height once they scroll near.
      if (!cached || Math.abs(list.scrollTop - cached.at) > 200) {
        const mids: { id: string; mid: number }[] = [];
        const nodes = list.querySelectorAll<HTMLElement>('[data-card]');
        for (let i = 0; i < nodes.length; i += 1) {
          const node = nodes[i]!;
          const cid = node.dataset.card!;
          if (!liftedSet.has(cid)) {
            mids.push({ id: cid, mid: node.offsetTop + node.offsetHeight / 2 });
          }
        }
        cached = { at: list.scrollTop, mids };
        cachedLists.set(list, cached);
      }
      return cached.mids;
    };

    const aim = (column: string, before: string | null, lane?: string) => {
      if (
        current &&
        current.column === column &&
        current.before === before &&
        current.lane === lane
      )
        return;
      current = { id, ids, column, lane, before, height: Math.min(box.height, 96) };
      setTarget(current);
    };

    let seen = '';
    const tick = () => {
      const { track, phone, showColumn } = optionsRef.current;
      // A finger that rests needs no new aim, unless something moves under it.
      const spot = `${x} ${y}`;
      if (spot === seen && !edgeSince) {
        frame = requestAnimationFrame(tick);
        return;
      }
      seen = spot;
      const under = document.elementFromPoint(x, y);
      const tab = under?.closest<HTMLElement>('[data-tab]');
      // Over the column names the card gets small, so it does not hide them.
      const size = tab ? 'translateY(58%) scale(0.5)' : 'rotate(1.4deg) scale(1.02)';
      ghost!.style.transform = `translate3d(${x - startX}px, ${y - startY}px, 0) ${size}`;
      const column = under?.closest<HTMLElement>('[data-column]');

      if (tab) {
        if (current?.column !== tab.dataset.tab) {
          vibrate(6);
          showColumn(tab.dataset.tab!);
        }
        aim(tab.dataset.tab!, null);
      } else if (column) {
        const lane = column.dataset.lane;
        const list = column.querySelector<HTMLElement>('[data-list]') ?? (column.hasAttribute('data-list') ? column : null);
        if (list) {
          const listBox = list.getBoundingClientRect();
          const scrolled = list.scrollTop;
          if (y < listBox.top + 48) list.scrollTop -= 10;
          else if (y > listBox.bottom - 48) list.scrollTop += 10;
          if (list.scrollTop !== scrolled) seen = '';
          const middle = y - startY + box.top + box.height / 2;
          const offset = listBox.top - list.scrollTop - list.offsetTop;
          const mids = readListMids(list);
          let beforeId: string | null = null;
          for (let i = 0; i < mids.length; i += 1) {
            if (offset + mids[i]!.mid > middle) {
              beforeId = mids[i]!.id;
              break;
            }
          }
          aim(column.dataset.column!, beforeId, lane);
        } else {
          // Folded tube or empty drop zone
          aim(column.dataset.column!, null, lane);
        }
      } else if (isNew && current) {
        // Carried back down to the buttons: letting go there adds nothing.
        current = null;
        setTarget(null);
      }

      const area = track.current?.getBoundingClientRect();
      const edge = phone ? 36 : 64;
      const side = !area || tab ? 0 : x < area.left + edge ? -1 : x > area.right - edge ? 1 : 0;
      if (!side) edgeSince = 0;
      else if (!phone) {
        track.current!.scrollLeft += side * 14;
        seen = '';
      }
      else if (!edgeSince) edgeSince = performance.now();
      else if (performance.now() - edgeSince > PAGE_MS) {
        vibrate(6);
        showColumn(side);
        edgeSince = performance.now();
      }
      frame = requestAnimationFrame(tick);
    };

    const lift = () => {
      const { root, ghostClass } = optionsRef.current;
      if (!root.current) return;
      draggingRef.current = true;
      ghost = el.cloneNode(true) as HTMLElement;
      ghost.classList.add(ghostClass);
      ghost.setAttribute('aria-hidden', 'true');
      if (ids.length > 1) {
        const badge = document.createElement('span');
        badge.dataset.dragCount = '';
        badge.textContent = `${ids.length} cards`;
        ghost.append(badge);
      }
      Object.assign(ghost.style, {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        transformOrigin: `${startX - box.left}px ${startY - box.top}px`,
      });
      root.current.append(ghost);
      if (touch) vibrate(10);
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
    const matchesPointer = (e: PointerEvent) =>
      pointerId === undefined || e.pointerId === undefined || e.pointerId === pointerId;

    const move = (e: PointerEvent) => {
      if (!matchesPointer(e)) return;
      x = e.clientX;
      y = e.clientY;
      if (ghost) return;
      const distance = Math.hypot(x - startX, y - startY);
      if (touch && !isNew && distance > 8) cancel();
      else if ((!touch || isNew) && distance > 5) lift();
    };
    const drop = async (e: PointerEvent) => {
      if (!matchesPointer(e)) return;
      if (!ghost) return cancel();
      const landing = current;
      stop();
      const swallow = (click: Event) => {
        click.stopPropagation();
        click.preventDefault();
      };
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true), 60);
      if (!landing) return cancel();

      const slot = optionsRef.current.track.current?.querySelector('[data-slot]')?.getBoundingClientRect();
      // A new card opens its field at once: phones only show the keyboard straight after a touch.
      if (slot && !isNew) {
        const to = `translate3d(${slot.left - box.left}px, ${slot.top - box.top}px, 0)`;
        await animate(ghost, [{ transform: ghost.style.transform }, { transform: to }], 170);
      }
      if (!ghost.isConnected) return;
      if (touch) vibrate(6);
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
    const keepText = (e: Event) => e.preventDefault();

    const hold = touch && !isNew ? setTimeout(lift, HOLD_MS) : undefined;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('selectstart', keepText);
    window.addEventListener('dragstart', keepText);
    stopRef.current = finish;
  }, []);

  /** Drags a column header to reorder columns horizontally. */
  const startColumnDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || stopRef.current) return;
    if ((event.target as Element).closest('button, input, textarea, [popover]')) return;
    const colEl = event.currentTarget.closest<HTMLElement>('[data-column]');
    if (!colEl) return;
    const dragId = colEl.dataset.column!;
    const { pointerId, clientX: startX, clientY: startY } = event;
    const touch = event.pointerType !== 'mouse' || optionsRef.current.phone;
    const box = colEl.getBoundingClientRect();
    let x = startX;
    let y = startY;
    let ghost: HTMLElement | null = null;
    let overId: string | null = null;
    let frame = 0;

    const tick = () => {
      const { track } = optionsRef.current;
      ghost!.style.transform = `translate3d(${x - startX}px, ${y - startY}px, 0) rotate(1deg)`;
      const area = track.current?.getBoundingClientRect();
      if (area) {
        if (x < area.left + 64) track.current!.scrollLeft -= 14;
        else if (x > area.right - 64) track.current!.scrollLeft += 14;
      }
      const under = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-column]');
      const nextOver = under && under.dataset.column && under.dataset.column !== dragId ? under.dataset.column : null;
      if (nextOver && nextOver !== overId) {
        overId = nextOver;
        setColumnTarget({ id: dragId, overId: nextOver });
      }
      frame = requestAnimationFrame(tick);
    };

    const lift = () => {
      const { root, ghostClass } = optionsRef.current;
      if (!root.current) return;
      draggingRef.current = true;
      ghost = colEl.cloneNode(true) as HTMLElement;
      ghost.classList.add(ghostClass);
      ghost.setAttribute('aria-hidden', 'true');
      Object.assign(ghost.style, {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${Math.min(box.height, 360)}px`,
        overflow: 'hidden',
      });
      root.current.append(ghost);
      setColumnTarget({ id: dragId, overId: dragId });
      if (touch) vibrate(10);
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
      draggingRef.current = false;
    };
    const finish = () => {
      stop();
      ghost?.remove();
      stopRef.current = null;
      setColumnTarget(null);
    };
    const cancel = () => finish();
    const matchesPointer = (e: PointerEvent) =>
      pointerId === undefined || e.pointerId === undefined || e.pointerId === pointerId;

    const move = (e: PointerEvent) => {
      if (!matchesPointer(e)) return;
      x = e.clientX;
      y = e.clientY;
      if (ghost) return;
      const dist = Math.hypot(x - startX, y - startY);
      if (touch && dist > 8) cancel();
      else if (!touch && dist > 6) lift();
    };
    const drop = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const targetCol = overId;
      const hadGhost = Boolean(ghost);
      finish();
      if (hadGhost && targetCol && targetCol !== dragId) {
        optionsRef.current.onColumnDrop?.(dragId, targetCol);
      }
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !ghost) return;
      e.stopPropagation();
      cancel();
    };
    const keepText = (e: Event) => e.preventDefault();

    const hold = touch ? setTimeout(lift, HOLD_MS) : undefined;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('selectstart', keepText);
    stopRef.current = finish;
  }, []);

  return { target, columnTarget, startDrag, startColumnDrag };
}
