'use client';
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  Archive,
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
  Columns3,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Flag,
  FolderInput,
  Image as ImageIcon,
  LayoutList,
  LayoutTemplate,
  ListPlus,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Tag,
  Undo2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { Composer } from './AddCard';
import {
  BACKGROUNDS,
  DEFAULT_BACKGROUND,
  DEFAULT_PRIORITY,
  HUES,
  PRIORITIES,
  columnHue,
  dueDay,
  formatDue,
  formatLength,
  hueStyle,
  isFinishingColumn,
  toIsoDay,
  type BoardLabel,
  type BoardMeta,
  type Card,
  type CardId,
  type Column,
} from './board';
import { KanbanCard, type DisplayOptions } from './KanbanCard';
import { animate, reducedMotion, vibrate } from './motion';
import { Sheet } from './Sheet';
import { TableView } from './TableView';
import type { DropTarget } from './useCardDrag';
import { WeekView } from './WeekView';
import styles from './NotesKanban.module.css';

const SWIPE_THRESHOLD = 82;
const EDGE_GUARD_PX = 22;

interface PhoneSwipeCardProps {
  card: Card;
  index: number;
  lifted: boolean;
  finished: boolean;
  focusActive: boolean;
  canTick: boolean;
  isReadOnly: boolean;
  labelsMap: ReadonlyMap<string, BoardLabel>;
  boardMeta: BoardMeta;
  display: DisplayOptions;
  resolveCoverUrl?: (cover: string) => string | undefined;
  onOpen: (card: Card, event?: MouseEvent<HTMLElement>) => void;
  onToggleDone: (card: Card) => void;
  onQuickAct: (card: Card) => void;
  onStartHoldDrag?: (event: ReactPointerEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>, card: Card) => void;
}

/**
 * Wraps a card on touch screens with 1:1 horizontal swipe physics:
 * - Swipe right -> finish (or reopen if already finished), showing Teal/Amber action underneath
 * - Swipe left  -> open bottom sheet to move / schedule / label / archive
 * - Release velocity carries into snap/commit animation; letting go early springs back cleanly
 * - Never fights vertical scroll or system edge back-swipes, and every gesture has a visible button.
 */
