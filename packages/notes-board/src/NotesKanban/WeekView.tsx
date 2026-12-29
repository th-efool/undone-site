'use client';
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ChevronLeft, ChevronRight, ChevronUp, Clock, Plus, X } from 'lucide-react';
import {
  DEFAULT_DAY_LIMIT_MINUTES,
  columnHue,
  dueDay,
  formatDue,
  formatLength,
  hueStyle,
  isFinishingColumn,
  parseIsoDay,
  toIsoDay,
  type BoardLabel,
  type Card,
  type CardId,
  type Column,
} from './board';
import { flushSync } from 'react-dom';
import { animate, reducedMotion, vibrate } from './motion';
import type { MenuAnchor } from './FloatingMenu';
import styles from './NotesKanban.module.css';

const START_HOUR = 8;
const END_HOUR = 22; // 8am to 10pm (14 hours)
const HOUR_PX = 46;
/** How much of the closed tray shows; the same as `--peek` in the styles. */
const TRAY_PEEK = 50;
const DAY_LIMIT_OPTIONS = [120, 180, 240, 360, 480];

export function parsePlannedAt(plannedAt?: string): { day: string; hourFloat: number } | null {
  if (!plannedAt || !/^\d{4}-\d{2}-\d{2}/.test(plannedAt)) return null;
  const day = plannedAt.slice(0, 10);
  if (!plannedAt.includes('T')) return { day, hourFloat: 9 };
  const [hh, mm] = plannedAt.slice(11, 16).split(':').map(Number);
  if (!Number.isFinite(hh)) return { day, hourFloat: 9 };
  return {
    day,
    hourFloat: (hh ?? 9) + (mm ?? 0) / 60,
  };
}

export function formatHourFloat(h: number): string {
  const whole = Math.floor(h);
  const mins = Math.round((h - whole) * 60);
  const hr12 = whole % 12 || 12;
  const suffix = whole < 12 ? 'am' : 'pm';
  return mins ? `${hr12}:${String(mins).padStart(2, '0')}${suffix}` : `${hr12}${suffix}`;
}

