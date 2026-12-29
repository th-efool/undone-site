'use client';
import {
  useCallback,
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
import { vibrate } from './motion';
import type { MenuAnchor } from './FloatingMenu';
import styles from './NotesKanban.module.css';

const START_HOUR = 8;
const END_HOUR = 22; // 8am to 10pm (14 hours)
const HOUR_PX = 46;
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
}: WeekViewProps) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [pickedTrayCardId, setPickedTrayCardId] = useState<CardId | null>(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const [trayDragY, setTrayDragY] = useState(0);
  const [dragOverSlot, setDragOverSlot] = useState<{ day: string; hour: number } | 'tray' | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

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
      cards.filter((c) => {
        if (c.archivedAt) return false;
        const entry = colMap.get(c.column);
        return !isFinishingColumn(entry?.col);
      }),
    [cards, colMap],
  );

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

  const findNextFreeHour = useCallback(
    (dayIso: string): number => {
      const existing = plannedByDay.get(dayIso) ?? [];
      if (!existing.length) return 9;
      let latestEnd = 9;
      for (const item of existing) {
        const dur = (item.card.minutes || 30) / 60;
        latestEnd = Math.max(latestEnd, item.hourFloat + dur);
      }
      return Math.min(END_HOUR - 0.5, Math.ceil(latestEnd * 2) / 2);
    },
    [plannedByDay],
  );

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
        const swallow = (click: Event) => {
          click.stopPropagation();
          click.preventDefault();
        };
        window.addEventListener('click', swallow, true);
        setTimeout(() => window.removeEventListener('click', swallow, true), 60);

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

  const cycleDayLimit = () => {
    if (!onSetDayLimit || isReadOnly) return;
    const idx = DAY_LIMIT_OPTIONS.indexOf(dayLimitMinutes);
    const next = DAY_LIMIT_OPTIONS[(idx + 1) % DAY_LIMIT_OPTIONS.length] ?? 240;
    onSetDayLimit(next);
  };

  const hours = useMemo(
    () => Array.from({ length: END_HOUR - START_HOUR - 1 }, (_, i) => START_HOUR + 1 + i),
    [],
  );

  /* ── PHONE: Native Day Planner with Day Strip + Full-Width Hours + Pull-Up Unplanned Tray ── */
  if (phone) {
    const activeDay = days[Math.min(selectedDayIdx, days.length - 1)] ?? days[0]!;
    const dayEvents = plannedByDay.get(activeDay.iso) ?? [];
    const dayMinutes = dayEvents.reduce((s, e) => s + (e.card.minutes || 30), 0);
    const dayOver = dayMinutes > dayLimitMinutes;

    const handleTrayGripDown = (e: ReactPointerEvent<HTMLElement>) => {
      const startY = e.clientY;
      const el = e.currentTarget;
      el.setPointerCapture?.(e.pointerId);
      let moved = false;
      const onMove = (ev: PointerEvent) => {
        const dy = ev.clientY - startY;
        if (Math.abs(dy) >= 8) moved = true;
        setTrayDragY(trayOpen ? Math.max(0, dy) : Math.min(0, dy));
      };
      const onEnd = (ev: PointerEvent) => {
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onEnd);
        el.removeEventListener('pointercancel', onEnd);
        const dy = ev.clientY - startY;
        setTrayDragY(0);
        if (!moved) return; // Let native onClick toggle cleanly
        const swallow = (click: Event) => {
          click.stopPropagation();
          click.preventDefault();
        };
        window.addEventListener('click', swallow, true);
        setTimeout(() => window.removeEventListener('click', swallow, true), 60);
        if (trayOpen && dy > 48) {
          setTrayOpen(false);
        } else if (!trayOpen && dy < -36) {
          setTrayOpen(true);
        }
      };
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onEnd);
      el.addEventListener('pointercancel', onEnd);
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
              : 'Free day — tap or drag cards below'}
          </span>
          {!isReadOnly && onSetDayLimit && (
            <button type="button" className={styles.textLink} onClick={cycleDayLimit}>
              Limit: {formatLength(dayLimitMinutes)}
            </button>
          )}
        </div>

        {pickedTrayCardId !== null && (
          <div className={styles.pickBanner}>
            <span>Tap any hour below to place this card</span>
            <button type="button" onClick={() => setPickedTrayCardId(null)}>
              Cancel
            </button>
          </div>
        )}

        <div className={styles.phoneTimelineScroll}>
          <div className={styles.phoneTimelineGrid}>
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
                    <small>
                      {formatHourFloat(hourFloat)}, {formatLength(durMins)}
                    </small>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {!isReadOnly && (
          <div
            data-plan-tray=""
            className={styles.phonePullTray}
            data-open={trayOpen || undefined}
            style={
              trayDragY
                ? { transform: `translate3d(0, ${trayDragY}px, 0)`, transition: 'none' }
                : undefined
            }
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
                <strong>Not planned yet ({unplannedCards.length})</strong>
                <ChevronUp
                  size={18}
                  style={{ transform: trayOpen ? 'rotate(180deg)' : 'none', transition: 'transform 160ms' }}
                />
              </div>
            </div>
            {trayOpen && (
              <div className={styles.phoneTrayList}>
                {unplannedCards.length === 0 ? (
                  <p className={styles.mutedHint}>Every open card has a time.</p>
                ) : (
                  unplannedCards.map((c) => {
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
                          }}
                        >
                          <Plus size={14} /> {formatHourFloat(findNextFreeHour(activeDay.iso))}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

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
          {unplannedCards.length === 0 ? (
            <p className={styles.mutedHint}>Everything open is scheduled.</p>
          ) : (
            unplannedCards.map((card) => {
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
            })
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
            <button
              type="button"
              className={styles.barBtn}
              title="Days with more than this turn red. Click to change."
              onClick={cycleDayLimit}
            >
              <Clock size={14} aria-hidden="true" />
              <span>Daily limit: {formatLength(dayLimitMinutes)}</span>
            </button>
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
                      {durMins >= 45 && (
                        <small>
                          {formatHourFloat(hourFloat)}, {formatLength(durMins)}
                        </small>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export { parseIsoDay };
