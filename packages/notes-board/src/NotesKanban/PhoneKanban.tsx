'use client';
import {
  memo,
  useCallback,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Archive,
  Calendar,
  CalendarDays,
  Check,
  CheckCheck,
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
  History,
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
import { flushSync } from 'react-dom';
import { Composer } from './AddCard';
import { CardGroups } from './CardGroups';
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
  isAway,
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
import {
  DUE_FILTERS,
  LENGTH_FILTERS,
  landsIn,
  laterDays,
  type BoardFilter,
  type FilterChip,
} from './filter';
import styles from './NotesKanban.module.css';

const SWIPE_THRESHOLD = 82;
const EDGE_GUARD_PX = 22;

interface PhoneSwipeCardProps {
  card: Card;
  index: number;
  lifted: boolean;
  selected: boolean;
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
const PhoneSwipeCard = memo(function PhoneSwipeCard({
  card,
  index,
  lifted,
  selected,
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
      slide.style.willChange = '';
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
          // Only the card in motion gets its own layer: a board can have a thousand.
          slide.style.willChange = 'transform';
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
          selected={selected}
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
});

export interface PhoneKanbanProps {
  noteTitle: string;
  columns: Column[];
  shown: Column;
  visibleIndex: number;
  visibleCards: Card[];
  liveCards: Card[];
  /** Without the ones that are away for now. */
  hereCards: Card[];
  weekCards: Card[];
  weekActions: Partial<ComponentProps<typeof WeekView>>;
  columnCards: (column: Column) => { list: Card[]; end: ReactNode };
  today: string;
  archivedCount: number;
  labels: BoardLabel[];
  labelsMap: ReadonlyMap<string, BoardLabel>;
  boardMeta: BoardMeta;
  view: 'board' | 'week' | 'table';
  display: DisplayOptions;
  filter: BoardFilter;
  filterChips: FilterChip[];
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
  /** `day`: also plans the card there, at the next free time. */
  onAddCard: (rawText: string, day?: string) => void;
  /** Where the next card goes, when + was carried to a place. */
  insertAt: { column: string; before: CardId | null } | null;
  onEndInsert: () => void;
  picked: CardId[];
  onPick: (ids: CardId[]) => void;
  onMoveMany: (ids: readonly CardId[], colId: string) => void;
  onChangeMany: (ids: readonly CardId[], summary: string, change: (card: Card) => Card) => void;
  onArchiveMany: (ids: readonly CardId[]) => void;
  onCopyMany: (ids: readonly CardId[]) => void;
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
  onSetFilter: (next: Partial<BoardFilter>) => void;
  onClearFilter: () => void;
  onPutAway: (ids: readonly CardId[], day: string) => void;
  onBringBack: (ids: readonly CardId[]) => void;
  onMoveToEdge: (ids: readonly CardId[], edge: 'top' | 'bottom') => void;
  onSetBackground: (bg: string) => void;
  onOpenModal: (modal: 'labels' | 'archive' | 'automations' | 'templates' | 'trello' | 'customFields' | 'lookback') => void;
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
  hereCards,
  weekCards,
  weekActions,
  columnCards,
  today,
  archivedCount,
  labels,
  labelsMap,
  boardMeta,
  view,
  display,
  filter,
  filterChips,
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
  insertAt,
  onEndInsert,
  picked,
  onPick,
  onMoveMany,
  onChangeMany,
  onArchiveMany,
  onCopyMany,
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
  onClearFilter,
  onPutAway,
  onBringBack,
  onMoveToEdge,
  onSetBackground,
  onOpenModal,
  onExport,
  onUndo,
  startDrag,
  onCardKeyDown,
}: PhoneKanbanProps) {
  const [actionIds, setActionIds] = useState<readonly CardId[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [shownDay, setShownDay] = useState('');
  const [boardSheetOpen, setBoardSheetOpen] = useState(false);
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const openActions = useCallback(
    (card: Card) => setActionIds(pickedRef.current.includes(card.id) ? pickedRef.current : [card.id]),
    [],
  );
  const scrubbingStripRef = useRef(false);
  const lastScrubColRef = useRef<string | null>(null);

  const actionCard = actionIds ? (liveCards.find((c) => c.id === actionIds[0]) ?? null) : null;
  const many = (actionIds?.length ?? 0) > 1;
  const actionDone = isFinishingColumn(columns.find(({ id }) => id === actionCard?.column));
  /** Changes the card, or all the picked ones, from the options sheet. */
  const change = (changes: Partial<Card>, summary: string) => {
    if (!actionIds || !actionCard) return;
    if (many) onChangeMany(actionIds, summary, (card) => ({ ...card, ...changes }));
    else onUpdateCard(actionCard.id, changes, summary);
  };
  const activeFocusCard = focusCardId
    ? liveCards.find((c) => String(c.id) === String(focusCardId))
    : undefined;

  const slot = drop ? (
    <li className={styles.slot} data-slot="" style={{ height: drop.height }} />
  ) : (
    <li className={styles.insertMark} data-slot="" aria-hidden="true" />
  );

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
            const allInCol = hereCards.filter((card) => card.column === column.id).length;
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
          {filterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className={styles.filterChip}
              onClick={() => onSetFilter(chip.clear)}
            >
              <span>{chip.label}</span>
              <X size={13} />
            </button>
          ))}
          <span className={styles.filterCount}>
            {visibleCards.length} of {liveCards.length}
          </span>
          <button
            type="button"
            className={styles.textLink}
            onClick={onClearFilter}
          >
            Clear all
          </button>
        </div>
      )}

      {/* Main Viewport: Paged Board Columns | Day Planner | Thumb List */}
      {view === 'week' ? (
        <WeekView
          cards={weekCards}
          {...weekActions}
          columns={columns}
          labelsMap={labelsMap}
          dayLimitMinutes={boardMeta.dayLimitMinutes}
          phone
          isReadOnly={isReadOnly}
          onPlanCard={onPlanCard}
          onSetDayLimit={onSetDayLimit}
          onOpenCard={onOpenCard}
          onShowDay={setShownDay}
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
            const { list, end } = columnCards(column);

            return (
              <section
                key={column.id}
                className={styles.column}
                style={hueStyle(hue) as CSSProperties}
                data-column={column.id}
                aria-label={column.label}
              >
                <ul className={styles.list} data-list="">
                  <CardGroups
                    cards={list}
                    drop={
                      drop
                        ? drop.column === column.id
                          ? landsIn(finished, list, drop)
                          : null
                        : insertAt?.column === column.id
                          ? { before: insertAt.before === null ? null : String(insertAt.before) }
                          : null
                    }
                    slot={slot}
                    mark={(card) =>
                      `${drop?.ids.includes(String(card.id)) ? 'h' : ''}${picked.includes(card.id) ? 'p' : ''}${String(focusCardId) === String(card.id) ? 't' : ''}`
                    }
                    look={[finished, hasFinishingCol, isReadOnly, labelsMap, boardMeta, display, resolveAssetUrl, onOpenCard]}
                    render={(card, cardIdx) => (
                      <PhoneSwipeCard
                        card={card}
                        index={cardIdx}
                        lifted={Boolean(drop?.ids.includes(String(card.id)))}
                        selected={picked.includes(card.id)}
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
                        onQuickAct={openActions}
                        onStartHoldDrag={startDrag}
                        onKeyDown={onCardKeyDown}
                      />
                    )}
                  />
                  {!list.length && !drop && (
                    <li className={styles.empty}>
                      {hasActiveFilter
                        ? 'No cards match your filter.'
                        : liveCards.length || isReadOnly
                          ? 'Nothing here yet.'
                          : 'What needs doing? Add your first card below.'}
                    </li>
                  )}
                  {end}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {/* Thumb-Reach Bottom Controls: Above-Keyboard Quick-Add + Bottom Nav Dock */}
      {!isReadOnly && picked.length > 0 && (
        <div className={styles.phonePickBar} role="toolbar" aria-label="Picked cards">
          <span>{picked.length} picked</span>
          <button type="button" onClick={() => setActionIds(picked)}>
            Change
          </button>
          <button type="button" onClick={() => onPick([])}>
            Done
          </button>
        </div>
      )}
      {picked.length === 0 && (
        <div className={styles.phoneBottomStack}>
          {!isReadOnly && (view === 'board' || adding) && (
            <Composer
              key={view}
              column={shown.label}
              hint={
                view === 'week'
                  ? `New card for ${formatDue(shownDay)?.label ?? 'this day'}`
                  : view === 'table'
                    ? 'New card'
                    : insertAt
                      ? 'New card right here'
                      : undefined
              }
              labels={labels}
              inputRef={phoneInputRef}
              onAdd={(raw) => onAddCard(raw, view === 'week' ? shownDay : undefined)}
              onLeave={() => {
                setAdding(false);
                onEndInsert();
              }}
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

            {!isReadOnly && <button
              type="button"
              className={styles.phoneFabAdd}
              aria-label="Quick add"
              data-new-card=""
              onPointerDown={view === 'board' ? startDrag : undefined}
              onClick={() => {
                vibrate(8);
                // The field has to be there before this touch ends, or the keyboard stays shut.
                flushSync(() => setAdding(true));
                phoneInputRef.current?.focus();
              }}
            >
              <Plus size={22} strokeWidth={2.5} aria-hidden="true" />
            </button>}

            <button
              type="button"
              className={styles.phoneDockMore}
              data-active={hasActiveFilter || undefined}
              aria-label={isReadOnly ? 'Filter cards' : 'Board tools'}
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
          label={many ? `Change ${actionIds!.length} cards` : `Actions for ${actionCard.label || 'card'}`}
          phone
          initialDetent="half"
          onClose={() => setActionIds(null)}
        >
          {(close) => {
            const now = new Date();
            const offsetIso = (d: number) =>
              toIsoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + d));
            const curDue = dueDay(actionCard);
            const isFocusing = Boolean(focusCardId && String(focusCardId) === String(actionCard.id));

            return (
              <div className={styles.sheetBody}>
                <h2 className={styles.sheetTitle}>
                  {many ? `${actionIds!.length} cards` : actionCard.label || 'Untitled'}
                </h2>

                {!many && <div className={styles.phoneTopActions}>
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
                  <button
                    type="button"
                    className={styles.pickBtn}
                    onClick={() => {
                      vibrate(6);
                      onPick([...picked.filter((id) => id !== actionCard.id), actionCard.id]);
                      if (view !== 'board') onSetView('board');
                      close();
                    }}
                  >
                    <CheckCheck size={18} /> Pick cards
                  </button>
                </div>}

                <div className={styles.phoneSheetGroup}>
                  <span className={styles.fieldLabel}>Move to column</span>
                  <div className={styles.phoneMoveGrid}>
                    {columns.map((col, idx) => {
                      const active = !many && col.id === actionCard.column;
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
                            if (many) {
                              onMoveMany(actionIds!, col.id);
                              onPick([]);
                            } else onMoveCardTo(actionCard.id, col.id);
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
                  {!actionDone && (
                    <div className={styles.pillStrip} style={{ marginTop: 8 }}>
                      {(['top', 'bottom'] as const).map((edge) => (
                        <button
                          key={edge}
                          type="button"
                          onClick={() => {
                            vibrate(6);
                            onMoveToEdge(actionIds!, edge);
                            close();
                          }}
                        >
                          To the {edge}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!actionDone && (
                  <div className={styles.phoneSheetGroup}>
                    <span className={styles.fieldLabel}>Not now, back on</span>
                    <div className={styles.pillStrip} role="group" aria-label="Not now, back on">
                      {isAway(actionCard, today) && (
                        <button
                          type="button"
                          onClick={() => {
                            onBringBack(actionIds!);
                            close();
                          }}
                        >
                          Bring back now
                        </button>
                      )}
                      {laterDays(now).map(([txt, day]) => (
                        <button
                          key={day}
                          type="button"
                          data-active={(!many && actionCard.hiddenUntil === day) || undefined}
                          onClick={() => {
                            vibrate(6);
                            onPutAway(actionIds!, day);
                            close();
                          }}
                        >
                          {txt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className={styles.phoneSheetGroup}>
                  <span className={styles.fieldLabel}>Due day</span>
                  <div className={styles.pillStrip}>
                    {(
                      [
                        ['Today', offsetIso(0)],
                        ['Tomorrow', offsetIso(1)],
                        ['1 week', offsetIso(7)],
                        ['None', ''],
                      ] as const
                    ).map(([txt, iso]) => {
                      const active = !many && (iso ? curDue === iso : !curDue);
                      return (
                        <button
                          key={txt}
                          type="button"
                          data-active={active || undefined}
                          onClick={() => {
                            change(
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

                <div className={styles.phoneSheetGroup}>
                  <span className={styles.fieldLabel}>Length</span>
                  <div className={styles.pillStrip}>
                    {[15, 30, 45, 60, 90, 120].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        data-active={(!many && actionCard.minutes === mins) || undefined}
                        onClick={() => {
                          const off = !many && actionCard.minutes === mins;
                          change(
                            { minutes: off ? undefined : mins, guessMinutes: undefined },
                            off ? 'Cleared length' : `Length set to ${formatLength(mins)}`,
                          );
                        }}
                      >
                        {formatLength(mins)}
                      </button>
                    ))}
                  </div>
                </div>

                {labels.length > 0 && (
                  <div className={styles.phoneSheetGroup}>
                    <span className={styles.fieldLabel}>Labels</span>
                    <div className={styles.labelToggleRow}>
                      {labels.map((lab) => {
                        const has = actionIds!.every((id) =>
                          liveCards.find((c) => c.id === id)?.labelIds?.includes(lab.id),
                        );
                        return (
                          <button
                            key={lab.id}
                            type="button"
                            className={styles.phoneTouchLabel}
                            data-active={has || undefined}
                            style={hueStyle(lab.hue) as CSSProperties}
                            onClick={() => {
                              const next = (cur: string[] = []) =>
                                has ? cur.filter((x) => x !== lab.id) : [...new Set([...cur, lab.id])];
                              const summary = has ? `Removed ${lab.name}` : `Labelled ${lab.name}`;
                              if (many)
                                onChangeMany(actionIds!, summary, (card) => ({ ...card, labelIds: next(card.labelIds) }));
                              else onUpdateCard(actionCard.id, { labelIds: next(actionCard.labelIds) }, summary);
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
                        data-active={(!many && (actionCard.priority ?? DEFAULT_PRIORITY) === p.value) || undefined}
                        onClick={() => change({ priority: p.value }, `Priority ${p.label}`)}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.actions}>
                  {!many && <button
                    type="button"
                    onClick={() => {
                      const target = actionCard;
                      close();
                      setTimeout(() => onOpenCard(target), 60);
                    }}
                  >
                    <MoreHorizontal size={20} /> Open all card details
                  </button>}
                  <button
                    type="button"
                    onClick={() => {
                      if (many) onCopyMany(actionIds!);
                      else onDuplicateCard(actionCard.id);
                      close();
                    }}
                  >
                    <Copy size={20} /> {many ? 'Copy cards' : 'Copy card'}
                  </button>
                  <button
                    type="button"
                    data-danger=""
                    onClick={() => {
                      if (many) onArchiveMany(actionIds!);
                      else onArchiveCard(actionCard.id);
                      close();
                    }}
                  >
                    <Archive size={20} /> {many ? 'Archive cards' : 'Archive card'}
                  </button>
                </div>
              </div>
            );
          }}
        </Sheet>
      )}

      {/* Phone Board Tools & Filter Bottom Sheet */}
      {boardSheetOpen && (
        <Sheet
          label={isReadOnly ? 'Filter cards' : 'Board tools and filters'}
          phone
          initialDetent="half"
          onClose={() => setBoardSheetOpen(false)}
        >
          {(close) => {
            const currentBg = boardMeta.background || DEFAULT_BACKGROUND;
            return (
              <div className={styles.sheetBody}>
                <h2 className={styles.sheetTitle}>{isReadOnly ? 'Filter cards' : 'Board tools'}</h2>

                <div className={styles.phoneSheetGroup}>
                  <span className={styles.fieldLabel}>
                    <Filter size={13} /> Filter cards
                  </span>
                  <input
                    type="search"
                    className={styles.modalSearch}
                    aria-label="Find words in cards"
                    placeholder="Find words in cards…"
                    value={filter.query}
                    onChange={(e) => onSetFilter({ query: e.target.value })}
                  />
                  <div className={styles.pillWrap}>
                    {DUE_FILTERS.map(([k, txt]) => (
                      <button
                        key={k}
                        type="button"
                        data-active={filter.dueFilter === k || undefined}
                        onClick={() => onSetFilter({ dueFilter: filter.dueFilter === k ? '' : k })}
                      >
                        {txt}
                      </button>
                    ))}
                    <button
                      type="button"
                      data-active={filter.important || undefined}
                      onClick={() => onSetFilter({ important: !filter.important })}
                    >
                      High and urgent
                    </button>
                    {LENGTH_FILTERS.map(([minutes, txt]) => (
                      <button
                        key={minutes}
                        type="button"
                        data-active={filter.maxLength === minutes || undefined}
                        onClick={() => onSetFilter({ maxLength: filter.maxLength === minutes ? 0 : minutes })}
                      >
                        {txt}
                      </button>
                    ))}
                  </div>
                  {labels.length > 0 && (
                    <div className={styles.labelToggleRow} style={{ marginTop: 8 }}>
                      {labels.map((lab) => {
                        const active = filter.labelFilter.includes(lab.id);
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
                                  ? filter.labelFilter.filter((x) => x !== lab.id)
                                  : [...filter.labelFilter, lab.id],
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

                {!isReadOnly && <><div className={styles.phoneSheetGroup}>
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
                      onOpenModal('lookback');
                    }}
                  >
                    <History size={20} /> Look back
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
                </div></>}
              </div>
            );
          }}
        </Sheet>
      )}
    </>
  );
}