function PhoneSwipeCard({
  card,
  index,
  lifted,
  finished,
  focusActive,
  canTick,
  isReadOnly,
  labelsMap,
  boardMeta,
  display,
  resolveCoverUrl,
  onOpen,
  onToggleDone,
  onQuickAct,
  onStartHoldDrag,
  onKeyDown,
}: PhoneSwipeCardProps) {
  const slideRef = useRef<HTMLDivElement>(null);
  const rightBgRef = useRef<HTMLDivElement>(null);
  const leftBgRef = useRef<HTMLDivElement>(null);
  const swipingRef = useRef(false);

  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (isReadOnly || event.button !== 0) return;
    if ((event.target as Element).closest('[data-no-drag]')) return;

    const startX = event.clientX;
    const startY = event.clientY;
    const isTouch = event.pointerType === 'touch' || event.pointerType === 'pen';

    // Respect iOS/Android system edge back-swipe zones (only for real/emulated touch pointers)
    const inSystemEdge =
      isTouch &&
      typeof window !== 'undefined' &&
      (startX < EDGE_GUARD_PX || startX > window.innerWidth - EDGE_GUARD_PX);

    // Start the 260ms hold-to-lift listener in parallel; on phone viewports `useCardDrag` always uses hold-to-lift so horizontal swipes never collide
    onStartHoldDrag?.(event);

    if (inSystemEdge) return;

    const slide = slideRef.current;
    if (!slide) return;
    // Allow interrupting an in-flight spring-back animation
    slide.getAnimations?.().forEach((a) => a.cancel());

    const pointerId = event.pointerId;
    let locked: 'x' | 'y' | null = null;
    let dx = 0;
    let crossedHaptic = false;
    const samples: Array<{ x: number; t: number }> = [{ x: startX, t: performance.now() }];

    const matchesPointer = (e: PointerEvent) =>
      pointerId === undefined || e.pointerId === undefined || e.pointerId === pointerId;

    const paintOffset = (offsetX: number) => {
      slide.style.transform = `translate3d(${offsetX}px, 0, 0)`;
      const progress = Math.min(1.15, Math.abs(offsetX) / SWIPE_THRESHOLD);
      if (rightBgRef.current) {
        rightBgRef.current.style.opacity = offsetX > 2 ? String(Math.min(1, progress * 1.1)) : '0';
        const icon = rightBgRef.current.firstElementChild as HTMLElement | null;
        if (icon) icon.style.transform = `scale(${0.72 + Math.min(0.36, progress * 0.32)})`;
      }
      if (leftBgRef.current) {
        leftBgRef.current.style.opacity = offsetX < -2 ? String(Math.min(1, progress * 1.1)) : '0';
        const icon = leftBgRef.current.firstElementChild as HTMLElement | null;
        if (icon) icon.style.transform = `scale(${0.72 + Math.min(0.36, progress * 0.32)})`;
      }
    };

    const resetVisual = async (fromX: number, velocityPxPerMs = 0) => {
      slide.style.transform = 'translate3d(0, 0, 0)';
      if (Math.abs(fromX) > 2 && !reducedMotion() && typeof slide.animate === 'function') {
        const speed = Math.max(0.35, Math.abs(velocityPxPerMs));
        const duration = Math.max(130, Math.min(240, Math.round(Math.abs(fromX) / speed)));
        await animate(
          slide,
          [{ transform: `translate3d(${fromX}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
          duration,
        );
      }
      if (rightBgRef.current) rightBgRef.current.style.opacity = '0';
      if (leftBgRef.current) leftBgRef.current.style.opacity = '0';
      slide.style.transform = '';
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      swipingRef.current = false;
    };

    const onMove = (e: PointerEvent) => {
      if (!matchesPointer(e)) return;
      // If hold-to-lift already lifted a drag ghost, yield immediately to drag
      if (slide.closest('[data-dragging]')) {
        cleanup();
        void resetVisual(0);
        return;
      }

      const rawDx = e.clientX - startX;
      const rawDy = e.clientY - startY;

      if (!locked) {
        if (Math.hypot(rawDx, rawDy) < 9) return;
        if (Math.abs(rawDx) > Math.abs(rawDy) * 1.2) {
          locked = 'x';
          swipingRef.current = true;
        } else {
          locked = 'y';
          cleanup();
          return;
        }
      }

      if (locked !== 'x') return;

      const now = performance.now();
      samples.push({ x: e.clientX, t: now });
      while (samples.length > 6 && now - samples[0]!.t > 85) samples.shift();

      // Gentle resistance beyond 140px
      const abs = Math.abs(rawDx);
      const damped = abs > 140 ? 140 + (abs - 140) * 0.35 : abs;
      dx = rawDx < 0 ? -damped : damped;
      paintOffset(dx);

      const nowOver = Math.abs(dx) >= SWIPE_THRESHOLD;
      if (nowOver !== crossedHaptic) {
        crossedHaptic = nowOver;
        vibrate(nowOver ? 9 : 5);
      }
    };

    const onUp = async (e: PointerEvent) => {
      if (!matchesPointer(e)) return;
      const wasSwiping = locked === 'x';
      cleanup();
      if (!wasSwiping) return;

      // Swallow any trailing click synthesized on the swiped card itself right after pointerup
      const swallow = (click: Event) => {
        if (slide.contains(click.target as Node)) {
          click.stopPropagation();
          click.preventDefault();
        }
        window.removeEventListener('click', swallow, true);
      };
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true), 65);

      const now = performance.now();
      const oldest = samples[0]!;
      const dt = now - oldest.t;
      const vx = dt >= 8 ? (e.clientX - oldest.x) / dt : 0; // px/ms
      const projected = dx + vx * 135;

      if ((dx > 34 && vx > 0.55) || projected >= SWIPE_THRESHOLD) {
        if (canTick) {
          vibrate(10);
          const outX = Math.min(window.innerWidth || 360, Math.max(dx + 90, 220));
          const speed = Math.max(0.5, Math.abs(vx));
          const dur = Math.max(95, Math.min(190, Math.round((outX - dx) / speed)));
          await animate(
            slide,
            [
              { transform: `translate3d(${dx}px, 0, 0)`, opacity: 1 },
              { transform: `translate3d(${outX}px, 0, 0)`, opacity: 0.25 },
            ],
            dur,
          );
          if (rightBgRef.current) rightBgRef.current.style.opacity = '0';
          slide.style.transform = '';
          onToggleDone(card);
          return;
        }
      } else if ((dx < -34 && vx < -0.55) || projected <= -SWIPE_THRESHOLD) {
        vibrate(10);
        void resetVisual(dx, vx);
        onQuickAct(card);
        return;
      }

      void resetVisual(dx, vx);
    };

    const onCancel = () => {
      const prevDx = dx;
      cleanup();
      if (prevDx) void resetVisual(prevDx);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  return (
    <li
      className={styles.swipeShell}
      data-card={card.id}
      data-lifted={lifted || undefined}
      data-deferred={index >= 24 ? '' : undefined}
    >
      {!isReadOnly && (
        <>
          <div
            ref={rightBgRef}
            className={styles.swipeActionRight}
            data-reopen={finished || undefined}
            aria-hidden="true"
          >
            <span>
              {finished ? <RotateCcw size={18} /> : <Check size={19} strokeWidth={2.75} />}
              <b>{finished ? 'Reopen' : 'Done'}</b>
            </span>
          </div>
          <div ref={leftBgRef} className={styles.swipeActionLeft} aria-hidden="true">
            <span>
              <b>Move</b>
              <FolderInput size={18} />
            </span>
          </div>
        </>
      )}
      <div ref={slideRef} className={styles.swipeForeground}>
        <KanbanCard
          bare
          card={card}
          index={index}
          open={false}
          lifted={lifted}
          finished={finished}
          focusActive={focusActive}
          canTick={!isReadOnly && canTick}
          labelsMap={labelsMap}
          customFields={boardMeta.customFields}
          display={display}
          resolveCoverUrl={resolveCoverUrl}
          onOpen={onOpen}
          onToggleDone={isReadOnly ? undefined : onToggleDone}
          onMenu={isReadOnly ? undefined : () => onQuickAct(card)}
          onPointerDown={isReadOnly ? undefined : handlePointerDown}
          onKeyDown={isReadOnly ? undefined : onKeyDown}
        />
      </div>
    </li>
  );
}

export interface PhoneKanbanProps {
  noteTitle: string;
  columns: Column[];
  shown: Column;
  visibleIndex: number;
  visibleCards: Card[];
  liveCards: Card[];
  archivedCount: number;
  labels: BoardLabel[];
  labelsMap: ReadonlyMap<string, BoardLabel>;
  boardMeta: BoardMeta;
  view: 'board' | 'week' | 'table';
  display: DisplayOptions;
  query: string;
  dueFilter: '' | 'late' | 'week' | 'none';
  labelFilter: string[];
  hasActiveFilter: boolean;
  hasFinishingCol: boolean;
  canUndo: boolean;
  isReadOnly: boolean;
  dragging: boolean;
  drop: DropTarget | null;
  focusCardId?: string | null;
  focusCountdown?: string;
  resolveAssetUrl?: (refOrHash: string) => string | undefined;
  trackRef: RefObject<HTMLDivElement | null>;
  tabsRef: RefObject<HTMLElement | null>;
  phoneInputRef: RefObject<HTMLInputElement | null>;
  onSetView: (view: 'board' | 'week' | 'table') => void;
  onSetVisibleIndex: (idx: number) => void;
  onShowColumn: (target: string | number) => void;
  onOpenColumnSheet: (colId: string) => void;
  onAddColumn: () => void;
  onAddCard: (columnId: string, rawText: string) => void;
  onOpenCard: (card: Card, event?: MouseEvent<HTMLElement>) => void;
  onToggleDone: (card: Card) => void;
  onMoveCardTo: (cardId: CardId, colId: string) => void;
  onUpdateCard: (cardId: CardId, patch: Partial<Card>, logMessage?: string) => void;
  onDuplicateCard: (cardId: CardId) => void;
  onArchiveCard: (cardId: CardId) => void;
  onToggleFocus?: (cardId: CardId) => void;
  onStopFocus?: () => void;
  onPlanCard: (cardId: CardId, plannedAt: string | undefined, defaultMinutes?: number) => void;
  onSetDayLimit: (minutes: number) => void;
  onSetFilter: (next: { query?: string; dueFilter?: '' | 'late' | 'week' | 'none'; labelFilter?: string[] }) => void;
  onSetBackground: (bg: string) => void;
  onFoldAllToggle: () => void;
  onOpenModal: (modal: 'labels' | 'archive' | 'automations' | 'templates' | 'trello' | 'customFields') => void;
  onExport: (kind: 'png' | 'csv' | 'md' | 'ics') => void;
  onUndo: () => void;
  startDrag: (event: ReactPointerEvent<HTMLElement>) => void;
  onCardKeyDown: (event: KeyboardEvent<HTMLElement>, card: Card) => void;
}

export function PhoneKanban({
  columns,
  shown,
  visibleIndex,
  visibleCards,
  liveCards,
  archivedCount,
  labels,
  labelsMap,
  boardMeta,
  view,
  display,
  query,
  dueFilter,
  labelFilter,
  hasActiveFilter,
  hasFinishingCol,
  canUndo,
  isReadOnly,
  dragging,
  drop,
  focusCardId,
  focusCountdown,
  resolveAssetUrl,
  trackRef,
  tabsRef,
  phoneInputRef,
  onSetView,
  onSetVisibleIndex,
  onShowColumn,
  onOpenColumnSheet,
  onAddColumn,
  onAddCard,
  onOpenCard,
  onToggleDone,
  onMoveCardTo,
  onUpdateCard,
  onDuplicateCard,
  onArchiveCard,
  onToggleFocus,
  onStopFocus,
  onPlanCard,
  onSetDayLimit,
  onSetFilter,
  onSetBackground,
  onOpenModal,
  onExport,
  onUndo,
  startDrag,
  onCardKeyDown,
}: PhoneKanbanProps) {
  const [actionCardId, setActionCardId] = useState<CardId | null>(null);
  const [boardSheetOpen, setBoardSheetOpen] = useState(false);
  const scrubbingStripRef = useRef(false);
  const lastScrubColRef = useRef<string | null>(null);

  // Lift bottom controls when mobile keyboard opens
  const dockWrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vp = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vp) return;
    const syncKb = () => {
      const covered = vp.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - vp.height - vp.offsetTop);
      dockWrapRef.current?.style.setProperty('--keyboard', `${covered}px`);
    };
    syncKb();
    vp.addEventListener('resize', syncKb);
    vp.addEventListener('scroll', syncKb);
    return () => {
      vp.removeEventListener('resize', syncKb);
      vp.removeEventListener('scroll', syncKb);
    };
  }, []);

  const actionCard = actionCardId !== null
    ? liveCards.find((c) => String(c.id) === String(actionCardId)) ?? null
    : null;
  const activeFocusCard = focusCardId
    ? liveCards.find((c) => String(c.id) === String(focusCardId))
    : undefined;

  const slot = drop && <li className={styles.slot} data-slot="" style={{ height: drop.height }} />;

  // Scrubbing finger horizontally along the column strip jumps between columns fluidly
  const handleStripPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!scrubbingStripRef.current || e.buttons === 0) return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-tab]');
      const colId = el?.dataset.tab;
      if (colId && colId !== lastScrubColRef.current) {
        lastScrubColRef.current = colId;
        vibrate(6);
        onShowColumn(colId);
      }
    },
    [onShowColumn],
  );

  return (
    <>
      {/* Top strip: Column scrubber on Board view, active timer banner if running */}
      {activeFocusCard && (
        <div className={styles.phoneTimerBanner}>
          <button
            type="button"
            className={styles.timerPillMain}
            onClick={() => onOpenCard(activeFocusCard)}
          >
            <Play size={13} aria-hidden="true" />
            {focusCountdown && <b>{focusCountdown}</b>}
            <span>{(activeFocusCard.label ?? 'Card').slice(0, 28)}</span>
          </button>
          {onStopFocus && (
            <button
              type="button"
              className={styles.timerPillStop}
              aria-label="Stop card timer"
              onClick={onStopFocus}
            >
              <Pause size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {view === 'board' && (
        <nav
          ref={tabsRef}
          className={styles.tabs}
          data-dragging={dragging || undefined}
          aria-label="Columns"
          onPointerDown={(e) => {
            const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
            if (tab) {
              scrubbingStripRef.current = true;
              lastScrubColRef.current = tab.dataset.tab ?? null;
            }
          }}
          onPointerMove={handleStripPointerMove}
          onPointerUp={() => {
            scrubbingStripRef.current = false;
            lastScrubColRef.current = null;
          }}
          onPointerCancel={() => {
            scrubbingStripRef.current = false;
            lastScrubColRef.current = null;
          }}
        >
          {columns.map((column, index) => {
            const current = column.id === shown.id;
            const hue = columnHue(column, index);
            const allInCol = liveCards.filter((card) => card.column === column.id).length;
            const shownCount = visibleCards.filter((card) => card.column === column.id).length;
            const overLimit = Boolean(column.limit && allInCol > column.limit);
            return (
              <button
                key={column.id}
                type="button"
                data-tab={column.id}
                data-target={drop?.column === column.id || undefined}
                data-over={overLimit || undefined}
                aria-current={current || undefined}
                aria-haspopup={current && !isReadOnly ? 'dialog' : undefined}
                style={hueStyle(hue) as CSSProperties}
                onClick={() =>
                  current && !isReadOnly
                    ? onOpenColumnSheet(column.id)
                    : onShowColumn(index - visibleIndex)
                }
              >
                <span className={styles.hueDot} style={{ background: HUES[hue].dot }} />
                <span>{column.label}</span>
                <small className={overLimit ? styles.overdueText : undefined}>
                  {column.limit ? `${shownCount}/${column.limit}` : shownCount || ''}
                </small>
                {current && !isReadOnly && <ChevronDown size={15} aria-label="Column options" />}
              </button>
            );
          })}
          {!isReadOnly && (
            <button type="button" aria-label="Add column" onClick={onAddColumn}>
              <Plus size={19} aria-hidden="true" />
            </button>
          )}
        </nav>
      )}

      {hasActiveFilter && (
        <div className={styles.phoneFilterChips} aria-label="Active filters">
          {labelFilter.map((id) => {
            const lab = labelsMap.get(id);
            if (!lab) return null;
            return (
              <button
                key={id}
                type="button"
                className={styles.filterChip}
                onClick={() =>
                  onSetFilter({ labelFilter: labelFilter.filter((x) => x !== id) })
                }
              >
                <span>{lab.name}</span>
                <X size={13} />
              </button>
            );
          })}
          {dueFilter && (
            <button
              type="button"
              className={styles.filterChip}
              onClick={() => onSetFilter({ dueFilter: '' })}
            >
              <span>{{ late: 'Overdue', week: 'This week', none: 'No date' }[dueFilter]}</span>
              <X size={13} />
            </button>
          )}
          {query.trim() && (
            <button
              type="button"
              className={styles.filterChip}
              onClick={() => onSetFilter({ query: '' })}
            >
              <span>“{query.trim()}”</span>
              <X size={13} />
            </button>
          )}
        </div>
      )}

      {/* Main Viewport: Paged Board Columns | Day Planner | Thumb List */}
      {view === 'week' ? (
        <WeekView
          cards={visibleCards}
          columns={columns}
          labelsMap={labelsMap}
          dayLimitMinutes={boardMeta.dayLimitMinutes}
          phone
          isReadOnly={isReadOnly}
          onPlanCard={onPlanCard}
          onSetDayLimit={onSetDayLimit}
          onOpenCard={onOpenCard}
        />
      ) : view === 'table' ? (
        <TableView
          cards={visibleCards}
          columns={columns}
          labelsMap={labelsMap}
          customFields={boardMeta.customFields}
          selectedIds={new Set()}
          hasFinishingCol={hasFinishingCol}
          phone
          isReadOnly={isReadOnly}
          onOpenCard={onOpenCard}
          onToggleDone={isReadOnly ? undefined : onToggleDone}
        />
      ) : (
        <div
          ref={trackRef}
          className={styles.track}
          onScroll={(event) => {
            const { scrollLeft, clientWidth } = event.currentTarget;
            if (clientWidth) {
              onSetVisibleIndex(
                Math.max(0, Math.min(columns.length - 1, Math.round(scrollLeft / clientWidth))),
              );
            }
          }}
        >
          {columns.map((column, index) => {
            const hue = columnHue(column, index);
            const finished = isFinishingColumn(column);
            const list = visibleCards.filter((card) => card.column === column.id);

            return (
              <section
                key={column.id}
                className={styles.column}
                style={hueStyle(hue) as CSSProperties}
                data-column={column.id}
                aria-label={column.label}
              >
                <ul className={styles.list} data-list="">
                  {list.map((card, cardIdx) => (
                    <Fragment key={card.id}>
                      {drop?.column === column.id && drop.before === String(card.id) && slot}
                      <PhoneSwipeCard
                        card={card}
                        index={cardIdx}
                        lifted={Boolean(drop?.ids.includes(String(card.id)))}
                        finished={finished}
                        focusActive={Boolean(focusCardId && String(focusCardId) === String(card.id))}
                        canTick={hasFinishingCol}
                        isReadOnly={isReadOnly}
                        labelsMap={labelsMap}
                        boardMeta={boardMeta}
                        display={display}
                        resolveCoverUrl={resolveAssetUrl}
                        onOpen={onOpenCard}
                        onToggleDone={onToggleDone}
                        onQuickAct={(c) => setActionCardId(c.id)}
                        onStartHoldDrag={startDrag}
                        onKeyDown={onCardKeyDown}
                      />
                    </Fragment>
                  ))}
                  {drop?.column === column.id && drop.before === null && slot}
                  {!list.length && !drop && (
                    <li className={styles.empty}>
                      {hasActiveFilter
                        ? 'No cards match your filter.'
                        : liveCards.length || isReadOnly
                          ? 'Nothing here yet.'
                          : 'What needs doing? Add your first card below.'}
                    </li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {/* Thumb-Reach Bottom Controls: Above-Keyboard Quick-Add + Bottom Nav Dock */}
      {!isReadOnly && (
        <div ref={dockWrapRef} className={styles.phoneBottomStack}>
          {view === 'board' && (
            <Composer
              column={shown.label}
              labels={labels}
              inputRef={phoneInputRef}
              onAdd={(raw) => onAddCard(shown.id, raw)}
            />
          )}

          <nav className={styles.phoneDock} aria-label="Board views">
            <button
              type="button"
              className={styles.phoneDockTab}
              data-active={view === 'board' || undefined}
              aria-pressed={view === 'board'}
              onClick={() => {
                vibrate(5);
                onSetView('board');
              }}
            >
              <Columns3 size={19} aria-hidden="true" />
              <span>Board</span>
            </button>
            <button
              type="button"
              className={styles.phoneDockTab}
              data-active={view === 'week' || undefined}
              aria-pressed={view === 'week'}
              onClick={() => {
                vibrate(5);
                onSetView('week');
              }}
            >
              <CalendarDays size={19} aria-hidden="true" />
              <span>Week</span>
            </button>
            <button
              type="button"
              className={styles.phoneDockTab}
              data-active={view === 'table' || undefined}
              aria-pressed={view === 'table'}
              onClick={() => {
                vibrate(5);
                onSetView('table');
              }}
            >
              <LayoutList size={19} aria-hidden="true" />
              <span>List</span>
            </button>

            <button
              type="button"
              className={styles.phoneFabAdd}
              aria-label={`Quick add to ${shown.label}`}
              onClick={() => {
                vibrate(8);
                if (view !== 'board') onSetView('board');
                requestAnimationFrame(() => phoneInputRef.current?.focus());
              }}
            >
              <Plus size={22} strokeWidth={2.5} aria-hidden="true" />
            </button>

            <button
              type="button"
              className={styles.phoneDockMore}
              data-active={hasActiveFilter || undefined}
              aria-label="Board tools"
              onClick={() => {
                vibrate(5);
                setBoardSheetOpen(true);
              }}
            >
              <SlidersHorizontal size={19} aria-hidden="true" />
              {hasActiveFilter && <i className={styles.badgeDot} />}
            </button>
          </nav>
        </div>
      )}

      {/* Phone Card Quick-Actions Bottom Sheet (triggered by Left Swipe or ••• button) */}
      {actionCard && !isReadOnly && (
        <Sheet
          label={`Actions for ${actionCard.label || 'card'}`}
          phone
          initialDetent="half"
          onClose={() => setActionCardId(null)}
        >
          {(close) => {
            const now = new Date();
            const offsetIso = (d: number) =>
              toIsoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + d));
            const curDue = dueDay(actionCard);
            const isFocusing = Boolean(focusCardId && String(focusCardId) === String(actionCard.id));

            return (
              <div className={styles.sheetBody}>
                <h2 className={styles.sheetTitle}>{actionCard.label || 'Untitled'}</h2>

                {onToggleFocus && (
                  <button
                    type="button"
                    className={styles.workNowBtn}
                    data-running={isFocusing || undefined}
                    onClick={() => {
                      onToggleFocus(actionCard.id);
                      close();
                    }}
                  >
                    {isFocusing ? <Pause size={18} /> : <Play size={18} />}
                    <span>{isFocusing ? 'Stop the timer' : 'Work on this now'}</span>
                  </button>
                )}

                <div className={styles.phoneSheetGroup}>
                  <span className={styles.fieldLabel}>Move to column</span>
                  <div className={styles.phoneMoveGrid}>
                    {columns.map((col, idx) => {
                      const active = col.id === actionCard.column;
                      const hue = columnHue(col, idx);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          className={styles.phoneMovePill}
                          data-active={active || undefined}
                          style={hueStyle(hue) as CSSProperties}
                          onClick={() => {
                            vibrate(6);
                            onMoveCardTo(actionCard.id, col.id);
                            close();
                          }}
                        >
                          <span className={styles.hueDot} style={{ background: HUES[hue].dot }} />
                          <span>{col.label}</span>
                          {active && <Check size={15} className={styles.menuEnd} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.phoneSheetGroup}>
                  <span className={styles.fieldLabel}>Due day</span>
                  <div className={styles.pillStrip}>
                    {(
                      [
                        ['Today', offsetIso(0)],
                        ['Tomorrow', offsetIso(1)],
                        ['+7d', offsetIso(7)],
                        ['None', ''],
                      ] as const
                    ).map(([txt, iso]) => {
                      const active = iso ? curDue === iso : !curDue;
                      return (
                        <button
                          key={txt}
                          type="button"
                          data-active={active || undefined}
                          onClick={() => {
                            onUpdateCard(
                              actionCard.id,
                              { dueDate: iso || undefined, deadline: undefined },
                              iso ? `Due ${formatDue(iso, now)?.label ?? iso}` : 'Cleared due date',
                            );
                          }}
                        >
                          {txt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {labels.length > 0 && (
                  <div className={styles.phoneSheetGroup}>
                    <span className={styles.fieldLabel}>Labels</span>
                    <div className={styles.labelToggleRow}>
                      {labels.map((lab) => {
                        const has = (actionCard.labelIds ?? []).includes(lab.id);
                        return (
                          <button
                            key={lab.id}
                            type="button"
                            className={styles.phoneTouchLabel}
                            data-active={has || undefined}
                            style={hueStyle(lab.hue) as CSSProperties}
                            onClick={() => {
                              const cur = actionCard.labelIds ?? [];
                              const next = has ? cur.filter((x) => x !== lab.id) : [...cur, lab.id];
                              onUpdateCard(
                                actionCard.id,
                                { labelIds: next },
                                has ? `Removed ${lab.name}` : `Labelled ${lab.name}`,
                              );
                            }}
                          >
                            {has && <Check size={14} strokeWidth={2.75} />}
                            <span>{lab.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className={styles.phoneSheetGroup}>
                  <span className={styles.fieldLabel}>Priority</span>
                  <div className={styles.pillStrip}>
                    {PRIORITIES.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        data-active={(actionCard.priority ?? DEFAULT_PRIORITY) === p.value || undefined}
                        onClick={() =>
                          onUpdateCard(actionCard.id, { priority: p.value }, `Priority ${p.label}`)
                        }
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.actions}>
                  <button
                    type="button"
                    onClick={() => {
                      const target = actionCard;
                      close();
                      setTimeout(() => onOpenCard(target), 60);
                    }}
                  >
                    <MoreHorizontal size={20} /> Open all card details
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDuplicateCard(actionCard.id);
                      close();
                    }}
                  >
                    <Copy size={20} /> Copy card
                  </button>
                  <button
                    type="button"
                    data-danger=""
                    onClick={() => {
                      onArchiveCard(actionCard.id);
                      close();
                    }}
                  >
                    <Archive size={20} /> Archive card
                  </button>
                </div>
              </div>
            );
          }}
        </Sheet>
      )}

      {/* Phone Board Tools & Filter Bottom Sheet */}
      {boardSheetOpen && !isReadOnly && (
        <Sheet
          label="Board tools and filters"
          phone
          initialDetent="half"
          onClose={() => setBoardSheetOpen(false)}
        >
          {(close) => {
            const currentBg = boardMeta.background || DEFAULT_BACKGROUND;
            return (
              <div className={styles.sheetBody}>
                <h2 className={styles.sheetTitle}>Board tools</h2>

                <div className={styles.phoneSheetGroup}>
                  <span className={styles.fieldLabel}>
                    <Filter size={13} /> Filter cards
                  </span>
                  <input
                    type="search"
                    data-composite-input=""
                    className={styles.modalSearch}
                    aria-label="Find words in cards"
                    placeholder="Find words in cards…"
                    value={query}
                    onChange={(e) => onSetFilter({ query: e.target.value })}
                  />
                  <div className={styles.pillStrip}>
                    {(
                      [
                        ['late', 'Overdue'],
                        ['week', 'This week'],
                        ['none', 'No date'],
                      ] as const
                    ).map(([k, txt]) => (
                      <button
                        key={k}
                        type="button"
                        data-active={dueFilter === k || undefined}
                        onClick={() =>
                          onSetFilter({ dueFilter: dueFilter === k ? '' : k })
                        }
                      >
                        {txt}
                      </button>
                    ))}
                  </div>
                  {labels.length > 0 && (
                    <div className={styles.labelToggleRow} style={{ marginTop: 8 }}>
                      {labels.map((lab) => {
                        const active = labelFilter.includes(lab.id);
                        return (
                          <button
                            key={lab.id}
                            type="button"
                            className={styles.phoneTouchLabel}
                            data-active={active || undefined}
                            style={hueStyle(lab.hue) as CSSProperties}
                            onClick={() =>
                              onSetFilter({
                                labelFilter: active
                                  ? labelFilter.filter((x) => x !== lab.id)
                                  : [...labelFilter, lab.id],
                              })
                            }
                          >
                            {active && <Check size={14} />}
                            <span>{lab.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className={styles.phoneSheetGroup}>
                  <span className={styles.fieldLabel}>Page colour</span>
                  <div className={styles.pillStrip}>
                    {BACKGROUNDS.map((b) => (
                      <button
                        key={b.value}
                        type="button"
                        data-active={currentBg === b.value || undefined}
                        onClick={() => onSetBackground(b.value)}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.actions}>
                  {canUndo && (
                    <button
                      type="button"
                      onClick={() => {
                        onUndo();
                        close();
                      }}
                    >
                      <Undo2 size={20} /> Undo last change
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onOpenModal('automations');
                    }}
                  >
                    <Zap size={20} /> Automations
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onOpenModal('labels');
                    }}
                  >
                    <Tag size={20} /> Labels ({labels.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onOpenModal('customFields');
                    }}
                  >
                    <ListPlus size={20} /> Custom fields ({boardMeta.customFields?.length ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onOpenModal('archive');
                    }}
                  >
                    <Archive size={20} /> Archive ({archivedCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onOpenModal('templates');
                    }}
                  >
                    <LayoutTemplate size={20} /> Start from a template
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onOpenModal('trello');
                    }}
                  >
                    <Upload size={20} /> Bring in from Trello
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onExport('png');
                      close();
                    }}
                  >
                    <ImageIcon size={20} /> Export picture
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onExport('csv');
                      close();
                    }}
                  >
                    <FileSpreadsheet size={20} /> Export CSV table
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onExport('md');
                      close();
                    }}
                  >
                    <FileText size={20} /> Export Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onExport('ics');
                      close();
                    }}
                  >
                    <Calendar size={20} /> Export calendar (.ics)
                  </button>
                </div>
              </div>
            );
          }}
        </Sheet>
      )}
    </>
  );
}