export function buildPlannedIso(day: string, hourFloat: number): string {
  const clamped = Math.max(START_HOUR, Math.min(END_HOUR - 0.5, Math.round(hourFloat * 2) / 2));
  const hh = Math.floor(clamped);
  const mm = Math.round((clamped - hh) * 60);
  return `${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Where a card sits on the day: early and late ones stay at the edge they are past. */
const topOf = (hourFloat: number) =>
  (Math.max(START_HOUR, Math.min(END_HOUR - 0.5, hourFloat)) - START_HOUR) * HOUR_PX;

/** Lifting the finger after a drag also counts as a tap; this one is not meant. */
function swallowClick() {
  const swallow = (click: Event) => {
    click.stopPropagation();
    click.preventDefault();
  };
  window.addEventListener('click', swallow, true);
  setTimeout(() => window.removeEventListener('click', swallow, true), 60);
}

const dayAt = (weekOffset: number, index: number) => {
  const now = new Date();
  return toIsoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + weekOffset * 7 + index));
};

interface PlannedCard {
  card: Card;
  hourFloat: number;
  /** Cards at the same time share the width of the day. */
  left: number;
  width: number;
}

export function placeSideBySide(events: { card: Card; hourFloat: number }[]): PlannedCard[] {
  const placed: PlannedCard[] = [];
  let group: { event: { card: Card; hourFloat: number }; lane: number }[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const { event, lane } of group) {
      placed.push({ ...event, left: lane / ends.length, width: 1 / ends.length });
    }
    group = [];
    ends = [];
  };
  for (const event of [...events].sort((a, b) => a.hourFloat - b.hourFloat)) {
    const start = topOf(event.hourFloat);
    if (ends.length && Math.max(...ends) <= start) close();
    let lane = ends.findIndex((end) => end <= start);
    if (lane < 0) lane = ends.length;
    ends[lane] = start + Math.max(26, ((event.card.minutes || 30) / 60) * HOUR_PX);
    group.push({ event, lane });
  }
  close();
  return placed;
}

const sideBySide = ({ left, width }: PlannedCard): CSSProperties => ({
  left: `calc(3px + ${left} * (100% - 6px))`,
  right: 'auto',
  width: `calc(${width} * (100% - 6px) - ${width < 1 ? 2 : 0}px)`,
});

/** When the last planned card of a day ends. It can be past the end of the day. */
function freeFrom(cards: readonly Card[], day: string, now: Date): number {
  let end = day === toIsoDay(now) ? Math.max(9, now.getHours() + now.getMinutes() / 60) : 9;
  for (const card of cards) {
    const planned = parsePlannedAt(card.plannedAt);
    if (planned?.day === day && !card.archivedAt) end = Math.max(end, planned.hourFloat + (card.minutes || 30) / 60);
  }
  return Math.ceil(end * 2) / 2;
}

/** The first free half hour on a day, never one that has passed. */
export const nextFreeHour = (cards: readonly Card[], day: string, now = new Date()): number =>
  Math.min(END_HOUR - 0.5, freeFrom(cards, day, now));

/** New times for cards whose day has passed: the first days from today with room for them. */
export function planAgain(
  missed: readonly Card[],
  cards: readonly Card[],
  dayLimit: number,
  now = new Date(),
): Map<CardId, string> {
  const times = new Map<CardId, string>();
  let busy = cards.filter((card) => !missed.includes(card));
  const urgentFirst = [...missed].sort((a, b) =>
    `${dueDay(a) || '9'}${a.plannedAt}`.localeCompare(`${dueDay(b) || '9'}${b.plannedAt}`),
  );
  for (const card of urgentFirst) {
    const minutes = card.minutes || 30;
    for (let ahead = 0; ahead < 60; ahead += 1) {
      const day = toIsoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead));
      const planned = busy
        .filter((other) => parsePlannedAt(other.plannedAt)?.day === day)
        .reduce((sum, other) => sum + (other.minutes || 30), 0);
      const hour = freeFrom(busy, day, now);
      if ((planned && planned + minutes > dayLimit) || hour + minutes / 60 > END_HOUR) continue;
      const plannedAt = buildPlannedIso(day, hour);
      times.set(card.id, plannedAt);
      busy = [...busy, { ...card, plannedAt }];
      break;
    }
  }
  return times;
}

/** Sits over a button's words, so a press opens the system's own list. */
function DayLimitSelect({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  return (
    <select
      className={styles.overSelect}
      aria-label="Daily limit"
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
    >
      {[...new Set([...DAY_LIMIT_OPTIONS, value])]
        .sort((a, b) => a - b)
        .map((minutes) => (
          <option key={minutes} value={minutes}>
            {formatLength(minutes)} a day
          </option>
        ))}
    </select>
  );
}

interface WeekViewProps {
  cards: Card[];
  columns: Column[];
  labelsMap: ReadonlyMap<string, BoardLabel>;
  dayLimitMinutes?: number;
  phone: boolean;
  isReadOnly: boolean;
  onPlanCard: (cardId: CardId, plannedAt: string | undefined, defaultMinutes?: number) => void;
  onSetDayLimit?: (minutes: number) => void;
  onOpenCard: (card: Card, event?: MouseEvent<HTMLElement>) => void;
  onCardMenu?: (card: Card, anchor: MenuAnchor) => void;
  onPlanMany?: (times: Map<CardId, string>) => void;
  onSetLength?: (cardId: CardId, minutes: number) => void;
  /** Writes a card straight onto a time. */
  onAddAt?: (text: string, plannedAt: string) => void;
  /** Phone: the day on screen. */
  onShowDay?: (day: string) => void;
}

export function WeekView({
  cards,
  columns,
  labelsMap,
  dayLimitMinutes = DEFAULT_DAY_LIMIT_MINUTES,
  phone,
  isReadOnly,
  onPlanCard,
  onSetDayLimit,
  onOpenCard,
  onCardMenu,
  onPlanMany,
  onSetLength,
  onAddAt,
  onShowDay,
}: WeekViewProps) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [pickedTrayCardId, setPickedTrayCardId] = useState<CardId | null>(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const [dragOverSlot, setDragOverSlot] = useState<{ day: string; hour: number } | 'tray' | null>(null);
  const [resizing, setResizing] = useState<{ id: CardId; minutes: number } | null>(null);
  const [writeAt, setWriteAt] = useState<{ day: string; hour: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const dayRef = useRef<HTMLDivElement>(null);
  const hoursRef = useRef<HTMLDivElement>(null);
  const shownDay = phone ? dayAt(weekOffset, selectedDayIdx) : '';

  /** Brings a time into view, a little below the top. */
  const showHour = (hourFloat: number, smooth: boolean) =>
    hoursRef.current?.scrollTo?.({
      top: Math.max(0, topOf(hourFloat) - HOUR_PX * 1.5),
      behavior: smooth && !reducedMotion() ? 'smooth' : 'auto',
    });

  // Today opens at the present hour.
  useLayoutEffect(() => {
    const now = new Date();
    if (shownDay === toIsoDay(now)) showHour(now.getHours(), false);
  }, [shownDay]);

  useLayoutEffect(() => {
    if (shownDay) onShowDay?.(shownDay);
  }, [shownDay, onShowDay]);

  const days = useMemo(() => {
    const now = new Date();
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate() + weekOffset * 7);
    const todayIso = toIsoDay(now);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      const iso = toIsoDay(d);
      return {
        date: d,
        iso,
        isToday: iso === todayIso,
        shortWeekday: d.toLocaleDateString('en-US', { weekday: 'short' }),
        dayNum: d.getDate(),
        headerLabel: d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' }),
      };
    });
  }, [weekOffset]);

  const colMap = useMemo(() => new Map(columns.map((c, idx) => [c.id, { col: c, idx }])), [columns]);

  const openCards = useMemo(
    () =>
      cards
        .filter((c) => !c.archivedAt && !isFinishingColumn(colMap.get(c.column)?.col))
        // The day shows the length a card is being pulled to.
        .map((c) => (c.id === resizing?.id ? { ...c, minutes: resizing.minutes } : c)),
    [cards, colMap, resizing],
  );
  // A card that lands on the shown day comes into view.
  const onDayRef = useRef<{ day: string; ids: Set<string> } | null>(null);
  useLayoutEffect(() => {
    if (!shownDay) return;
    const here = openCards.flatMap((c) => {
      const planned = parsePlannedAt(c.plannedAt);
      return planned?.day === shownDay ? [{ id: String(c.id), hour: planned.hourFloat }] : [];
    });
    const was = onDayRef.current;
    onDayRef.current = { day: shownDay, ids: new Set(here.map(({ id }) => id)) };
    const added = was?.day === shownDay && here.find(({ id }) => !was.ids.has(id));
    if (added) showHour(added.hour, true);
  }, [shownDay, openCards]);

  const today = dayAt(0, 0);
  const missedCards = useMemo(
    () => openCards.filter((c) => (parsePlannedAt(c.plannedAt)?.day ?? today) < today),
    [openCards, today],
  );
  const planMissed = onPlanMany && (() => onPlanMany(planAgain(missedCards, openCards, dayLimitMinutes)));

  /** The end of a planned card: pull it, or use the arrow keys, in steps of a quarter of an hour. */
  const lengthHandle = (card: Card) => {
    if (isReadOnly || !onSetLength) return null;
    const minutes = card.minutes || 30;
    const clamp = (value: number) => Math.max(15, Math.min(720, Math.round(value / 15) * 15));
    return (
      <button
        type="button"
        data-no-drag=""
        className={styles.planLength}
        aria-label={`Length of ${card.label || 'card'}`}
        title="Drag to change the length"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          const step = { ArrowDown: 15, ArrowUp: -15 }[event.key];
          if (!step) return;
          event.preventDefault();
          event.stopPropagation();
          onSetLength(card.id, clamp(minutes + step));
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          const { clientY: startY, pointerId } = event;
          let now = minutes;
          const move = (e: PointerEvent) => {
            if (e.pointerId !== pointerId) return;
            const next = clamp(minutes + ((e.clientY - startY) / HOUR_PX) * 60);
            if (next === now) return;
            now = next;
            vibrate(3);
            setResizing({ id: card.id, minutes: next });
          };
          const stop = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', done);
            window.removeEventListener('pointercancel', stop);
            window.removeEventListener('keydown', escape, true);
            setResizing(null);
          };
          const done = (e: PointerEvent) => {
            if (e.pointerId !== pointerId) return;
            stop();
            swallowClick();
            if (now !== minutes) onSetLength(card.id, now);
          };
          const escape = (e: globalThis.KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            stop();
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', done);
          window.addEventListener('pointercancel', stop);
          window.addEventListener('keydown', escape, true);
        }}
      />
    );
  };

  const plannedByDay = useMemo(() => {
    const map = new Map<string, PlannedCard[]>();
    for (const c of openCards) {
      const parsed = parsePlannedAt(c.plannedAt);
      if (!parsed) continue;
      const list = map.get(parsed.day) ?? [];
      list.push({ card: c, hourFloat: parsed.hourFloat, left: 0, width: 1 });
      map.set(parsed.day, list);
    }
    for (const [day, list] of map) map.set(day, placeSideBySide(list));
    return map;
  }, [openCards]);

  const unplannedCards = useMemo(
    () => openCards.filter((c) => !parsePlannedAt(c.plannedAt)),
    [openCards],
  );

  const cardHue = useCallback(
    (card: Card) => {
      const firstLabelId = card.labelIds?.[0];
      if (firstLabelId) {
        const lab = labelsMap.get(firstLabelId);
        if (lab) return lab.hue;
      }
      const colInfo = colMap.get(card.column);
      return colInfo ? columnHue(colInfo.col, colInfo.idx) : 'blue';
    },
    [colMap, labelsMap],
  );

  const findNextFreeHour = (dayIso: string) => nextFreeHour(openCards, dayIso);

  /** Pointer drag for scheduling unplanned tray cards or moving scheduled blocks onto day slots or back to tray. */
  const startPlanDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, card: Card, fromEventBlock: boolean) => {
      if (isReadOnly || event.button !== 0) return;
      if ((event.target as Element).closest('button[data-no-drag]')) return;
      const el = event.currentTarget;
      const rect = el.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const grabOffsetY = fromEventBlock ? startY - rect.top : 14;
      const touch = event.pointerType !== 'mouse';
      const pointerId = event.pointerId;
      let x = startX;
      let y = startY;
      let ghost: HTMLElement | null = null;
      let landing: { day: string; hour: number } | 'tray' | null = null;
      let raf = 0;

      const tick = () => {
        if (!ghost) return;
        ghost.style.transform = `translate3d(${x - startX}px, ${y - startY}px, 0) scale(1.02)`;
        const under = document.elementFromPoint(x, y);
        const dayCol = under?.closest<HTMLElement>('[data-plan-day]');
        const trayEl = under?.closest<HTMLElement>('[data-plan-tray]');
        if (dayCol) {
          const dayIso = dayCol.dataset.planDay!;
          const colRect = dayCol.getBoundingClientRect();
          const relY = y - grabOffsetY - colRect.top;
          const snappedHour = Math.max(
            START_HOUR,
            Math.min(END_HOUR - 0.5, START_HOUR + Math.round((relY / HOUR_PX) * 2) / 2),
          );
          if (
            typeof landing !== 'object' ||
            !landing ||
            landing.day !== dayIso ||
            landing.hour !== snappedHour
          ) {
            landing = { day: dayIso, hour: snappedHour };
            setDragOverSlot(landing);
          }
        } else if (trayEl) {
          if (landing !== 'tray') {
            landing = 'tray';
            setDragOverSlot('tray');
          }
        } else if (landing !== null) {
          landing = null;
          setDragOverSlot(null);
        }
        raf = requestAnimationFrame(tick);
      };

      const lift = () => {
        if (!rootRef.current) return;
        ghost = el.cloneNode(true) as HTMLElement;
        ghost.classList.add(styles.ghost!);
        ghost.setAttribute('aria-hidden', 'true');
        Object.assign(ghost.style, {
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${Math.min(rect.width, 240)}px`,
        });
        rootRef.current.append(ghost);
        if (touch) vibrate(10);
        raf = requestAnimationFrame(tick);
      };

      // Once a card is held, moving it must not scroll the page under it.
      const keepPage = (e: Event) => {
        if (ghost) e.preventDefault();
      };

      const cleanupListeners = () => {
        window.removeEventListener('touchmove', keepPage);
        window.removeEventListener('contextmenu', keepPage);
        clearTimeout(hold);
        cancelAnimationFrame(raf);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onEsc, true);
        ghost?.remove();
        setDragOverSlot(null);
      };

      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        x = e.clientX;
        y = e.clientY;
        if (ghost) return;
        const dist = Math.hypot(x - startX, y - startY);
        if (touch && dist > 8) cleanupListeners();
        else if (!touch && dist > 5) lift();
      };

      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        const hadGhost = Boolean(ghost);
        const dest = landing;
        cleanupListeners();
        if (!hadGhost) return;
        swallowClick();

        if (dest === 'tray') {
          if (card.plannedAt) onPlanCard(card.id, undefined);
        } else if (dest) {
          if (touch) vibrate(6);
          onPlanCard(card.id, buildPlannedIso(dest.day, dest.hour), card.minutes || 30);
        }
      };

      const onCancel = () => cleanupListeners();
      const onEsc = (e: globalThis.KeyboardEvent) => {
        if (e.key === 'Escape' && ghost) {
          e.stopPropagation();
          cleanupListeners();
        }
      };

      const hold = touch ? setTimeout(lift, 240) : undefined;
      window.addEventListener('touchmove', keepPage, { passive: false });
      window.addEventListener('contextmenu', keepPage);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onEsc, true);
    },
    [isReadOnly, onPlanCard],
  );

  const hours = useMemo(
    () => Array.from({ length: END_HOUR - START_HOUR - 1 }, (_, i) => START_HOUR + 1 + i),
    [],
  );

  const hourUnder = (event: MouseEvent<HTMLElement>) => {
    const relY = event.clientY - event.currentTarget.getBoundingClientRect().top;
    return Math.max(START_HOUR, Math.min(END_HOUR - 0.5, START_HOUR + Math.floor((relY / HOUR_PX) * 2) / 2));
  };

  /* ── PHONE: Native Day Planner with Day Strip + Full-Width Hours + Pull-Up Unplanned Tray ── */
  if (phone) {
    const activeDay = days[Math.min(selectedDayIdx, days.length - 1)] ?? days[0]!;
    const dayEvents = plannedByDay.get(activeDay.iso) ?? [];
    const dayMinutes = dayEvents.reduce((s, e) => s + (e.card.minutes || 30), 0);
    const dayOver = dayMinutes > dayLimitMinutes;

    /** The tray stays under the finger between its two places, and goes on in the direction it was let go. */
    const handleTrayGripDown = (e: ReactPointerEvent<HTMLElement>) => {
      const tray = trayRef.current;
      if (!tray) return;
      const startY = e.clientY;
      const el = e.currentTarget;
      el.setPointerCapture?.(e.pointerId);
      const range = Math.max(1, tray.offsetHeight - TRAY_PEEK);
      const from = trayOpen ? 0 : range;
      let moved = false;
      let last = { y: startY, t: performance.now() };
      let speed = 0;
      const onMove = (ev: PointerEvent) => {
        const dy = ev.clientY - startY;
        if (Math.abs(dy) >= 8) moved = true;
        const now = performance.now();
        if (now - last.t >= 8) {
          speed = (ev.clientY - last.y) / (now - last.t);
          last = { y: ev.clientY, t: now };
        }
        tray.style.transition = 'none';
        tray.style.transform = `translate3d(0, ${Math.max(0, Math.min(range, from + dy))}px, 0)`;
      };
      const onEnd = (ev: PointerEvent) => {
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onEnd);
        el.removeEventListener('pointercancel', onEnd);
        tray.style.transition = '';
        tray.style.transform = '';
        if (!moved || ev.type === 'pointercancel') return; // A tap is the click below.
        swallowClick();
        const at = Math.max(0, Math.min(range, from + ev.clientY - startY));
        setTrayOpen(Math.abs(speed) > 0.35 ? speed < 0 : at < range / 2);
      };
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onEnd);
      el.addEventListener('pointercancel', onEnd);
    };

    const stepDay = (step: 1 | -1) => {
      const next = selectedDayIdx + step;
      if (next < 0 || next > 6) setWeekOffset((w) => w + step);
      setSelectedDayIdx((next + 7) % 7);
    };

    /** Swiping the hours sideways turns to the next or previous day. */
    const handleDaySwipe = (e: ReactPointerEvent<HTMLElement>) => {
      const grid = dayRef.current;
      if (!grid || e.button !== 0) return;
      const { clientX: startX, clientY: startY, pointerId } = e;
      if (startX < 22 || startX > window.innerWidth - 22) return;
      let dx = 0;
      let sideways = false;
      let last = { x: startX, t: performance.now() };
      let speed = 0;
      const stop = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
      };
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        // A held card is being moved, not the day.
        if (rootRef.current?.querySelector(`.${styles.ghost}`)) {
          grid.style.transform = '';
          stop();
          return;
        }
        dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!sideways) {
          if (Math.hypot(dx, dy) < 9) return;
          if (Math.abs(dx) < Math.abs(dy) * 1.2) return stop();
          sideways = true;
        }
        const now = performance.now();
        if (now - last.t >= 8) {
          speed = (ev.clientX - last.x) / (now - last.t);
          last = { x: ev.clientX, t: now };
        }
        grid.style.transform = `translate3d(${dx}px, 0, 0)`;
      };
      const onEnd = async (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        stop();
        if (!sideways) return;
        swallowClick();
        const width = grid.offsetWidth;
        const turns = ev.type !== 'pointercancel' && (Math.abs(dx) > width * 0.3 || (Math.abs(speed) > 0.45 && dx * speed > 0));
        grid.style.transform = '';
        if (!turns) {
          void animate(grid, [{ transform: `translate3d(${dx}px, 0, 0)` }, { transform: 'none' }], 180);
          return;
        }
        const way = dx < 0 ? 1 : -1;
        vibrate(6);
        const out = !reducedMotion()
          ? grid.animate(
              [{ transform: `translate3d(${dx}px, 0, 0)` }, { transform: `translate3d(${-way * width}px, 0, 0)` }],
              { duration: Math.max(80, Math.min(180, (width - Math.abs(dx)) / Math.max(0.8, Math.abs(speed)))), fill: 'forwards' },
            )
          : null;
        await out?.finished.catch(() => undefined);
        flushSync(() => stepDay(way));
        out?.cancel();
        void animate(grid, [{ transform: `translate3d(${way * width * 0.35}px, 0, 0)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 200);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    };

    const phoneTrayCard = (c: Card) => {
      const picked = String(pickedTrayCardId) === String(c.id);
      return (
        <div
          key={c.id}
          className={styles.phoneTrayCard}
          data-picked={picked || undefined}
        >
          <button
            type="button"
            className={styles.phoneTrayCardMain}
            onClick={() => {
              setPickedTrayCardId(picked ? null : c.id);
              if (!picked) setTrayOpen(false);
            }}
          >
            <strong>{c.label || 'Untitled'}</strong>
            {c.minutes && <small>{formatLength(c.minutes)}</small>}
          </button>
          <button
            type="button"
            className={styles.phoneQuickScheduleBtn}
            aria-label={`Schedule ${c.label || 'card'} at next free time`}
            onClick={() => {
              const freeHour = findNextFreeHour(activeDay.iso);
              vibrate(8);
              onPlanCard(c.id, buildPlannedIso(activeDay.iso, freeHour), c.minutes || 30);
              showHour(freeHour, true);
            }}
          >
            <Plus size={14} /> {formatHourFloat(findNextFreeHour(activeDay.iso))}
          </button>
        </div>
      );
    };

    return (
      <div ref={rootRef} className={styles.phoneDayPlanner}>
        <div className={styles.dayStripBar}>
          <button
            type="button"
            className={styles.icon}
            aria-label="Previous week"
            onClick={() => setWeekOffset((w) => w - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <div className={styles.dayStrip} role="tablist" aria-label="Days of week">
            {days.map((d, idx) => {
              const mins = (plannedByDay.get(d.iso) ?? []).reduce(
                (s, e) => s + (e.card.minutes || 30),
                0,
              );
              const over = mins > dayLimitMinutes;
              const active = idx === selectedDayIdx;
              return (
                <button
                  key={d.iso}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={styles.dayPill}
                  data-active={active || undefined}
                  data-today={d.isToday || undefined}
                  data-over={over || undefined}
                  onClick={() => setSelectedDayIdx(idx)}
                >
                  <small>{d.shortWeekday}</small>
                  <strong>{d.dayNum}</strong>
                  <span className={styles.dayLoadDot} data-busy={mins > 0 || undefined} data-over={over || undefined} />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={styles.icon}
            aria-label="Next week"
            onClick={() => setWeekOffset((w) => w + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <div className={styles.dayLoadSummary} data-over={dayOver || undefined}>
          <span>
            {dayMinutes > 0
              ? `${formatLength(dayMinutes)} planned of ${formatLength(dayLimitMinutes)}`
              : 'Nothing planned yet'}
          </span>
          {!isReadOnly && onSetDayLimit && (
            <span className={styles.selectWrap}>
              <span className={styles.textLink}>Limit: {formatLength(dayLimitMinutes)}</span>
              <DayLimitSelect value={dayLimitMinutes} onChange={onSetDayLimit} />
            </span>
          )}
        </div>

        {pickedTrayCardId !== null && (
          <div className={styles.pickBanner}>
            <span>Tap a time for this card</span>
            <button type="button" onClick={() => setPickedTrayCardId(null)}>
              Cancel
            </button>
          </div>
        )}

        <div ref={hoursRef} className={styles.phoneTimelineScroll} onPointerDown={handleDaySwipe}>
          <div ref={dayRef} className={styles.phoneTimelineGrid}>
            <div className={styles.hourLabels}>
              {hours.map((h) => (
                <span key={h} style={{ top: (h - START_HOUR) * HOUR_PX }}>
                  {formatHourFloat(h)}
                </span>
              ))}
            </div>
            <div
              className={styles.dayColumn}
              data-plan-day={activeDay.iso}
              style={{ height: (END_HOUR - START_HOUR) * HOUR_PX }}
              onClick={(e) => {
                if (isReadOnly || pickedTrayCardId === null) return;
                if ((e.target as HTMLElement).closest('[data-event-card]')) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const relY = e.clientY - rect.top;
                const hour = Math.max(
                  START_HOUR,
                  Math.min(END_HOUR - 0.5, START_HOUR + Math.round((relY / HOUR_PX) * 2) / 2),
                );
                const targetCard = cards.find((c) => String(c.id) === String(pickedTrayCardId));
                vibrate(8);
                onPlanCard(pickedTrayCardId, buildPlannedIso(activeDay.iso, hour), targetCard?.minutes || 30);
                setPickedTrayCardId(null);
              }}
            >
              {typeof dragOverSlot === 'object' &&
                dragOverSlot &&
                dragOverSlot.day === activeDay.iso && (
                  <div
                    className={styles.planGhostSlot}
                    style={{
                      top: (dragOverSlot.hour - START_HOUR) * HOUR_PX,
                      height: HOUR_PX * 0.75,
                    }}
                  />
                )}
              {dayEvents.map((event) => {
                const { card, hourFloat } = event;
                const durMins = card.minutes || 30;
                const top = topOf(hourFloat);
                const height = Math.max(32, (durMins / 60) * HOUR_PX);
                return (
                  <div
                    key={card.id}
                    data-event-card={card.id}
                    className={styles.planEvent}
                    style={{
                      ...(hueStyle(cardHue(card)) as CSSProperties),
                      ...sideBySide(event),
                      top,
                      height,
                    }}
                    onPointerDown={(e) => startPlanDrag(e, card, true)}
                    onClick={(e) => onOpenCard(card, e)}
                  >
                    <div className={styles.planEventRow}>
                      <strong>{card.label || 'Untitled'}</strong>
                      {!isReadOnly && (
                        <button
                          type="button"
                          data-no-drag=""
                          aria-label={`Unplan ${card.label || 'card'}`}
                          className={styles.planUnsetBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlanCard(card.id, undefined);
                          }}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                    {durMins >= 60 && (
                      <small>
                        {formatHourFloat(hourFloat)}, {formatLength(durMins)}
                      </small>
                    )}
                    {lengthHandle(card)}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {!isReadOnly && (
          <div
            ref={trayRef}
            data-plan-tray=""
            className={styles.phonePullTray}
            data-open={trayOpen || undefined}
          >
            <div
              className={styles.phoneTrayHeader}
              onPointerDown={handleTrayGripDown}
              onClick={() => setTrayOpen((v) => !v)}
              role="button"
              tabIndex={0}
              aria-expanded={trayOpen}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setTrayOpen((v) => !v);
                }
              }}
            >
              <span className={styles.trayPillHandle} aria-hidden="true" />
              <div className={styles.phoneTrayTitleRow}>
                <strong>
                  Not planned yet ({unplannedCards.length})
                  {missedCards.length > 0 && `, ${missedCards.length} missed`}
                </strong>
                <ChevronUp
                  size={18}
                  style={{ transform: trayOpen ? 'rotate(180deg)' : 'none', transition: 'transform 160ms' }}
                />
              </div>
            </div>
              <div className={styles.phoneTrayList} inert={!trayOpen}>
                {missedCards.length > 0 && (
                  <div className={styles.missedHead}>
                    <strong>Missed</strong>
                    {planMissed && !isReadOnly && (
                      <button type="button" className={styles.textLink} onClick={planMissed}>
                        Plan again
                      </button>
                    )}
                  </div>
                )}
                {missedCards.map(phoneTrayCard)}
                {missedCards.length > 0 && unplannedCards.length > 0 && <hr className={styles.menuRule} />}
                {unplannedCards.length + missedCards.length === 0 ? (
                  <p className={styles.mutedHint}>Every open card has a time.</p>
                ) : (
                  unplannedCards.map(phoneTrayCard)
                )}
              </div>
          </div>
        )}
      </div>
    );
  }

  const trayCard = (card: Card) => {
    const picked = String(pickedTrayCardId) === String(card.id);
    return (
      <div
        key={card.id}
        className={styles.trayCard}
        data-picked={picked || undefined}
        onPointerDown={(e) => startPlanDrag(e, card, false)}
        onContextMenu={
          onCardMenu
            ? (e) => {
                e.preventDefault();
                onCardMenu(card, { x: e.clientX, y: e.clientY });
              }
            : undefined
        }
      >
        <button
          type="button"
          className={styles.trayCardBtn}
          onClick={() =>
            isReadOnly
              ? onOpenCard(card)
              : setPickedTrayCardId(picked ? null : card.id)
          }
          onDoubleClick={() => onOpenCard(card)}
        >
          <span className={styles.trayCardTitle}>{card.label || 'Untitled'}</span>
          <span className={styles.trayCardMeta}>
            {card.minutes ? (
              <span>
                <Clock size={11} aria-hidden="true" /> {formatLength(card.minutes)}
              </span>
            ) : null}
            {dueDay(card) ? <span>Due {formatDue(dueDay(card))?.label}</span> : null}
          </span>
        </button>
      </div>
    );
  };

  /* ── DESKTOP: 7-Day Week Grid + Unplanned Left Tray ── */
  return (
    <div ref={rootRef} className={styles.weekWrap}>
      <aside
        data-plan-tray=""
        className={styles.unplannedTray}
        data-over={dragOverSlot === 'tray' || undefined}
        aria-label="Not planned yet"
      >
        <div className={styles.trayHead}>
          <h3>Not planned yet</h3>
          <p>
            {isReadOnly
              ? `${unplannedCards.length} unplanned`
              : 'Drag a card onto a time, or click it and then a time.'}
          </p>
        </div>
        <div className={styles.trayCards}>
          {missedCards.length > 0 && (
            <div className={styles.missedHead}>
              <strong>Missed</strong>
              {planMissed && !isReadOnly && (
                <button type="button" className={styles.textLink} onClick={planMissed}>
                  Plan again
                </button>
              )}
            </div>
          )}
          {missedCards.map(trayCard)}
          {missedCards.length > 0 && unplannedCards.length > 0 && <hr className={styles.menuRule} />}
          {unplannedCards.length + missedCards.length === 0 ? (
            <p className={styles.mutedHint}>Everything open is scheduled.</p>
          ) : (
            unplannedCards.map(trayCard)
          )}
        </div>
      </aside>

      <div className={styles.weekMain}>
        <div className={styles.weekControls}>
          <button
            type="button"
            className={styles.barBtn}
            aria-label="Previous week"
            onClick={() => setWeekOffset((w) => w - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className={styles.barBtn}
            disabled={weekOffset === 0}
            onClick={() => setWeekOffset(0)}
          >
            Today
          </button>
          <button
            type="button"
            className={styles.barBtn}
            aria-label="Next week"
            onClick={() => setWeekOffset((w) => w + 1)}
          >
            <ChevronRight size={16} />
          </button>
          {pickedTrayCardId !== null && (
            <span className={styles.weekPickHint}>
              Now click a time to plan it
              <button type="button" onClick={() => setPickedTrayCardId(null)}>
                Cancel
              </button>
            </span>
          )}
          <span className={styles.spacer} />
          {!isReadOnly && onSetDayLimit && (
            <span className={styles.selectWrap} title="Days with more than this turn red">
              <span className={styles.limitText}>
                <Clock size={14} aria-hidden="true" />
                Daily limit: {formatLength(dayLimitMinutes)}
              </span>
              <DayLimitSelect value={dayLimitMinutes} onChange={onSetDayLimit} />
            </span>
          )}
        </div>

        <div className={styles.weekGrid}>
          <div className={styles.weekCorner} />
          {days.map((d) => {
            const events = plannedByDay.get(d.iso) ?? [];
            const mins = events.reduce((s, e) => s + (e.card.minutes || 30), 0);
            const over = mins > dayLimitMinutes;
            const pct = Math.min(100, Math.round((mins / Math.max(15, dayLimitMinutes)) * 100));
            return (
              <div
                key={`head-${d.iso}`}
                className={styles.weekDayHead}
                data-today={d.isToday || undefined}
                data-over={over || undefined}
              >
                <strong>{d.headerLabel}</strong>
                <small>{mins ? formatLength(mins) : 'Free'}</small>
                <div className={styles.dayLoadTrack} data-over={over || undefined}>
                  <i style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}

          <div className={styles.hourLabels} style={{ height: (END_HOUR - START_HOUR) * HOUR_PX }}>
            {hours.map((h) => (
              <span key={h} style={{ top: (h - START_HOUR) * HOUR_PX }}>
                {formatHourFloat(h)}
              </span>
            ))}
          </div>

          {days.map((d) => {
            const events = plannedByDay.get(d.iso) ?? [];
            const isOverDay =
              typeof dragOverSlot === 'object' && dragOverSlot && dragOverSlot.day === d.iso;
            return (
              <div
                key={d.iso}
                data-plan-day={d.iso}
                aria-label={`Schedule for ${d.headerLabel}`}
                className={styles.dayColumn}
                data-over={isOverDay || undefined}
                style={{ height: (END_HOUR - START_HOUR) * HOUR_PX }}
                onDoubleClick={(event) => {
                  if (isReadOnly || !onAddAt || pickedTrayCardId !== null) return;
                  if ((event.target as HTMLElement).closest('[data-event-card], input')) return;
                  setWriteAt({ day: d.iso, hour: hourUnder(event) });
                }}
                onClick={(e) => {
                  if (isReadOnly || pickedTrayCardId === null) return;
                  if ((e.target as HTMLElement).closest('[data-event-card]')) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relY = e.clientY - rect.top;
                  const hour = Math.max(
                    START_HOUR,
                    Math.min(END_HOUR - 0.5, START_HOUR + Math.round((relY / HOUR_PX) * 2) / 2),
                  );
                  const targetCard = cards.find((c) => String(c.id) === String(pickedTrayCardId));
                  onPlanCard(pickedTrayCardId, buildPlannedIso(d.iso, hour), targetCard?.minutes || 30);
                  setPickedTrayCardId(null);
                }}
              >
                {isOverDay && typeof dragOverSlot === 'object' && dragOverSlot && (
                  <div
                    className={styles.planGhostSlot}
                    style={{
                      top: (dragOverSlot.hour - START_HOUR) * HOUR_PX,
                      height: HOUR_PX * 0.75,
                    }}
                  />
                )}
                {events.map((event) => {
                  const { card, hourFloat } = event;
                  const durMins = card.minutes || 30;
                  const top = topOf(hourFloat);
                  const height = Math.max(26, (durMins / 60) * HOUR_PX);
                  return (
                    <div
                      key={card.id}
                      data-event-card={card.id}
                      className={styles.planEvent}
                      style={{
                        ...(hueStyle(cardHue(card)) as CSSProperties),
                        ...sideBySide(event),
                        top,
                        height,
                      }}
                      title={`${card.label || 'Untitled'}, ${formatHourFloat(hourFloat)} (${formatLength(durMins)})`}
                      onPointerDown={(e) => startPlanDrag(e, card, true)}
                      onClick={(e) => onOpenCard(card, e)}
                      onContextMenu={
                        onCardMenu
                          ? (e) => {
                              e.preventDefault();
                              onCardMenu(card, { x: e.clientX, y: e.clientY });
                            }
                          : undefined
                      }
                    >
                      <strong>{card.label || 'Untitled'}</strong>
                      {durMins >= 60 && (
                        <small>
                          {formatHourFloat(hourFloat)}, {formatLength(durMins)}
                        </small>
                      )}
                      {lengthHandle(card)}
                    </div>
                  );
                })}
                {writeAt?.day === d.iso && (
                  <input
                    autoFocus
                    className={styles.writeAt}
                    style={{ top: topOf(writeAt.hour) }}
                    aria-label={`New card at ${formatHourFloat(writeAt.hour)}, ${d.headerLabel}`}
                    placeholder="New card"
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing) return;
                      if (event.key === 'Escape') {
                        event.stopPropagation();
                        event.currentTarget.value = '';
                      }
                      if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
                    }}
                    onBlur={(event) => {
                      const text = event.currentTarget.value.trim();
                      setWriteAt(null);
                      if (text) onAddAt?.(text, buildPlannedIso(d.iso, writeAt.hour));
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export { parseIsoDay };
