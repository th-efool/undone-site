'use client';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import {
  Archive,
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardPaste,
  Clock,
  Columns3,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Flag,
  FolderInput,
  Image as ImageIcon,
  Keyboard as KeyboardIcon,
  LayoutTemplate,
  ListChecks,
  ListPlus,
  MoreHorizontal,
  PanelLeftClose,
  Pause,
  Play,
  Plus,
  Rows3,
  SlidersHorizontal,
  Table2,
  Tag,
  Undo2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { AddCardRow, Composer } from './AddCard';
import { applyCardFinishedRules, evaluatePeriodicBoardRules } from './automations';
import {
  AutomationsModal,
  ArchiveModal,
  CustomFieldsModal,
  LabelsModal,
  ShortcutsModal,
  TemplatesModal,
  TrelloImportModal,
} from './BoardDialogs';
import { CardEditor, type CalendarLinks, type LinkedNoteOption } from './CardEditor';
import { CardGroups } from './CardGroups';
import { CardView } from './CardView';
import { ColumnMenu, ColumnName, ColumnSheet, type ColumnActions } from './ColumnControls';
import { FloatingMenu, type MenuAnchor, type MenuEntry } from './FloatingMenu';
import {
  boardToCsv,
  boardToIcs,
  boardToMarkdown,
  downloadBlob,
  exportBoardPicture,
} from './importExport';
import { DEFAULT_DISPLAY, KanbanCard, type DisplayOptions } from './KanbanCard';
import { parseQuickCard, parseQuickCardLines } from './parseQuickCard';
import { PhoneKanban } from './PhoneKanban';
import { TableView } from './TableView';
import { applyBoardTemplate } from './templates';
import { WeekView, buildPlannedIso, nextFreeHour, formatHourFloat, parsePlannedAt } from './WeekView';
import {
  BACKGROUNDS,
  DEFAULT_BACKGROUND,
  DEFAULT_COLUMNS,
  DEFAULT_PRIORITY,
  DEFAULT_TYPE,
  HUES,
  PRIORITIES,
  appendHistory,
  columnHue,
  dueDay,
  formatDue,
  formatLength,
  hueStyle,
  isFinishingColumn,
  moveCard,
  moveCards,
  moveColumnTo,
  newId,
  parseIsoDay,
  revertStep,
  sortCardsInColumn,
  toIsoDay,
  type BoardLabel,
  type BoardMeta,
  type BoardState,
  type Card,
  type CardId,
  type Column,
} from './board';
import { reducedMotion, useCardMotion, usePhone } from './motion';
import { NEW_CARD, useCardDrag } from './useCardDrag';
import styles from './NotesKanban.module.css';

export type { Column, Card, BoardMeta } from './board';

export interface KanbanHost {
  focusCardId?: string | null;
  focusCountdown?: string;
  onStartFocus?: (card: Card) => void;
  onStopFocus?: () => void;
  onOpenNote?: (noteId: string) => void;
  resolveAssetUrl?: (refOrHash: string) => string | undefined;
  calendarLinks?: CalendarLinks;
}

const TOAST_MS = 6500;
const PANEL_SPACE = 432;
const MAX_UNDO = 40;
const TYPING_GAP_MS = 2000;
const PREFS_PREFIX = 'undone_kanban_prefs_v1:';

type DueFilter = '' | 'late' | 'week' | 'none';
export type BoardViewMode = 'board' | 'week' | 'table';
export type LaneMode = '' | 'label' | 'priority';

interface BrowserPrefs {
  view: BoardViewMode;
  lane: LaneMode;
  display: DisplayOptions;
  query: string;
  dueFilter: DueFilter;
  labelFilter: string[];
}

function loadPrefs(noteId: string): BrowserPrefs {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(PREFS_PREFIX + noteId) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BrowserPrefs>;
      return {
        view: parsed.view === 'week' || parsed.view === 'table' ? parsed.view : 'board',
        lane: parsed.lane === 'label' || parsed.lane === 'priority' ? parsed.lane : '',
        display: { ...DEFAULT_DISPLAY, ...(parsed.display ?? {}) },
        query: typeof parsed.query === 'string' ? parsed.query : '',
        dueFilter: parsed.dueFilter === 'late' || parsed.dueFilter === 'week' || parsed.dueFilter === 'none' ? parsed.dueFilter : '',
        labelFilter: Array.isArray(parsed.labelFilter) ? parsed.labelFilter.map(String) : [],
      };
    }
  } catch {
    // Private mode or disabled storage
  }
  return { view: 'board', lane: '', display: { ...DEFAULT_DISPLAY }, query: '', dueFilter: '', labelFilter: [] };
}

interface UndoStep {
  before: BoardState;
  after: BoardState;
  label: string;
  /** Typing in one field is one step, not one per letter. */
  key?: string;
  at: number;
}

interface Toast {
  message: string;
  action?: string;
  run?: () => void;
}

type ActivePopup =
  | { kind: 'card'; anchor: MenuAnchor; ids: CardId[] }
  | { kind: 'moveto'; anchor: MenuAnchor; ids: CardId[] }
  | { kind: 'labels'; anchor: MenuAnchor; ids: CardId[] }
  | { kind: 'due'; anchor: MenuAnchor; ids: CardId[] }
  | { kind: 'length'; anchor: MenuAnchor; ids: CardId[] }
  | { kind: 'priority'; anchor: MenuAnchor; ids: CardId[] }
  | { kind: 'place'; anchor: MenuAnchor; column: string }
  | { kind: 'filter'; anchor: MenuAnchor }
  | { kind: 'display'; anchor: MenuAnchor }
  | { kind: 'board'; anchor: MenuAnchor }
  | { kind: 'export'; anchor: MenuAnchor };

type ActiveModal =
  | 'labels'
  | 'archive'
  | 'shortcuts'
  | 'automations'
  | 'templates'
  | 'trello'
  | 'customFields'
  | null;

function anchorBelow(el: Element | null): MenuAnchor {
  if (!el) return { x: 240, y: 80 };
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.bottom + 6 };
}

/** `isReadOnly`: the board and its cards can be opened and scrolled, nothing else. */
export function NotesKanban({
  noteId,
  notes,
  isReadOnly = false,
  host,
}: {
  noteId: string;
  notes: any;
  isReadOnly?: boolean;
  host?: KanbanHost;
}) {
  const note = notes?.state?.notes?.find((n: any) => n.id === noteId);
  const phone = usePhone();

  const [columns, _setColumns] = useState<Column[]>(
    note?.kanbanColumns?.length ? note.kanbanColumns : DEFAULT_COLUMNS,
  );
  const [cards, _setCards] = useState<Card[]>(
    Array.isArray(note?.kanbanCards) ? note.kanbanCards : [],
  );
  const [boardMeta, _setBoardMeta] = useState<BoardMeta>(
    note?.kanbanBoard && typeof note.kanbanBoard === 'object' ? note.kanbanBoard : {},
  );

  const [prefs, setPrefs] = useState<BrowserPrefs>(() => loadPrefs(noteId));
  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_PREFIX + noteId, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [noteId, prefs]);

  const columnsRef = useRef(columns);
  const cardsRef = useRef(cards);
  const boardRef = useRef(boardMeta);
  const noteIdRef = useRef(noteId);
  const patchNoteRef = useRef(notes?.actions?.patchNote);
  columnsRef.current = columns;
  cardsRef.current = cards;
  boardRef.current = boardMeta;
  noteIdRef.current = noteId;
  patchNoteRef.current = notes?.actions?.patchNote;

  const undoStackRef = useRef<UndoStep[]>([]);
  const [canUndo, setCanUndo] = useState(false);

  const lastAppliedRef = useRef<{ columns: unknown; cards: unknown; board: unknown }>({
    columns: note?.kanbanColumns,
    cards: note?.kanbanCards,
    board: note?.kanbanBoard,
  });

  /** Updates local state, then the parent. Never calls the parent inside a state updater. */
  const commit = useCallback(
    (
      patch: { kanbanColumns?: Column[]; kanbanCards?: Card[]; kanbanBoard?: BoardMeta },
      undoLabel?: string,
      undoKey?: string,
    ) => {
      if (undoLabel) {
        const before = { columns: columnsRef.current, cards: cardsRef.current, board: boardRef.current };
        const after = {
          columns: patch.kanbanColumns ?? before.columns,
          cards: patch.kanbanCards ?? before.cards,
          board: patch.kanbanBoard ?? before.board,
        };
        const steps = undoStackRef.current;
        const last = steps[steps.length - 1];
        const at = Date.now();
        if (undoKey && last?.key === undoKey && at - last.at < TYPING_GAP_MS) {
          steps[steps.length - 1] = { ...last, after, at };
        } else {
          undoStackRef.current = [
            ...steps.slice(-(MAX_UNDO - 1)),
            { before, after, label: undoLabel, key: undoKey, at },
          ];
        }
        setCanUndo(true);
        // An older "Undo" would now take back this change instead of its own.
        setToast((shownToast) => (shownToast?.action === 'Undo' ? null : shownToast));
      }
      const outPatch: Record<string, unknown> = {};
      if (patch.kanbanColumns) {
        columnsRef.current = patch.kanbanColumns;
        lastAppliedRef.current.columns = patch.kanbanColumns;
        _setColumns(patch.kanbanColumns);
        outPatch.kanbanColumns = patch.kanbanColumns;
      }
      if (patch.kanbanCards) {
        cardsRef.current = patch.kanbanCards;
        lastAppliedRef.current.cards = patch.kanbanCards;
        _setCards(patch.kanbanCards);
        outPatch.kanbanCards = patch.kanbanCards;
      }
      if (patch.kanbanBoard) {
        boardRef.current = patch.kanbanBoard;
        lastAppliedRef.current.board = patch.kanbanBoard;
        _setBoardMeta(patch.kanbanBoard);
        outPatch.kanbanBoard = patch.kanbanBoard;
      }
      patchNoteRef.current?.(noteIdRef.current, outPatch);
    },
    [],
  );

  useEffect(() => {
    if (!note) return;
    if (note.kanbanColumns && note.kanbanColumns !== lastAppliedRef.current.columns) {
      lastAppliedRef.current.columns = note.kanbanColumns;
      columnsRef.current = note.kanbanColumns;
      _setColumns(note.kanbanColumns);
    }
    if (Array.isArray(note.kanbanCards) && note.kanbanCards !== lastAppliedRef.current.cards) {
      lastAppliedRef.current.cards = note.kanbanCards;
      cardsRef.current = note.kanbanCards;
      _setCards(note.kanbanCards);
    }
    if (note.kanbanBoard && note.kanbanBoard !== lastAppliedRef.current.board) {
      lastAppliedRef.current.board = note.kanbanBoard;
      boardRef.current = note.kanbanBoard;
      _setBoardMeta(note.kanbanBoard);
    }
  }, [note?.kanbanColumns, note?.kanbanCards, note?.kanbanBoard]);

  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const filterBtnRef = useRef<HTMLButtonElement>(null);
  const displayBtnRef = useRef<HTMLButtonElement>(null);
  const boardMenuBtnRef = useRef<HTMLButtonElement>(null);
  const landedRef = useRef<string | null>(null);
  const focusRef = useRef<CardId | null>(null);
  const scrollEndRef = useRef<string | null>(null);
  const hoveredCardRef = useRef<CardId | null>(null);

  const [visible, setVisible] = useState(0);
  const [openCard, setOpenCard] = useState<{ id: CardId; column: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [addingColumnId, setAddingColumnId] = useState<string | null>(null);
  /** Where a card is being written between others: in front of `before`, or last. */
  const [insertAt, setInsertAt] = useState<{ column: string; before: CardId | null } | null>(null);
  const [sheetColumn, setSheetColumn] = useState<{ id: string; isNew: boolean } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [popup, setPopup] = useState<ActivePopup | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [readOnlyFolded, setReadOnlyFolded] = useState<ReadonlySet<string>>(
    () => new Set(columns.filter((c) => c.folded).map((c) => c.id)),
  );
  const [toast, setToast] = useState<Toast | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const isFolded = useCallback(
    (col: Column) => (isReadOnly ? readOnlyFolded.has(col.id) : Boolean(col.folded)),
    [isReadOnly, readOnlyFolded],
  );

  const setColumnFolded = useCallback(
    (id: string, folded: boolean) => {
      if (isReadOnly) {
        setReadOnlyFolded((prev) => {
          const next = new Set(prev);
          if (folded) next.add(id);
          else next.delete(id);
          return next;
        });
        return;
      }
      commit({
        kanbanColumns: columnsRef.current.map((col) =>
          col.id === id ? (folded ? { ...col, folded: true } : { ...col, folded: undefined }) : col,
        ),
      });
    },
    [commit, isReadOnly],
  );

  const labels = useMemo(() => boardMeta.labels ?? [], [boardMeta.labels]);
  const labelsMap = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);
  const liveCards = useMemo(() => cards.filter((c) => !c.archivedAt), [cards]);
  const archivedCount = cards.length - liveCards.length;
  const hasFinishingCol = useMemo(() => columns.some((c) => isFinishingColumn(c)), [columns]);

  const otherNotes = useMemo<LinkedNoteOption[]>(() => {
    const all = (notes?.state?.notes ?? []) as Array<{ id: string; title?: string; archived?: boolean }>;
    return all
      .filter((n) => n.id !== noteId && !n.archived)
      .map((n) => ({ id: n.id, title: n.title || 'Untitled note' }));
  }, [notes?.state?.notes, noteId]);

  const matchesFilter = useCallback(
    (card: Card) => {
      const q = prefs.query.trim().toLowerCase();
      if (q) {
        const hay = `${card.label ?? ''} ${card.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (prefs.labelFilter.length > 0) {
        const cLabels = card.labelIds ?? [];
        if (!prefs.labelFilter.some((id) => cLabels.includes(id))) return false;
      }
      if (prefs.dueFilter) {
        const day = dueDay(card);
        const col = columns.find((c) => c.id === card.column);
        const fin = isFinishingColumn(col);
        if (prefs.dueFilter === 'none') return !day;
        if (!day || fin) return false;
        const parsed = parseIsoDay(day);
        if (!parsed) return false;
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const diffDays = Math.round((parsed.getTime() - today.getTime()) / 86_400_000);
        if (prefs.dueFilter === 'late') return diffDays < 0;
        if (prefs.dueFilter === 'week') return diffDays <= 7;
      }
      return true;
    },
    [prefs.query, prefs.labelFilter, prefs.dueFilter, columns],
  );

  const visibleCards = useMemo(() => liveCards.filter(matchesFilter), [liveCards, matchesFilter]);
  const hasActiveFilter = Boolean(prefs.query.trim() || prefs.dueFilter || prefs.labelFilter.length > 0);

  const undo = useCallback(() => {
    const step = undoStackRef.current.pop();
    setCanUndo(undoStackRef.current.length > 0);
    if (!step) {
      setToast({ message: 'Nothing to undo' });
      return;
    }
    const back = revertStep(
      { columns: columnsRef.current, cards: cardsRef.current, board: boardRef.current },
      step.before,
      step.after,
    );
    commit({
      ...(back.columns !== columnsRef.current ? { kanbanColumns: back.columns } : {}),
      ...(back.cards !== cardsRef.current ? { kanbanCards: back.cards } : {}),
      ...(back.board !== boardRef.current ? { kanbanBoard: back.board } : {}),
    });
    if (openCard && !back.cards.some((c) => c.id === openCard.id && !c.archivedAt)) {
      setOpenCard(null);
    }
    setToast({ message: `Undone: ${step.label}` });
  }, [commit, openCard]);

  const shown = columns[Math.min(visible, columns.length - 1)] ?? columns[0]!;
  const editing = openCard && liveCards.find((card) => card.id === openCard.id);
  const columnElement = (id: string) =>
    [...(trackRef.current?.children ?? [])].find(
      (el) => (el as HTMLElement).dataset.column === id,
    ) as HTMLElement | undefined;

  const showColumn = useCallback((target: string | number) => {
    const track = trackRef.current;
    if (!track) return;
    const index =
      typeof target === 'string'
        ? columnsRef.current.findIndex(({ id }) => id === target)
        : Math.round(track.scrollLeft / Math.max(1, track.clientWidth)) + target;
    if (index < 0 || index >= columnsRef.current.length) return;
    track.scrollTo({
      left: index * track.clientWidth,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  }, []);

  /* ── Cards & Batch Actions ── */
  const showAllCards = useCallback(
    () => setPrefs((p) => ({ ...p, query: '', dueFilter: '', labelFilter: [] })),
    [],
  );

  const addCardFromRaw = (
    column: string,
    rawText: string,
    { before = null, day, say = false }: { before?: CardId | null; day?: string; say?: boolean } = {},
  ) => {
    const existingLabels = boardRef.current.labels ?? [];
    const { cards: parsedCards, newLabels } = parseQuickCardLines(rawText, existingLabels);
    if (!parsedCards.length) return;
    const now = new Date().toISOString();
    const targetCol = columnsRef.current.find((c) => c.id === column);
    const finishes = isFinishingColumn(targetCol);
    const activeFilterLabel = prefs.labelFilter[0];

    let busy: Card[] = cardsRef.current;
    const created: Card[] = parsedCards.map((p) => {
      const plannedAt =
        p.plannedAt ?? (day && !p.dueDate ? buildPlannedIso(day, nextFreeHour(busy, day)) : undefined);
      const effectiveLabels =
        p.labelIds.length > 0 ? p.labelIds : activeFilterLabel ? [activeFilterLabel] : [];
      const card: Card = {
        id: newId('card'),
        column,
        label: p.title,
        description: '',
        type: DEFAULT_TYPE,
        priority: p.priority,
        ...(effectiveLabels.length > 0 ? { labelIds: effectiveLabels } : {}),
        ...(p.dueDate ? { dueDate: p.dueDate } : {}),
        ...(plannedAt ? { plannedAt } : {}),
        ...(p.minutes ? { minutes: p.minutes } : {}),
        ...(finishes ? { doneAt: now } : {}),
        createdAt: now,
        updatedAt: now,
        history: [{ text: 'Made this card', at: now }],
      };
      busy = [...busy, card];
      return card;
    });

    const at = before === null ? -1 : cardsRef.current.findIndex((c) => c.id === before);
    if (at < 0) scrollEndRef.current = column;
    const nextBoard =
      newLabels.length > 0
        ? { ...boardRef.current, labels: [...existingLabels, ...newLabels] }
        : undefined;

    commit(
      {
        kanbanCards:
          at < 0 ? [...cardsRef.current, ...created] : cardsRef.current.toSpliced(at, 0, ...created),
        ...(nextBoard ? { kanbanBoard: nextBoard } : {}),
      },
      created.length > 1
        ? `added ${created.length} cards`
        : `added “${created[0]!.label!.slice(0, 28)}”`,
    );
    const many = created.length > 1;
    if (!created.some(matchesFilter)) {
      setToast({
        message: many ? 'Cards added, but your filter hides them' : 'Card added, but your filter hides it',
        action: 'Show',
        run: showAllCards,
      });
    } else if (many || say) {
      setToast({ message: many ? `${created.length} cards added` : 'Card added', action: 'Undo', run: undo });
    }
  };

  const updateCard = (id: CardId, changes: Partial<Card>, logMessage?: string) => {
    const now = new Date().toISOString();
    commit(
      {
        kanbanCards: cardsRef.current.map((card) =>
          card.id === id
            ? {
                ...card,
                ...changes,
                updatedAt: now,
                ...(logMessage ? { history: appendHistory(card, logMessage, now) } : {}),
              }
            : card,
        ),
      },
      logMessage ?? `edited “${(cardsRef.current.find((c) => c.id === id)?.label || 'card').slice(0, 24)}”`,
      logMessage ? undefined : `${id}:${Object.keys(changes).join()}`,
    );
  };

  const mutateCardsBatch = useCallback(
    (ids: readonly CardId[], summary: string, mutator: (card: Card, now: string) => Card) => {
      const idSet = new Set(ids.map(String));
      if (!idSet.size) return;
      const now = new Date().toISOString();
      const next = cardsRef.current.map((card) => {
        if (!idSet.has(String(card.id))) return card;
        const updated = mutator(card, now);
        return {
          ...updated,
          updatedAt: now,
          history: appendHistory(updated, summary, now),
        };
      });
      const firstCard = cardsRef.current.find((c) => idSet.has(String(c.id)));
      const msg =
        idSet.size > 1
          ? `${idSet.size} cards ${summary.toLowerCase()}`
          : `“${(firstCard?.label ?? 'Card').slice(0, 24)}” ${summary.toLowerCase()}`;
      commit({ kanbanCards: next }, msg);
      setToast({ message: msg, action: 'Undo', run: undo });
    },
    [commit, undo],
  );

  // Run periodic automations (due repeats/spaced revision returns & quiet-card moves) on open and rule changes
  useEffect(() => {
    if (isReadOnly) return;
    const result = evaluatePeriodicBoardRules(
      columnsRef.current,
      cardsRef.current,
      boardRef.current.automations,
    );
    if (!result.changed) return;
    commit(
      {
        kanbanColumns: result.columns,
        kanbanCards: result.cards,
      },
      result.summary,
    );
    setToast({ message: result.summary, action: 'Undo', run: undo });
  }, [
    isReadOnly,
    boardMeta.automations?.moveQuietCards,
    boardMeta.automations?.quietDays,
    boardMeta.automations?.quietColumnId,
    boardMeta.automations?.spacedRevision,
    commit,
    undo,
  ]);

  /** Dropping into a row gives the card that row's priority or label. */
  const withRowValue = (c: Card, row: string | undefined): Card => {
    if (row === undefined) return c;
    if (prefs.lane === 'priority') {
      return { ...c, priority: row === 'urgent' || row === 'high' ? row : 'medium' };
    }
    if (prefs.lane === 'label') {
      return { ...c, labelIds: row ? [row, ...(c.labelIds ?? []).filter((x) => x !== row)] : [] };
    }
    return c;
  };

  const finishFrom = (card: Card, from: string | undefined, now: Date): Card => {
    const done = applyCardFinishedRules(card, boardRef.current.automations, now);
    return from === undefined || isFinishingColumn(columnsRef.current.find((c) => c.id === from))
      ? done
      : { ...done, cameFrom: from };
  };

  const place = (id: CardId, column: string, before: CardId | null = null, laneValue?: string) => {
    const prevCard = cardsRef.current.find((c) => c.id === id);
    const next = moveCard(cardsRef.current, id, column, before);
    if (next === cardsRef.current && laneValue === undefined) return;
    const destCol = columnsRef.current.find((item) => item.id === column);
    const finished = isFinishingColumn(destCol);
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const withMeta = next.map((c) => {
      if (c.id !== id) return c;
      let updated = withRowValue(c, laneValue);
      if (prevCard && prevCard.column !== column) {
        if (finished) {
          updated = finishFrom(updated, prevCard.column, nowDate);
        } else {
          updated = {
            ...updated,
            doneAt: undefined,
            cameFrom: undefined,
            returnAt: undefined,
            history: appendHistory(updated, `Moved to ${destCol?.label ?? column}`, now),
          };
        }
      }
      return updated;
    });
    commit(
      { kanbanCards: withMeta },
      prevCard && prevCard.column !== column ? `moved to ${destCol?.label ?? column}` : 'moved card',
    );
    const list = withMeta.filter((card) => card.column === column && !card.archivedAt);
    setAnnouncement(
      `${destCol?.label}, position ${list.findIndex((card) => card.id === id) + 1} of ${list.length}`,
    );
  };

  const moveBatchToColumn = useCallback(
    (ids: readonly CardId[], targetColId: string) => {
      if (!ids.length) return;
      if (ids.length === 1) {
        place(ids[0]!, targetColId);
        return;
      }
      const destCol = columnsRef.current.find((c) => c.id === targetColId);
      const finished = isFinishingColumn(destCol);
      const nowDate = new Date();
      const now = nowDate.toISOString();
      const from = new Map(cardsRef.current.map((c) => [String(c.id), c.column]));
      const moved = moveCards(cardsRef.current, ids, targetColId, null).map((c) => {
        if (!ids.some((x) => String(x) === String(c.id))) return c;
        if (finished) return finishFrom(c, from.get(String(c.id)), nowDate);
        return {
          ...c,
          doneAt: undefined,
          cameFrom: undefined,
          returnAt: undefined,
          history: appendHistory(c, `Moved to ${destCol?.label ?? targetColId}`, now),
        };
      });
      const msg = `${ids.length} cards moved to ${destCol?.label ?? targetColId}`;
      commit({ kanbanCards: moved }, msg);
      setToast({ message: msg, action: 'Undo', run: undo });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commit, undo],
  );

  const archiveCards = useCallback(
    (ids: readonly CardId[]) => {
      const idSet = new Set(ids.map(String));
      if (!idSet.size) return;
      const now = new Date().toISOString();
      const next = cardsRef.current.map((c) =>
        idSet.has(String(c.id))
          ? { ...c, archivedAt: now, updatedAt: now, history: appendHistory(c, 'Archived', now) }
          : c,
      );
      if (openCard && idSet.has(String(openCard.id))) setOpenCard(null);
      setSelectedIds((prev) => {
        if (!prev.size) return prev;
        const copy = new Set(prev);
        idSet.forEach((id) => copy.delete(id));
        return copy;
      });
      const first = cardsRef.current.find((c) => idSet.has(String(c.id)));
      const msg =
        idSet.size > 1
          ? `${idSet.size} cards archived`
          : `“${(first?.label ?? 'Card').slice(0, 24)}” archived`;
      commit({ kanbanCards: next }, msg);
      setToast({ message: msg, action: 'Undo', run: undo });
    },
    [commit, openCard, undo],
  );

  const duplicateCards = useCallback(
    (ids: readonly CardId[]) => {
      const idSet = new Set(ids.map(String));
      if (!idSet.size) return;
      const now = new Date().toISOString();
      const next: Card[] = [];
      for (const card of cardsRef.current) {
        next.push(card);
        if (idSet.has(String(card.id))) {
          next.push({
            ...structuredClone(card),
            id: newId('card'),
            label: `${card.label ?? 'Untitled'} copy`,
            createdAt: now,
            updatedAt: now,
            history: [{ text: 'Copied card', at: now }],
          });
        }
      }
      const msg = idSet.size > 1 ? `${idSet.size} cards copied` : 'Card copied';
      commit({ kanbanCards: next }, msg);
      setToast({ message: msg, action: 'Undo', run: undo });
    },
    [commit, undo],
  );

  const toggleFocusOnCard = useCallback(
    (cardId: CardId) => {
      const card = cardsRef.current.find((c) => String(c.id) === String(cardId));
      if (!card) return;
      if (host?.focusCardId && String(host.focusCardId) === String(card.id)) {
        host.onStopFocus?.();
        setToast({ message: 'Timer stopped' });
        return;
      }
      host?.onStartFocus?.(card);
      const autos = boardRef.current.automations;
      if (autos?.moveOnTimer !== false) {
        const doingCol =
          (autos?.doingColumnId
            ? columnsRef.current.find((c) => c.id === autos.doingColumnId)
            : undefined) ??
          columnsRef.current.find(
            (c) => c.id === 'doing' || /\b(doing|progress|focus)\b/i.test(c.label),
          );
        if (doingCol && card.column !== doingCol.id) {
          place(card.id, doingCol.id);
        }
      }
      setToast({
        message: `${formatLength(card.minutes || 25)} timer started on “${(card.label ?? 'Card').slice(0, 24)}”`,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [host],
  );

  const toggleCardDone = useCallback(
    (card: Card) => {
      const currentCol = columnsRef.current.find((c) => c.id === card.column);
      const finishCol = columnsRef.current.find((c) => isFinishingColumn(c));
      const open = columnsRef.current.filter((c) => !isFinishingColumn(c));
      const reopening = isFinishingColumn(currentCol);
      const targetCol = reopening ? (open.find((c) => c.id === card.cameFrom) ?? open[0]) : finishCol;
      if (!targetCol || targetCol.id === card.column) return;
      place(card.id, targetCol.id);
      const back = cardsRef.current.find((c) => c.id === card.id)?.returnAt;
      setToast({
        message: reopening
          ? `Back in ${targetCol.label}`
          : back
            ? `Finished. Comes back ${formatDue(back)?.label ?? back}`
            : 'Finished',
        action: 'Undo',
        run: undo,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [undo],
  );

  const deleteCard = (id: CardId) => {
    const item = cardsRef.current.find((card) => card.id === id);
    if (!item) return;
    setOpenCard(null);
    commit(
      { kanbanCards: cardsRef.current.filter((card) => card.id !== id) },
      `deleted “${(item.label ?? 'card').slice(0, 24)}”`,
    );
    setToast({ message: 'Card deleted', action: 'Undo', run: undo });
  };

  const closeCard = () => {
    if (openCard && editing) {
      focusRef.current = editing.id;
      const to = columns.find(({ id }) => id === editing.column);
      if (phone && to && editing.column !== openCard.column) {
        setToast({ message: `Moved to ${to.label}`, action: 'Show', run: () => showColumn(to.id) });
      }
    }
    setOpenCard(null);
  };

  const pickingRef = useRef(false);
  pickingRef.current = selectedIds.size > 0;
  const handleCardClick = useCallback(
    (card: Card, event?: MouseEvent<HTMLElement>) => {
      if (
        !isReadOnly &&
        event &&
        (event.shiftKey || event.ctrlKey || event.metaKey || (phone && pickingRef.current))
      ) {
        event.preventDefault();
        const key = String(card.id);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        });
        return;
      }
      setOpenCard((prev) => (prev?.id === card.id && !phone ? null : { id: card.id, column: card.column }));
    },
    [isReadOnly, phone],
  );

  const handleCardMenu = useCallback(
    (card: Card, anchor: MenuAnchor) => {
      if (isReadOnly) return;
      const key = String(card.id);
      const ids: CardId[] = selectedIds.has(key)
        ? cardsRef.current.filter((c) => selectedIds.has(String(c.id))).map((c) => c.id)
        : [card.id];
      setPopup({ kind: 'card', anchor, ids });
    },
    [isReadOnly, selectedIds],
  );

  const handleCardHover = useCallback((cardId: CardId | null) => {
    hoveredCardRef.current = cardId;
  }, []);

  /** Alt+arrows move the focused card without a mouse. */
  const moveByKey = (event: KeyboardEvent<HTMLElement>, card: Card) => {
    if (!event.altKey || !event.key.startsWith('Arrow')) return;
    event.preventDefault();
    focusRef.current = card.id;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const at = columnsRef.current.findIndex(({ id }) => id === card.column);
      const to = columnsRef.current[at + (event.key === 'ArrowLeft' ? -1 : 1)];
      if (!to) return;
      if (to.folded) setColumnFolded(to.id, false);
      place(card.id, to.id);
      if (phone) showColumn(to.id);
      return;
    }
    const list = cardsRef.current.filter(({ column, archivedAt }) => column === card.column && !archivedAt);
    const at = list.findIndex(({ id }) => id === card.id);
    if (event.key === 'ArrowUp' && at > 0) place(card.id, card.column, list[at - 1]!.id);
    if (event.key === 'ArrowDown' && at < list.length - 1)
      place(card.id, card.column, list[at + 2]?.id ?? null);
  };
  const moveByKeyRef = useRef(moveByKey);
  moveByKeyRef.current = moveByKey;
  const onCardKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>, card: Card) => moveByKeyRef.current(event, card),
    [],
  );

  const { target: drop, columnTarget, startDrag, startColumnDrag } = useCardDrag({
    root: rootRef,
    track: trackRef,
    ghostClass: styles.ghost,
    phone,
    selectedIds,
    showColumn,
    onDrop: ({ id, ids, column, lane, before }) => {
      const real = (text: string | null) =>
        cardsRef.current.find((card) => String(card.id) === text)?.id ?? null;
      if (id === NEW_CARD) {
        setInsertAt({ column, before: real(before) });
        phoneInputRef.current?.focus();
        return;
      }
      landedRef.current = id;
      if (ids.length > 1) {
        const realIds = ids.map((item) => real(item)).filter((v): v is CardId => v !== null);
        const destCol = columnsRef.current.find((c) => c.id === column);
        const finished = isFinishingColumn(destCol);
        const nowDate = new Date();
        const from = new Map(cardsRef.current.map((c) => [String(c.id), c.column]));
        const moving = new Set(realIds.map(String));
        const next = moveCards(cardsRef.current, realIds, column, real(before)).map((c) => {
          if (!moving.has(String(c.id))) return c;
          const placed = withRowValue(c, lane);
          if (from.get(String(c.id)) === column) return placed;
          return finished
            ? finishFrom(placed, from.get(String(c.id)), nowDate)
            : {
                ...placed,
                doneAt: undefined,
                returnAt: undefined,
                cameFrom: undefined,
                history: appendHistory(placed, `Moved to ${destCol?.label ?? column}`, nowDate.toISOString()),
              };
        });
        const msg = `${realIds.length} cards moved to ${destCol?.label ?? column}`;
        commit({ kanbanCards: next }, msg);
        setToast({ message: msg, action: 'Undo', run: undo });
        return;
      }
      const primaryId = real(id);
      if (primaryId !== null) place(primaryId, column, real(before), lane);
    },
    onColumnDrop: (dragId, overId) => {
      const next = moveColumnTo(columnsRef.current, dragId, overId);
      if (next !== columnsRef.current) {
        const colLabel = columnsRef.current.find((c) => c.id === dragId)?.label ?? 'column';
        commit({ kanbanColumns: next }, `moved ${colLabel}`);
      }
    },
  });

  /* ── Columns ── */
  const actions: ColumnActions = {
    rename: (id, label) =>
      commit({
        kanbanColumns: columnsRef.current.map((column) =>
          column.id === id ? { ...column, label } : column,
        ),
      }, 'renamed column', `${id}:name`),
    setHue: (id, hue) => {
      const col = columnsRef.current.find((c) => c.id === id);
      commit(
        {
          kanbanColumns: columnsRef.current.map((column) =>
            column.id === id ? { ...column, hue } : column,
          ),
        },
        `${col?.label ?? 'column'} set to ${HUES[hue].label.toLowerCase()}`,
      );
    },
    setLimit: (id, limit) => {
      const col = columnsRef.current.find((c) => c.id === id);
      commit(
        {
          kanbanColumns: columnsRef.current.map((column) =>
            column.id === id ? { ...column, limit } : column,
          ),
        },
        limit ? `${col?.label ?? 'column'} warns after ${limit}` : 'removed column limit',
      );
      setToast({ message: limit ? `${col?.label} warns after ${limit} cards` : 'Limit removed' });
    },
    toggleFinishes: (id) => {
      const col = columnsRef.current.find((c) => c.id === id);
      if (!col) return;
      const nextFinishes = !isFinishingColumn(col);
      commit(
        {
          kanbanColumns: columnsRef.current.map((column) =>
            column.id === id ? { ...column, finishes: nextFinishes } : column,
          ),
        },
        `${col.label} ${nextFinishes ? 'finishes cards' : 'stops finishing cards'}`,
      );
      setToast({
        message: nextFinishes ? `${col.label} now finishes cards` : `${col.label} no longer finishes cards`,
      });
    },
    sort: (id, by) => {
      const col = columnsRef.current.find((c) => c.id === id);
      const next = sortCardsInColumn(cardsRef.current, id, by);
      if (next === cardsRef.current) return;
      commit({ kanbanCards: next }, `sorted ${col?.label ?? 'column'}`);
      setToast({ message: `Sorted ${col?.label}`, action: 'Undo', run: undo });
    },
    move: (id, step) => {
      const next = [...columnsRef.current];
      const at = next.findIndex((column) => column.id === id);
      if (at < 0 || at + step < 0 || at + step >= next.length) return;
      const [column] = next.splice(at, 1);
      if (!column) return;
      next.splice(at + step, 0, column);
      commit({ kanbanColumns: next }, `moved ${column.label}`);
      requestAnimationFrame(() =>
        phone
          ? showColumn(id)
          : columnElement(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
      );
    },
    moveAllCards: (fromId, toId) => {
      const toCol = columnsRef.current.find((c) => c.id === toId);
      const movingIds = cardsRef.current
        .filter((c) => c.column === fromId && !c.archivedAt)
        .map((c) => c.id);
      if (!movingIds.length || !toCol) return;
      moveBatchToColumn(movingIds, toId);
    },
    archiveAllCards: (id) => {
      const ids = cardsRef.current
        .filter((c) => c.column === id && !c.archivedAt)
        .map((c) => c.id);
      archiveCards(ids);
    },
    fold: (id, folded) => setColumnFolded(id, folded),
    remove: (id) => {
      const column = columnsRef.current.find((item) => item.id === id);
      if (!column) return;
      const live = cardsRef.current.filter((card) => card.column === id && !card.archivedAt).length;
      const at = columnsRef.current.indexOf(column);
      const heir = columnsRef.current[at - 1] ?? columnsRef.current[at + 1];
      if (!heir) return;
      const now = new Date().toISOString();
      setOpenCard(null);
      commit(
        {
          kanbanColumns: columnsRef.current.filter((item) => item.id !== id),
          kanbanCards: cardsRef.current.map((card) =>
            card.column !== id
              ? card
              : card.archivedAt
                ? { ...card, column: heir.id }
                : {
                    ...card,
                    column: heir.id,
                    archivedAt: now,
                    updatedAt: now,
                    history: appendHistory(card, `Archived when ${column.label} was deleted`, now),
                  },
          ),
        },
        `deleted ${column.label}`,
      );
      const kept = live ? `. ${live} card${live > 1 ? 's are' : ' is'} in the archive` : '';
      setToast({
        message: `Deleted ${column.label}${kept}`,
        action: 'Undo',
        run: undo,
      });
    },
  };

  const addColumn = () => {
    const id = newId('col');
    commit(
      { kanbanColumns: [...columnsRef.current, { id, label: 'New column', hue: 'grey' }] },
      'added column',
    );
    if (phone) setSheetColumn({ id, isNew: true });
    else setRenaming(id);
    requestAnimationFrame(() =>
      phone ? showColumn(id) : trackRef.current?.scrollTo({ left: trackRef.current.scrollWidth }),
    );
  };

  /** Opens a field for a new card right below `id`. */
  const writeBelow = (id: CardId) => {
    const card = cardsRef.current.find((c) => c.id === id);
    if (!card) return;
    const list = visibleCards.filter((c) => c.column === card.column);
    const before = list[list.findIndex((c) => c.id === id) + 1]?.id ?? null;
    if (prefs.view !== 'board' || prefs.lane) setPrefs((p) => ({ ...p, view: 'board', lane: '' }));
    startWriting(card.column, before);
  };
  const startWriting = (column: string, before: CardId | null = null) => {
    if (columnsRef.current.find((c) => c.id === column)?.folded) setColumnFolded(column, false);
    if (before === null) {
      setInsertAt(null);
      setAddingColumnId(column);
    } else {
      setAddingColumnId(null);
      setInsertAt({ column, before });
    }
  };
  const pasteCards = async (column: string) => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      setToast({ message: 'Your browser did not allow that. Press Ctrl V instead.' });
      return;
    }
    if (text.trim()) addCardFromRaw(column, text, { say: true });
    else setToast({ message: 'There are no words to paste' });
  };
  const latest = useRef({ writeBelow, addCardFromRaw });
  latest.current = { writeBelow, addCardFromRaw };

  // Ctrl V anywhere on the board, outside a field, makes cards of the copied lines.
  useEffect(() => {
    if (isReadOnly || modal || popup || openCard) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, select, [contenteditable], dialog')) return;
      if (target && target !== document.body && !rootRef.current?.contains(target)) return;
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!text.trim()) return;
      event.preventDefault();
      const pointed = cardsRef.current.find((c) => c.id === hoveredCardRef.current)?.column;
      const column = pointed ?? columnsRef.current.find((c) => !isFinishingColumn(c))?.id ?? columnsRef.current[0]?.id;
      if (column) latest.current.addCardFromRaw(column, text, { say: true });
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [isReadOnly, modal, popup, openCard]);

  /** The column under the pointer, also when it points below the column's end. */
  const columnUnder = (target: Element, x: number): string | null => {
    const inside = target.closest<HTMLElement>('[data-column]')?.dataset.column;
    if (inside) return inside;
    const over = [...(trackRef.current?.querySelectorAll<HTMLElement>(':scope > [data-column]') ?? [])].find((el) => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && x >= box.left && x <= box.right;
    });
    return over?.dataset.column ?? null;
  };
  const TAKEN = '[data-card], button, input, textarea, select, dialog, [popover], [role="menu"], header';
  const onEmptyDoubleClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element;
    if (target.closest(TAKEN) || prefs.lane) return;
    const column = columnUnder(target, event.clientX);
    if (column) startWriting(column);
  };
  const onEmptyMenu = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element;
    const heading = target.closest('header')?.closest<HTMLElement>('[data-column]');
    if (heading && !target.closest('input')) {
      event.preventDefault();
      const openMenu = () => heading.querySelector<HTMLElement>('header [popovertarget]')?.click();
      // Some systems ask for the menu while the button is still down; lifting it would close the menu again.
      if (event.buttons) window.addEventListener('pointerup', () => setTimeout(openMenu), { once: true });
      else openMenu();
      return;
    }
    if (target.closest(TAKEN)) return;
    event.preventDefault();
    const anchor = { x: event.clientX, y: event.clientY };
    const column = columnUnder(target, event.clientX);
    setPopup(column ? { kind: 'place', anchor, column } : { kind: 'board', anchor });
  };

  /* ── Point-and-Press Keyboard Shortcuts ── */
  useEffect(() => {
    if (isReadOnly) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (popup) {
          e.preventDefault();
          setPopup(null);
          return;
        }
        if (selectedIds.size > 0) {
          e.preventDefault();
          setSelectedIds(new Set());
          return;
        }
      }

      if (modal || popup) return;

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }

      if (e.altKey) return;

      // Determine target card(s): hovered card, focused card element, or open card
      const focusedEl = document.activeElement as HTMLElement | null;
      const focusedCardId = focusedEl?.closest<HTMLElement>('[data-card]')?.dataset.card ?? null;
      const rawActiveId = hoveredCardRef.current ?? focusedCardId ?? openCard?.id ?? null;
      const activeCard =
        rawActiveId !== null
          ? cardsRef.current.find((c) => String(c.id) === String(rawActiveId) && !c.archivedAt)
          : undefined;
      const targetIds: CardId[] =
        selectedIds.size > 0
          ? cardsRef.current.filter((c) => selectedIds.has(String(c.id)) && !c.archivedAt).map((c) => c.id)
          : activeCard
            ? [activeCard.id]
            : [];

      const cardEl = activeCard
        ? [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-card]') ?? [])].find(
            (el) => el.dataset.card === String(activeCard.id),
          ) ?? null
        : null;
      const cardRect = cardEl?.getBoundingClientRect();
      const cardAnchor: MenuAnchor = cardRect
        ? { x: cardRect.left + 20, y: cardRect.top + 34 }
        : { x: 280, y: 120 };

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (targetIds.length) {
          e.preventDefault();
          duplicateCards(targetIds);
        }
        return;
      }
      if (e.ctrlKey || e.metaKey) return;

      const key = e.key;
      const low = key.toLowerCase();

      if (key === '?') {
        e.preventDefault();
        setModal('shortcuts');
        return;
      }
      if (low === 'f') {
        e.preventDefault();
        setPopup({ kind: 'filter', anchor: anchorBelow(filterBtnRef.current) });
        return;
      }
      if (low === 'v') {
        e.preventDefault();
        setPopup({ kind: 'display', anchor: anchorBelow(displayBtnRef.current) });
        return;
      }
      if (low === 'n') {
        e.preventDefault();
        if (prefs.view !== 'board') setPrefs((p) => ({ ...p, view: 'board' }));
        if (phone) {
          phoneInputRef.current?.focus();
          return;
        }
        if (e.shiftKey && activeCard) {
          latest.current.writeBelow(activeCard.id);
          return;
        }
        const targetColId = activeCard?.column ?? columnsRef.current[0]?.id;
        if (targetColId) {
          const col = columnsRef.current.find((c) => c.id === targetColId);
          if (col?.folded) setColumnFolded(targetColId, false);
          setAddingColumnId(targetColId);
        }
        return;
      }

      // Walk cards with plain Arrow keys
      if (key.startsWith('Arrow')) {
        const root = trackRef.current;
        if (!root) return;
        const allBtns = [...root.querySelectorAll<HTMLElement>('[data-card] > button:first-of-type')];
        if (!allBtns.length) return;
        const currentCardLi = focusedEl?.closest<HTMLElement>('[data-card]');
        if (!currentCardLi) {
          e.preventDefault();
          allBtns[0]?.focus();
          return;
        }
        const colEl = currentCardLi.closest<HTMLElement>('[data-column]');
        if (!colEl) return;
        e.preventDefault();
        const inCol = [...colEl.querySelectorAll<HTMLElement>('[data-card] > button:first-of-type')];
        const idx = inCol.indexOf(currentCardLi.querySelector('button')!);
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          const nextBtn = inCol[idx + (key === 'ArrowDown' ? 1 : -1)];
          nextBtn?.focus();
        } else {
          const nonEmptyCols = [...root.querySelectorAll<HTMLElement>('[data-column]')].filter((c) =>
            c.querySelector('[data-card]'),
          );
          const colIdx = nonEmptyCols.indexOf(colEl) + (key === 'ArrowRight' ? 1 : -1);
          const destCol = nonEmptyCols[colIdx];
          if (destCol) {
            const destBtns = [...destCol.querySelectorAll<HTMLElement>('[data-card] > button:first-of-type')];
            (destBtns[Math.min(idx, destBtns.length - 1)] ?? destBtns[0])?.focus();
          }
        }
        hoveredCardRef.current = null;
        return;
      }

      if (!targetIds.length) return;

      if (low === 'm') {
        e.preventDefault();
        setPopup({ kind: 'moveto', anchor: cardAnchor, ids: targetIds });
        return;
      }
      if (low === 'l') {
        e.preventDefault();
        setPopup({ kind: 'labels', anchor: cardAnchor, ids: targetIds });
        return;
      }
      if (low === 'd') {
        e.preventDefault();
        setPopup({ kind: 'due', anchor: cardAnchor, ids: targetIds });
        return;
      }
      if (low === 't') {
        e.preventDefault();
        setPopup({ kind: 'length', anchor: cardAnchor, ids: targetIds });
        return;
      }
      if (low === 'p') {
        e.preventDefault();
        setPopup({ kind: 'priority', anchor: cardAnchor, ids: targetIds });
        return;
      }
      if (low === 'w' && activeCard) {
        e.preventDefault();
        toggleFocusOnCard(activeCard.id);
        return;
      }
      if (low === 'c') {
        e.preventDefault();
        archiveCards(targetIds);
        return;
      }
      if (low === 'x' && activeCard) {
        e.preventDefault();
        const k = String(activeCard.id);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(k)) next.delete(k);
          else next.add(k);
          return next;
        });
        return;
      }
      if ((key === 'Enter' || key === ' ') && activeCard) {
        // Native focused <button> already fires onClick on Enter/Space; only handle hover-without-focus!
        if (target?.closest('button')) return;
        e.preventDefault();
        setOpenCard((prev) =>
          prev?.id === activeCard.id ? null : { id: activeCard.id, column: activeCard.column },
        );
        return;
      }
      if ((key === '>' || key === '<') && activeCard) {
        e.preventDefault();
        const colIdx = columnsRef.current.findIndex((c) => c.id === activeCard.column);
        const dest = columnsRef.current[colIdx + (key === '>' ? 1 : -1)];
        if (dest) {
          if (dest.folded) setColumnFolded(dest.id, false);
          moveBatchToColumn(targetIds, dest.id);
        }
        return;
      }
      if (/^[1-9]$/.test(key)) {
        const boardLabels = boardRef.current.labels ?? [];
        const chosen = boardLabels[Number(key) - 1];
        if (chosen && activeCard) {
          e.preventDefault();
          const has = (activeCard.labelIds ?? []).includes(chosen.id);
          mutateCardsBatch(
            targetIds,
            has ? `removed label ${chosen.name}` : `labelled ${chosen.name}`,
            (c) => {
              const cur = c.labelIds ?? [];
              const nextIds = has ? cur.filter((x) => x !== chosen.id) : [...new Set([...cur, chosen.id])];
              return { ...c, labelIds: nextIds };
            },
          );
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    archiveCards,
    duplicateCards,
    isReadOnly,
    modal,
    moveBatchToColumn,
    mutateCardsBatch,
    openCard?.id,
    phone,
    popup,
    selectedIds,
    setColumnFolded,
    toggleFocusOnCard,
    undo,
  ]);

  /* ── Build Floating Menu Entries ── */
  const popupEntries = useMemo<MenuEntry[]>(() => {
    if (!popup) return [];
    const firstCard =
      'ids' in popup ? cards.find((c) => String(c.id) === String(popup.ids[0])) : undefined;

    if (popup.kind === 'card') {
      const { anchor, ids } = popup;
      const single = ids[0];
      return [
        ...(single !== undefined
          ? [
              {
                kind: 'item' as const,
                label: 'Open',
                icon: <Eye size={15} aria-hidden="true" />,
                shortcut: 'Enter',
                onSelect: () => {
                  const c = cards.find((x) => String(x.id) === String(single));
                  if (c) setOpenCard({ id: c.id, column: c.column });
                },
              },
              {
                kind: 'item' as const,
                label:
                  host?.focusCardId && String(host.focusCardId) === String(single)
                    ? 'Stop the timer'
                    : 'Work on this now',
                icon: <Play size={15} aria-hidden="true" />,
                shortcut: 'W',
                onSelect: () => toggleFocusOnCard(single),
              },
              { kind: 'rule' as const },
            ]
          : []),
        {
          kind: 'item',
          label: 'Move to',
          icon: <FolderInput size={15} aria-hidden="true" />,
          shortcut: 'M',
          hasSub: true,
          keepOpen: true,
          onSelect: () => setPopup({ kind: 'moveto', anchor, ids }),
        },
        {
          kind: 'item',
          label: 'Labels',
          icon: <Tag size={15} aria-hidden="true" />,
          shortcut: 'L',
          hasSub: true,
          keepOpen: true,
          onSelect: () => setPopup({ kind: 'labels', anchor, ids }),
        },
        {
          kind: 'item',
          label: 'Due day',
          icon: <Calendar size={15} aria-hidden="true" />,
          shortcut: 'D',
          hasSub: true,
          keepOpen: true,
          onSelect: () => setPopup({ kind: 'due', anchor, ids }),
        },
        {
          kind: 'item',
          label: 'Length',
          icon: <Clock size={15} aria-hidden="true" />,
          shortcut: 'T',
          hasSub: true,
          keepOpen: true,
          onSelect: () => setPopup({ kind: 'length', anchor, ids }),
        },
        {
          kind: 'item',
          label: 'Priority',
          icon: <Flag size={15} aria-hidden="true" />,
          shortcut: 'P',
          hasSub: true,
          keepOpen: true,
          onSelect: () => setPopup({ kind: 'priority', anchor, ids }),
        },
        { kind: 'rule' },
        ...(ids.length === 1 && single !== undefined
          ? [
              {
                kind: 'item' as const,
                label: 'Add a card below',
                icon: <Plus size={15} aria-hidden="true" />,
                shortcut: 'Shift N',
                onSelect: () => latest.current.writeBelow(single),
              },
            ]
          : []),
        ...(single !== undefined
          ? [
              {
                kind: 'item' as const,
                label: selectedIds.has(String(single)) ? 'Unpick card' : 'Pick this card',
                icon: <Check size={15} aria-hidden="true" />,
                shortcut: 'X',
                onSelect: () => {
                  const k = String(single);
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(k)) next.delete(k);
                    else next.add(k);
                    return next;
                  });
                },
              },
            ]
          : []),
        {
          kind: 'item',
          label: 'Copy',
          icon: <Copy size={15} aria-hidden="true" />,
          shortcut: 'Ctrl D',
          onSelect: () => duplicateCards(ids),
        },
        {
          kind: 'item',
          label: 'Archive',
          icon: <Archive size={15} aria-hidden="true" />,
          shortcut: 'C',
          onSelect: () => archiveCards(ids),
        },
      ];
    }

    if (popup.kind === 'place') {
      const { column } = popup;
      return [
        {
          kind: 'item',
          label: 'Add a card',
          icon: <Plus size={15} aria-hidden="true" />,
          shortcut: 'N',
          onSelect: () => startWriting(column),
        },
        {
          kind: 'item',
          label: 'Paste as cards',
          icon: <ClipboardPaste size={15} aria-hidden="true" />,
          shortcut: 'Ctrl V',
          onSelect: () => void pasteCards(column),
        },
      ];
    }

    if (popup.kind === 'moveto') {
      return [
        { kind: 'head', label: 'Move to' },
        ...columns.map((col, idx) => ({
          kind: 'item' as const,
          label: col.label,
          swatch: columnHue(col, idx),
          checked: firstCard?.column === col.id,
          onSelect: () => moveBatchToColumn(popup.ids, col.id),
        })),
      ];
    }

    if (popup.kind === 'labels') {
      return [
        { kind: 'head', label: 'Labels' },
        ...labels.map((lab, idx) => {
          const has = (firstCard?.labelIds ?? []).includes(lab.id);
          return {
            kind: 'item' as const,
            label: lab.name,
            swatch: lab.hue,
            checked: has,
            shortcut: idx < 9 ? String(idx + 1) : undefined,
            keepOpen: true,
            onSelect: () =>
              mutateCardsBatch(
                popup.ids,
                has ? `removed label ${lab.name}` : `labelled ${lab.name}`,
                (c) => {
                  const cur = c.labelIds ?? [];
                  return {
                    ...c,
                    labelIds: has ? cur.filter((x) => x !== lab.id) : [...new Set([...cur, lab.id])],
                  };
                },
              ),
          };
        }),
        ...(labels.length > 0 ? [{ kind: 'rule' as const }] : []),
        {
          kind: 'item',
          label: labels.length > 0 ? 'Edit labels…' : 'Create labels…',
          icon: <Plus size={15} aria-hidden="true" />,
          onSelect: () => setModal('labels'),
        },
      ];
    }

    if (popup.kind === 'due') {
      const now = new Date();
      const offsetIso = (days: number) =>
        toIsoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
      return [
        {
          kind: 'input',
          placeholder: 'Type a day, like friday',
          onSubmit: (typed) => {
            const parsed = parseQuickCard(`x ${typed}`, labels, now);
            if (parsed?.dueDate) {
              const label = formatDue(parsed.dueDate, now)?.label ?? parsed.dueDate;
              mutateCardsBatch(popup.ids, `due ${label}`, (c) => ({
                ...c,
                dueDate: parsed.dueDate,
                deadline: undefined,
                ...(parsed.plannedAt ? { plannedAt: parsed.plannedAt } : {}),
              }));
            }
          },
        },
        ...[
          { days: 0, label: 'Today' },
          { days: 1, label: 'Tomorrow' },
          { days: 3, label: formatDue(offsetIso(3), now)?.label ?? 'In 3 days' },
          { days: 7, label: 'In a week' },
        ].map(({ days, label }) => {
          const iso = offsetIso(days);
          return {
            kind: 'item' as const,
            label,
            icon: <Calendar size={15} aria-hidden="true" />,
            checked: Boolean(firstCard && dueDay(firstCard) === iso),
            onSelect: () =>
              mutateCardsBatch(popup.ids, `due ${label}`, (c) => ({
                ...c,
                dueDate: iso,
                deadline: undefined,
              })),
          };
        }),
        { kind: 'rule' },
        {
          kind: 'item',
          label: 'No date',
          icon: <X size={15} aria-hidden="true" />,
          onSelect: () =>
            mutateCardsBatch(popup.ids, 'cleared due date', (c) => ({
              ...c,
              dueDate: undefined,
              deadline: undefined,
            })),
        },
      ];
    }

    if (popup.kind === 'length') {
      return [
        { kind: 'head', label: 'How long will it take?' },
        ...[15, 30, 45, 60, 90, 120].map((mins) => ({
          kind: 'item' as const,
          label: formatLength(mins),
          icon: <Clock size={15} aria-hidden="true" />,
          checked: firstCard?.minutes === mins,
          onSelect: () =>
            mutateCardsBatch(popup.ids, `set to ${formatLength(mins)}`, (c) => ({
              ...c,
              minutes: mins,
            })),
        })),
        { kind: 'rule' },
        {
          kind: 'item',
          label: 'Clear length',
          icon: <X size={15} aria-hidden="true" />,
          onSelect: () =>
            mutateCardsBatch(popup.ids, 'cleared length', (c) => ({
              ...c,
              minutes: undefined,
            })),
        },
      ];
    }

    if (popup.kind === 'priority') {
      return [
        { kind: 'head', label: 'Priority' },
        ...PRIORITIES.map((p) => ({
          kind: 'item' as const,
          label: p.label,
          icon: <Flag size={15} aria-hidden="true" />,
          checked: (firstCard?.priority ?? DEFAULT_PRIORITY) === p.value,
          onSelect: () =>
            mutateCardsBatch(popup.ids, `priority ${p.label.toLowerCase()}`, (c) => ({
              ...c,
              priority: p.value,
            })),
        })),
      ];
    }

    if (popup.kind === 'filter') {
      return [
        {
          kind: 'input',
          placeholder: 'Find words in cards',
          initialValue: prefs.query,
          onLiveChange: (q) => setPrefs((p) => ({ ...p, query: q })),
        },
        ...(labels.length > 0
          ? [
              { kind: 'head' as const, label: 'Labels' },
              ...labels.map((lab) => {
                const active = prefs.labelFilter.includes(lab.id);
                return {
                  kind: 'item' as const,
                  label: lab.name,
                  swatch: lab.hue,
                  checked: active,
                  keepOpen: true,
                  onSelect: () =>
                    setPrefs((p) => ({
                      ...p,
                      labelFilter: active
                        ? p.labelFilter.filter((x) => x !== lab.id)
                        : [...p.labelFilter, lab.id],
                    })),
                };
              }),
            ]
          : []),
        { kind: 'head', label: 'Due' },
        ...(
          [
            ['late', 'Overdue'],
            ['week', 'Due this week'],
            ['none', 'No date'],
          ] as const
        ).map(([val, label]) => ({
          kind: 'item' as const,
          label,
          icon: <Calendar size={15} aria-hidden="true" />,
          checked: prefs.dueFilter === val,
          keepOpen: true,
          onSelect: () =>
            setPrefs((p) => ({ ...p, dueFilter: p.dueFilter === val ? '' : val })),
        })),
        { kind: 'rule' },
        {
          kind: 'item',
          label: 'Clear filters',
          icon: <X size={15} aria-hidden="true" />,
          onSelect: () => setPrefs((p) => ({ ...p, query: '', dueFilter: '', labelFilter: [] })),
        },
      ];
    }

    if (popup.kind === 'display') {
      const currentBg = boardMeta.background || DEFAULT_BACKGROUND;
      return [
        { kind: 'head', label: 'Rows' },
        ...(
          [
            ['', 'None'],
            ['label', 'By label'],
            ['priority', 'By priority'],
          ] as const
        ).map(([laneVal, label]) => ({
          kind: 'item' as const,
          label,
          icon: <Rows3 size={15} aria-hidden="true" />,
          checked: prefs.lane === laneVal,
          keepOpen: true,
          onSelect: () =>
            setPrefs((p) => ({
              ...p,
              lane: laneVal,
              view: laneVal ? 'board' : p.view,
            })),
        })),
        { kind: 'head', label: 'Show on cards' },
        ...(
          [
            ['labels', 'Labels', <Tag key="t" size={15} aria-hidden="true" />],
            ['due', 'Due day', <Calendar key="c" size={15} aria-hidden="true" />],
            ['length', 'Length', <Clock key="l" size={15} aria-hidden="true" />],
            ['steps', 'Steps', <ListChecks key="s" size={15} aria-hidden="true" />],
          ] as const
        ).map(([field, label, icon]) => ({
          kind: 'item' as const,
          label,
          icon,
          checked: prefs.display[field],
          keepOpen: true,
          onSelect: () =>
            setPrefs((p) => ({
              ...p,
              display: { ...p.display, [field]: !p.display[field] },
            })),
        })),
        { kind: 'head', label: 'Background' },
        ...BACKGROUNDS.map((b) => ({
          kind: 'item' as const,
          label: b.label,
          icon: <ImageIcon size={15} aria-hidden="true" />,
          checked: currentBg === b.value,
          keepOpen: true,
          onSelect: () =>
            commit(
              { kanbanBoard: { ...boardRef.current, background: b.value } },
              `background set to ${b.label.toLowerCase()}`,
            ),
        })),
      ];
    }

    if (popup.kind === 'board') {
      const allFolded = columns.every((c) => c.folded);
      return [
        {
          kind: 'item',
          label: 'Automations',
          icon: <Zap size={15} aria-hidden="true" />,
          onSelect: () => setModal('automations'),
        },
        {
          kind: 'item',
          label: `Labels${labels.length ? ` (${labels.length})` : ''}`,
          icon: <Tag size={15} aria-hidden="true" />,
          onSelect: () => setModal('labels'),
        },
        {
          kind: 'item',
          label: `Custom fields${boardMeta.customFields?.length ? ` (${boardMeta.customFields.length})` : ''}`,
          icon: <ListPlus size={15} aria-hidden="true" />,
          onSelect: () => setModal('customFields'),
        },
        {
          kind: 'item',
          label: `Archive${archivedCount ? ` (${archivedCount})` : ''}`,
          icon: <Archive size={15} aria-hidden="true" />,
          onSelect: () => setModal('archive'),
        },
        { kind: 'rule' },
        {
          kind: 'item',
          label: 'Start from a template',
          icon: <LayoutTemplate size={15} aria-hidden="true" />,
          onSelect: () => setModal('templates'),
        },
        {
          kind: 'item',
          label: 'Bring in from Trello',
          icon: <Upload size={15} aria-hidden="true" />,
          onSelect: () => setModal('trello'),
        },
        {
          kind: 'item',
          label: 'Export',
          icon: <Download size={15} aria-hidden="true" />,
          hasSub: true,
          keepOpen: true,
          onSelect: () => setPopup({ kind: 'export', anchor: popup.anchor }),
        },
        { kind: 'rule' },
        {
          kind: 'item',
          label: allFolded ? 'Unfold all columns' : 'Fold all columns',
          icon: <PanelLeftClose size={15} aria-hidden="true" />,
          onSelect: () =>
            commit(
              {
                kanbanColumns: columnsRef.current.map((c) =>
                  allFolded ? { ...c, folded: undefined } : { ...c, folded: true },
                ),
              },
              allFolded ? 'unfolded all columns' : 'folded all columns',
            ),
        },
        {
          kind: 'item',
          label: 'Keyboard shortcuts',
          icon: <KeyboardIcon size={15} aria-hidden="true" />,
          shortcut: '?',
          onSelect: () => setModal('shortcuts'),
        },
      ];
    }

    if (popup.kind === 'export') {
      const boardName = (note?.title || 'Board').trim() || 'Board';
      const safeBase = boardName.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'Board';
      return [
        { kind: 'head', label: 'Export board as' },
        {
          kind: 'item',
          label: 'Picture (.png)',
          icon: <ImageIcon size={15} aria-hidden="true" />,
          onSelect: () => {
            void exportBoardPicture(
              boardName,
              columnsRef.current,
              cardsRef.current,
              boardRef.current.labels ?? [],
              boardRef.current.background || DEFAULT_BACKGROUND,
            ).then((ext) => setToast({ message: `Saved ${ext.toUpperCase()} picture` }));
          },
        },
        {
          kind: 'item',
          label: 'Table (.csv)',
          icon: <FileSpreadsheet size={15} aria-hidden="true" />,
          onSelect: () => {
            const csv = boardToCsv(
              columnsRef.current,
              cardsRef.current,
              boardRef.current.labels ?? [],
              boardRef.current.customFields ?? [],
            );
            downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${safeBase}.csv`);
            setToast({ message: 'Saved CSV table' });
          },
        },
        {
          kind: 'item',
          label: 'Markdown (.md)',
          icon: <FileText size={15} aria-hidden="true" />,
          onSelect: () => {
            const md = boardToMarkdown(
              boardName,
              columnsRef.current,
              cardsRef.current,
              boardRef.current.labels ?? [],
            );
            downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${safeBase}.md`);
            setToast({ message: 'Saved Markdown file' });
          },
        },
        {
          kind: 'item',
          label: 'Calendar (.ics)',
          icon: <Calendar size={15} aria-hidden="true" />,
          onSelect: () => {
            const datedCount = cardsRef.current.filter(
              (c) => !c.archivedAt && (c.plannedAt || dueDay(c)),
            ).length;
            if (!datedCount) {
              setToast({ message: 'No dated or planned cards to put on a calendar yet' });
              return;
            }
            if (host?.calendarLinks?.exportBoardIcs) {
              host.calendarLinks.exportBoardIcs(cardsRef.current, boardName);
            } else {
              const ics = boardToIcs(boardName, columnsRef.current, cardsRef.current);
              downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), `${safeBase}.ics`);
            }
            setToast({ message: `Saved calendar file (${datedCount} events)` });
          },
        },
      ];
    }

    return [];
  }, [
    archiveCards,
    archivedCount,
    boardMeta.background,
    boardMeta.customFields?.length,
    cards,
    columns,
    commit,
    duplicateCards,
    host?.calendarLinks,
    host?.focusCardId,
    labels,
    moveBatchToColumn,
    mutateCardsBatch,
    note?.title,
    popup,
    prefs.display,
    prefs.dueFilter,
    prefs.labelFilter,
    prefs.lane,
    prefs.query,
    selectedIds,
    toggleFocusOnCard,
  ]);

  /* ── After a render ── */
  useCardMotion(trackRef, landedRef, visibleCards.length);

  useLayoutEffect(() => {
    if (scrollEndRef.current !== null) {
      const list = columnElement(scrollEndRef.current)?.querySelector('[data-list]');
      list?.scrollTo({ top: list.scrollHeight });
      scrollEndRef.current = null;
    }
    if (focusRef.current !== null) {
      const id = String(focusRef.current);
      const card = [...(trackRef.current?.querySelectorAll<HTMLElement>('[data-card]') ?? [])].find(
        (el) => el.dataset.card === id,
      );
      card?.querySelector<HTMLElement>('button')?.focus({
        preventScroll: phone,
        ...(phone && { focusVisible: false }),
      } as FocusOptions);
      focusRef.current = null;
    }
  });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // Slide the open card out from under the side panel.
  useEffect(() => {
    const track = trackRef.current;
    const column = openCard && !phone && columnElement(openCard.column);
    if (!track || !column) return;
    const hidden =
      column.getBoundingClientRect().right - (track.getBoundingClientRect().right - PANEL_SPACE);
    if (hidden > 0)
      track.scrollBy?.({ left: hidden, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [openCard, phone]);

  const dragging = Boolean(drop || columnTarget);
  useEffect(() => {
    if (dragging) return;
    const strip = tabsRef.current;
    const tab = strip?.querySelector<HTMLElement>('[aria-current]');
    if (!strip || !tab) return;
    strip.scrollTo?.({
      left: tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  }, [visible, phone, columns.length, dragging]);

  const activeFocusCard = useMemo(
    () =>
      host?.focusCardId
        ? liveCards.find((c) => String(c.id) === String(host.focusCardId))
        : undefined,
    [host?.focusCardId, liveCards],
  );

  const handlePlanCard = useCallback(
    (cardId: CardId, plannedAt: string | undefined, defaultMinutes?: number) => {
      const target = cardsRef.current.find((c) => String(c.id) === String(cardId));
      if (!target) return;
      const parsed = parsePlannedAt(plannedAt);
      const dayLabel = parsed ? formatDue(parsed.day)?.label ?? parsed.day : '';
      const msg = plannedAt && parsed
        ? `Planned for ${dayLabel}, ${formatHourFloat(parsed.hourFloat)}`
        : 'Removed planned time';
      updateCard(
        target.id,
        {
          plannedAt,
          ...(plannedAt && !target.minutes && defaultMinutes ? { minutes: defaultMinutes } : {}),
        },
        msg,
      );
      setToast({ message: msg, action: 'Undo', run: undo });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [undo],
  );

  const runExport = useCallback(
    (kind: 'png' | 'csv' | 'md' | 'ics') => {
      const boardName = (note?.title || 'Board').trim() || 'Board';
      const safeBase = boardName.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'Board';
      if (kind === 'png') {
        void exportBoardPicture(
          boardName,
          columnsRef.current,
          cardsRef.current,
          boardRef.current.labels ?? [],
          boardRef.current.background || DEFAULT_BACKGROUND,
        ).then((ext) => setToast({ message: `Saved ${ext.toUpperCase()} picture` }));
      } else if (kind === 'csv') {
        const csv = boardToCsv(
          columnsRef.current,
          cardsRef.current,
          boardRef.current.labels ?? [],
          boardRef.current.customFields ?? [],
        );
        downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${safeBase}.csv`);
        setToast({ message: 'Saved CSV table' });
      } else if (kind === 'md') {
        const md = boardToMarkdown(
          boardName,
          columnsRef.current,
          cardsRef.current,
          boardRef.current.labels ?? [],
        );
        downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${safeBase}.md`);
        setToast({ message: 'Saved Markdown file' });
      } else if (kind === 'ics') {
        const datedCount = cardsRef.current.filter(
          (c) => !c.archivedAt && (c.plannedAt || dueDay(c)),
        ).length;
        if (!datedCount) {
          setToast({ message: 'No dated or planned cards to put on a calendar yet' });
          return;
        }
        if (host?.calendarLinks?.exportBoardIcs) {
          host.calendarLinks.exportBoardIcs(cardsRef.current, boardName);
        } else {
          const ics = boardToIcs(boardName, columnsRef.current, cardsRef.current);
          downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), `${safeBase}.ics`);
        }
        setToast({ message: `Saved calendar file (${datedCount} events)` });
      }
    },
    [host?.calendarLinks, note?.title],
  );

  const slot = drop && <li className={styles.slot} data-slot="" style={{ height: drop.height }} />;
  const insertSlot = insertAt && !phone && (
    <li className={styles.insertHere}>
      <AddCardRow
        column={columns.find((c) => c.id === insertAt.column)?.label ?? ''}
        labels={labels}
        forceOpen
        onCloseForce={() => setInsertAt((cur) => (cur === insertAt ? null : cur))}
        onAdd={(raw) => addCardFromRaw(insertAt.column, raw, { before: insertAt.before })}
      />
    </li>
  );
  const sheet = sheetColumn && columns.find(({ id }) => id === sheetColumn.id);
  const bg = boardMeta.background || DEFAULT_BACKGROUND;
  const selectedCardIds = useMemo(
    () => liveCards.filter((c) => selectedIds.has(String(c.id))).map((c) => c.id),
    [liveCards, selectedIds],
  );

  return (
    <div
      ref={rootRef}
      className={styles.board}
      data-notes-canvas="tiles"
      data-board-bg={bg}
      data-dragging={dragging ? '' : undefined}
      data-readonly={isReadOnly || undefined}
      data-panel={!phone && openCard ? '' : undefined}
      style={{ '--bg': bg } as CSSProperties}
      onClick={(event) => {
        if (
          !phone &&
          (openCard || selectedIds.size > 0) &&
          !(event.target as Element).closest(
            'button, dialog, input, textarea, select, [popover], [role="menu"]',
          )
        ) {
          if (selectedIds.size > 0) setSelectedIds(new Set());
          if (openCard) closeCard();
        }
      }}
    >
      {phone ? (
        <PhoneKanban
          noteTitle={note?.title || 'Untitled'}
          columns={columns}
          shown={shown}
          visibleIndex={visible}
          visibleCards={visibleCards}
          liveCards={liveCards}
          archivedCount={archivedCount}
          labels={labels}
          labelsMap={labelsMap}
          boardMeta={boardMeta}
          view={prefs.view}
          display={prefs.display}
          query={prefs.query}
          dueFilter={prefs.dueFilter}
          labelFilter={prefs.labelFilter}
          hasActiveFilter={hasActiveFilter}
          hasFinishingCol={hasFinishingCol}
          canUndo={canUndo}
          isReadOnly={isReadOnly}
          dragging={dragging}
          drop={drop}
          focusCardId={host?.focusCardId}
          focusCountdown={host?.focusCountdown}
          resolveAssetUrl={host?.resolveAssetUrl}
          trackRef={trackRef}
          tabsRef={tabsRef}
          phoneInputRef={phoneInputRef}
          onSetView={(v) => setPrefs((p) => ({ ...p, view: v }))}
          onSetVisibleIndex={setVisible}
          onShowColumn={showColumn}
          onOpenColumnSheet={(colId) => setSheetColumn({ id: colId, isNew: false })}
          onAddColumn={addColumn}
          onAddCard={(raw, day) => {
            const column =
              prefs.view === 'board'
                ? (insertAt?.column ?? shown.id)
                : (columns.find((c) => !isFinishingColumn(c)) ?? columns[0]!).id;
            addCardFromRaw(column, raw, {
              before: prefs.view === 'board' ? insertAt?.before : null,
              day,
              say: prefs.view !== 'board',
            });
          }}
          insertAt={insertAt}
          onEndInsert={() => setInsertAt(null)}
          picked={selectedCardIds}
          onPick={(ids) => setSelectedIds(new Set(ids.map(String)))}
          onMoveMany={moveBatchToColumn}
          onChangeMany={mutateCardsBatch}
          onArchiveMany={archiveCards}
          onCopyMany={duplicateCards}
          onOpenCard={handleCardClick}
          onToggleDone={toggleCardDone}
          onMoveCardTo={(cardId, colId) => place(cardId, colId)}
          onUpdateCard={updateCard}
          onDuplicateCard={(cardId) => duplicateCards([cardId])}
          onArchiveCard={(cardId) => archiveCards([cardId])}
          onToggleFocus={host?.onStartFocus ? toggleFocusOnCard : undefined}
          onStopFocus={host?.onStopFocus}
          onPlanCard={handlePlanCard}
          onSetDayLimit={(mins) => {
            commit(
              { kanbanBoard: { ...boardRef.current, dayLimitMinutes: mins } },
              `daily limit set to ${formatLength(mins)}`,
            );
            setToast({ message: `Daily limit set to ${formatLength(mins)}` });
          }}
          onSetFilter={(next) =>
            setPrefs((p) => ({
              ...p,
              ...(next.query !== undefined ? { query: next.query } : {}),
              ...(next.dueFilter !== undefined ? { dueFilter: next.dueFilter } : {}),
              ...(next.labelFilter !== undefined ? { labelFilter: next.labelFilter } : {}),
            }))
          }
          onSetBackground={(nextBg) =>
            commit({ kanbanBoard: { ...boardRef.current, background: nextBg } }, 'changed background')
          }
          onOpenModal={(m) => setModal(m)}
          onExport={runExport}
          onUndo={undo}
          startDrag={startDrag}
          onCardKeyDown={onCardKeyDown}
        />
      ) : (
        <>
          {!isReadOnly && (
          <header className={styles.topBar}>
            <div className={styles.seg} role="group" aria-label="Board view">
              <button
                type="button"
                aria-pressed={prefs.view === 'board'}
                onClick={() => setPrefs((p) => ({ ...p, view: 'board' }))}
              >
                <Columns3 size={15} aria-hidden="true" />
                <span>Board</span>
              </button>
              <button
                type="button"
                aria-pressed={prefs.view === 'week'}
                onClick={() => setPrefs((p) => ({ ...p, view: 'week' }))}
              >
                <CalendarDays size={15} aria-hidden="true" />
                <span>Week</span>
              </button>
              <button
                type="button"
                aria-pressed={prefs.view === 'table'}
                onClick={() => setPrefs((p) => ({ ...p, view: 'table' }))}
              >
                <Table2 size={15} aria-hidden="true" />
                <span>Table</span>
              </button>
            </div>
            <span className={styles.spacer} />
            {activeFocusCard && (
              <div className={styles.timerPill}>
                <button
                  type="button"
                  className={styles.timerPillMain}
                  onClick={() =>
                    setOpenCard({ id: activeFocusCard.id, column: activeFocusCard.column })
                  }
                >
                  {host?.focusCountdown && <b>{host.focusCountdown}</b>}
                  <span>{(activeFocusCard.label ?? 'Card').slice(0, 24)}</span>
                </button>
                <button
                  type="button"
                  className={styles.timerPillStop}
                  aria-label="Stop card timer"
                  onClick={() => host?.onStopFocus?.()}
                >
                  <Pause size={13} aria-hidden="true" />
                </button>
              </div>
            )}
            <button
              ref={filterBtnRef}
              type="button"
              className={styles.barBtn}
              data-active={hasActiveFilter || undefined}
              title="Filter  F"
              onClick={() => setPopup({ kind: 'filter', anchor: anchorBelow(filterBtnRef.current) })}
            >
              <Filter size={15} aria-hidden="true" />
              <span>Filter</span>
            </button>
            <button
              ref={displayBtnRef}
              type="button"
              className={styles.barBtn}
              data-active={Boolean(prefs.lane) || undefined}
              title="Display  V"
              onClick={() => setPopup({ kind: 'display', anchor: anchorBelow(displayBtnRef.current) })}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>Display</span>
            </button>
            {canUndo && (
              <button
                type="button"
                className={styles.barBtn}
                aria-label="Undo last change"
                title="Undo  Ctrl Z"
                onClick={undo}
              >
                <Undo2 size={16} aria-hidden="true" />
              </button>
            )}
            <button
              ref={boardMenuBtnRef}
              type="button"
              className={styles.barBtn}
              aria-label="Board menu"
              title="Board menu"
              onClick={() => setPopup({ kind: 'board', anchor: anchorBelow(boardMenuBtnRef.current) })}
            >
              <MoreHorizontal size={17} aria-hidden="true" />
            </button>
          </header>
          )}

          {hasActiveFilter && !isReadOnly && (
            <div className={styles.chipsBar} aria-label="Active filters">
              {prefs.labelFilter.map((id) => {
                const lab = labelsMap.get(id);
                if (!lab) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    className={styles.filterChip}
                    onClick={() =>
                      setPrefs((p) => ({
                        ...p,
                        labelFilter: p.labelFilter.filter((x) => x !== id),
                      }))
                    }
                  >
                    <span>{lab.name}</span>
                    <X size={13} aria-hidden="true" />
                  </button>
                );
              })}
              {prefs.dueFilter && (
                <button
                  type="button"
                  className={styles.filterChip}
                  onClick={() => setPrefs((p) => ({ ...p, dueFilter: '' }))}
                >
                  <span>
                    {{ late: 'Overdue', week: 'Due this week', none: 'No date' }[prefs.dueFilter]}
                  </span>
                  <X size={13} aria-hidden="true" />
                </button>
              )}
              {prefs.query.trim() && (
                <button
                  type="button"
                  className={styles.filterChip}
                  onClick={() => setPrefs((p) => ({ ...p, query: '' }))}
                >
                  <span>“{prefs.query.trim()}”</span>
                  <X size={13} aria-hidden="true" />
                </button>
              )}
              <span className={styles.filterCount} role="note">
                {visibleCards.length} of {liveCards.length} cards
              </span>
              <button type="button" className={styles.textLink} onClick={showAllCards}>
                Clear all
              </button>
            </div>
          )}

      {prefs.view === 'week' ? (
        <WeekView
          cards={visibleCards}
          columns={columns}
          labelsMap={labelsMap}
          dayLimitMinutes={boardMeta.dayLimitMinutes}
          phone={phone}
          isReadOnly={isReadOnly}
          onPlanCard={handlePlanCard}
          onSetDayLimit={(mins) => {
            commit(
              { kanbanBoard: { ...boardRef.current, dayLimitMinutes: mins } },
              `daily limit set to ${formatLength(mins)}`,
            );
            setToast({ message: `Daily limit set to ${formatLength(mins)}` });
          }}
          onOpenCard={handleCardClick}
          onCardMenu={isReadOnly ? undefined : handleCardMenu}
        />
      ) : prefs.view === 'table' ? (
        <TableView
          cards={visibleCards}
          columns={columns}
          labelsMap={labelsMap}
          customFields={boardMeta.customFields}
          selectedIds={selectedIds}
          hasFinishingCol={hasFinishingCol}
          phone={phone}
          isReadOnly={isReadOnly}
          onOpenCard={handleCardClick}
          onToggleDone={isReadOnly ? undefined : toggleCardDone}
          onCardMenu={isReadOnly ? undefined : handleCardMenu}
        />
      ) : !phone && prefs.lane ? (
        <div ref={trackRef} className={styles.lanesTrack}>
          <div className={styles.lanesStickyHeads}>
            {columns
              .filter((c) => !isFolded(c))
              .map((column, index) => {
                const hue = columnHue(column, index);
                const count = visibleCards.filter((c) => c.column === column.id).length;
                return (
                  <div
                    key={column.id}
                    className={styles.column}
                    style={hueStyle(hue) as CSSProperties}
                  >
                    <header className={styles.columnHeader}>
                      <i className={styles.hueDot} aria-hidden="true" />
                      <h3>
                        <span>{column.label}</span>
                        {count > 0 && <span className={styles.colCount}>{count}</span>}
                      </h3>
                    </header>
                  </div>
                );
              })}
          </div>
          {(prefs.lane === 'priority'
            ? [
                { key: 'urgent', title: 'Urgent', test: (c: Card) => c.priority === 'urgent' },
                { key: 'high', title: 'High', test: (c: Card) => c.priority === 'high' },
                {
                  key: 'medium',
                  title: 'Everything else',
                  test: (c: Card) => c.priority !== 'urgent' && c.priority !== 'high',
                },
              ]
            : [
                ...labels.map((l) => ({
                  key: l.id,
                  title: l.name,
                  test: (c: Card) => c.labelIds?.find((id) => labelsMap.has(id)) === l.id,
                })),
                {
                  key: '',
                  title: 'No label',
                  test: (c: Card) => !c.labelIds?.some((id) => labelsMap.has(id)),
                },
              ]
          )
            .filter((lane) => visibleCards.some(lane.test))
            .map((lane) => {
              const laneCards = visibleCards.filter(lane.test);
              return (
                <section key={lane.key || '__none'} className={styles.laneSection} aria-label={lane.title}>
                  <h3 className={styles.laneTitle}>
                    <span>{lane.title}</span>
                    <span className={styles.colCount}>{laneCards.length}</span>
                  </h3>
                  <div className={styles.laneCellsRow}>
                    {columns
                      .filter((c) => !isFolded(c))
                      .map((column, colIdx) => {
                        const hue = columnHue(column, colIdx);
                        const finished = isFinishingColumn(column);
                        const cellCards = laneCards.filter((c) => c.column === column.id);
                        const isTarget =
                          drop?.column === column.id && drop?.lane === lane.key;
                        return (
                          <ul
                            key={column.id}
                            className={styles.laneCell}
                            style={hueStyle(hue) as CSSProperties}
                            data-column={column.id}
                            data-lane={lane.key}
                            data-list=""
                            data-target={isTarget || undefined}
                          >
                            {cellCards.map((card, cardIdx) => (
                              <Fragment key={card.id}>
                                {isTarget && drop?.before === String(card.id) && slot}
                                <KanbanCard
                                  card={card}
                                  index={cardIdx}
                                  open={openCard?.id === card.id}
                                  selected={selectedIds.has(String(card.id))}
                                  lifted={Boolean(drop?.ids.includes(String(card.id)))}
                                  finished={finished}
                                  focusActive={Boolean(
                                    host?.focusCardId && String(host.focusCardId) === String(card.id),
                                  )}
                                  canTick={!isReadOnly && hasFinishingCol}
                                  labelsMap={labelsMap}
                                  customFields={boardMeta.customFields}
                                  display={prefs.display}
                                  resolveCoverUrl={host?.resolveAssetUrl}
                                  onOpen={handleCardClick}
                                  onToggleDone={isReadOnly ? undefined : toggleCardDone}
                                  onMenu={isReadOnly ? undefined : handleCardMenu}
                                  onHover={isReadOnly ? undefined : handleCardHover}
                                  onPointerDown={isReadOnly ? undefined : startDrag}
                                  onKeyDown={isReadOnly ? undefined : onCardKeyDown}
                                />
                              </Fragment>
                            ))}
                            {isTarget && drop?.before === null && slot}
                          </ul>
                        );
                      })}
                  </div>
                </section>
              );
            })}
        </div>
      ) : (
      <div
        ref={trackRef}
        className={styles.track}
        onDoubleClick={isReadOnly ? undefined : onEmptyDoubleClick}
        onContextMenu={isReadOnly ? undefined : onEmptyMenu}
        onScroll={(event) => {
          const { scrollLeft, clientWidth } = event.currentTarget;
          if (phone && clientWidth)
            setVisible(
              Math.max(0, Math.min(columns.length - 1, Math.round(scrollLeft / clientWidth))),
            );
        }}
      >
        {columns.map((column, index) => {
          const hue = columnHue(column, index);
          const colVars = hueStyle(hue) as CSSProperties;
          const finished = isFinishingColumn(column);
          const allInCol = liveCards.filter((card) => card.column === column.id);
          const list = visibleCards.filter((card) => card.column === column.id);
          const overLimit = Boolean(column.limit && allInCol.length > column.limit);
          const minsLeft = !finished
            ? list.reduce((sum, c) => sum + Math.max(0, (c.minutes ?? 0) - (c.spentMinutes ?? 0)), 0)
            : 0;

          if (!phone && isFolded(column)) {
            return (
              <section
                key={column.id}
                className={styles.collapsed}
                style={colVars}
                data-column={column.id}
                data-target={drop?.column === column.id || undefined}
                data-col-over={
                  (columnTarget && columnTarget.overId === column.id && columnTarget.id !== column.id) ||
                  undefined
                }
              >
                <button
                  type="button"
                  aria-label={`Expand ${column.label}`}
                  onClick={() => setColumnFolded(column.id, false)}
                >
                  <small>{allInCol.length}</small>
                  <span>{column.label}</span>
                </button>
              </section>
            );
          }

          return (
            <section
              key={column.id}
              className={styles.column}
              style={colVars}
              data-column={column.id}
              data-target={(drop?.column === column.id && !list.length) || undefined}
              data-col-dragging={columnTarget?.id === column.id || undefined}
              data-col-over={
                (columnTarget && columnTarget.overId === column.id && columnTarget.id !== column.id) ||
                undefined
              }
              aria-label={column.label}
            >
              {!phone && (
                <header
                  className={styles.columnHeader}
                  onPointerDown={isReadOnly ? undefined : startColumnDrag}
                >
                  <i className={styles.hueDot} aria-hidden="true" />
                  {renaming === column.id ? (
                    <ColumnName
                      column={column}
                      className={styles.columnNameField}
                      onRename={actions.rename}
                      onDone={() => setRenaming(null)}
                    />
                  ) : (
                    <h3 onDoubleClick={isReadOnly ? undefined : () => setRenaming(column.id)}>
                      <span>{column.label}</span>
                      {(allInCol.length > 0 || Boolean(column.limit)) && (
                        <span
                          className={styles.colCount}
                          data-over={overLimit || undefined}
                          title={overLimit ? 'More cards than the limit you set' : undefined}
                        >
                          {column.limit ? `${allInCol.length} of ${column.limit}` : allInCol.length}
                        </span>
                      )}
                      {minsLeft > 0 && (
                        <span className={styles.colTime} title="Time left in this column">
                          {formatLength(minsLeft)}
                        </span>
                      )}
                    </h3>
                  )}
                  {!isReadOnly && (
                    <>
                      <button
                        type="button"
                        className={styles.icon}
                        aria-label={`Fold ${column.label}`}
                        title="Fold"
                        onClick={() => setColumnFolded(column.id, true)}
                      >
                        <PanelLeftClose size={16} aria-hidden="true" />
                      </button>
                      <ColumnMenu
                        column={column}
                        columns={columns}
                        index={index}
                        count={columns.length}
                        cardCount={allInCol.length}
                        actions={actions}
                        onRename={() => setRenaming(column.id)}
                        onCollapse={() => setColumnFolded(column.id, true)}
                      />
                    </>
                  )}
                </header>
              )}
              <ul className={styles.list} data-list="">
                <CardGroups
                  cards={list}
                  drop={
                    drop
                      ? drop.column === column.id
                        ? drop
                        : null
                      : insertAt?.column === column.id
                        ? { before: insertAt.before === null ? null : String(insertAt.before) }
                        : null
                  }
                  slot={drop ? slot : insertSlot}
                  mark={(card) => {
                    const id = String(card.id);
                    return `${drop?.ids.includes(id) ? 'h' : ''}${selectedIds.has(id) ? 'p' : ''}${openCard?.id === card.id ? 'o' : ''}${String(host?.focusCardId) === id ? 't' : ''}`;
                  }}
                  look={[finished, hasFinishingCol, isReadOnly, labelsMap, boardMeta.customFields, prefs.display, host?.resolveAssetUrl, handleCardClick, handleCardMenu]}
                  render={(card, cardIdx) => (
                    <KanbanCard
                      card={card}
                      index={cardIdx}
                      open={!phone && openCard?.id === card.id}
                      selected={selectedIds.has(String(card.id))}
                      lifted={Boolean(drop?.ids.includes(String(card.id)))}
                      finished={finished}
                      focusActive={Boolean(host?.focusCardId && String(host.focusCardId) === String(card.id))}
                      canTick={!isReadOnly && hasFinishingCol}
                      labelsMap={labelsMap}
                      customFields={boardMeta.customFields}
                      display={prefs.display}
                      resolveCoverUrl={host?.resolveAssetUrl}
                      onOpen={handleCardClick}
                      onToggleDone={isReadOnly ? undefined : toggleCardDone}
                      onMenu={isReadOnly ? undefined : handleCardMenu}
                      onHover={isReadOnly ? undefined : handleCardHover}
                      onPointerDown={isReadOnly ? undefined : startDrag}
                      onKeyDown={isReadOnly ? undefined : onCardKeyDown}
                    />
                  )}
                />
                {hasActiveFilter && !list.length && !drop && (
                  <li className={styles.empty}>No cards match</li>
                )}
              </ul>
              {!phone && !isReadOnly && (
                <AddCardRow
                  column={column.label}
                  labels={labels}
                  forceOpen={addingColumnId === column.id}
                  onCloseForce={() =>
                    setAddingColumnId((cur) => (cur === column.id ? null : cur))
                  }
                  onAdd={(raw) => addCardFromRaw(column.id, raw)}
                />
              )}
            </section>
          );
        })}
        {!phone && !isReadOnly && (
          <button type="button" className={styles.addColumn} onClick={addColumn}>
            <Plus size={16} aria-hidden="true" />
            Add a column
          </button>
        )}
      </div>
      )}
        </>
      )}

      {!phone && !isReadOnly && selectedCardIds.length > 0 && (
        <div className={styles.bulkBar} role="toolbar" aria-label="Selected cards actions">
          <span className={styles.bulkCount}>{selectedCardIds.length} picked</span>
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setPopup({ kind: 'moveto', anchor: { x: r.left, y: r.top - 220 }, ids: selectedCardIds });
            }}
          >
            <FolderInput size={15} aria-hidden="true" /> Move
          </button>
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setPopup({ kind: 'labels', anchor: { x: r.left, y: r.top - 240 }, ids: selectedCardIds });
            }}
          >
            <Tag size={15} aria-hidden="true" /> Label
          </button>
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setPopup({ kind: 'due', anchor: { x: r.left, y: r.top - 250 }, ids: selectedCardIds });
            }}
          >
            <Calendar size={15} aria-hidden="true" /> Due
          </button>
          <button type="button" onClick={() => archiveCards(selectedCardIds)}>
            <Archive size={15} aria-hidden="true" /> Archive
          </button>
          <button
            type="button"
            aria-label="Clear selection"
            onClick={() => setSelectedIds(new Set())}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      <p className={styles.announcer} aria-live="polite">
        {announcement}
      </p>
      {toast && (
        <div className={styles.toast} role="status">
          <span>{toast.message}</span>
          {toast.action && toast.run && (
            <button
              type="button"
              onClick={() => {
                toast.run?.();
                setToast(null);
              }}
            >
              {toast.action}
            </button>
          )}
        </div>
      )}

      {popup && (
        <FloatingMenu
          anchor={popup.anchor}
          label={`${popup.kind} menu`}
          entries={popupEntries}
          onClose={() => setPopup(null)}
        />
      )}

      {modal === 'labels' && (
        <LabelsModal
          labels={labels}
          onChange={(nextLabels) =>
            commit({ kanbanBoard: { ...boardRef.current, labels: nextLabels } }, 'updated labels', 'labels')
          }
          onDeleteLabel={(labelId) => {
            const removed = labels.find((l) => l.id === labelId);
            commit(
              {
                kanbanBoard: {
                  ...boardRef.current,
                  labels: labels.filter((l) => l.id !== labelId),
                },
                kanbanCards: cardsRef.current.map((c) =>
                  c.labelIds?.includes(labelId)
                    ? { ...c, labelIds: c.labelIds.filter((id) => id !== labelId) }
                    : c,
                ),
              },
              `deleted label ${removed?.name ?? ''}`.trim(),
            );
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'archive' && (
        <ArchiveModal
          cards={cards}
          columns={columns}
          onRestore={(cardId) => {
            const now = new Date().toISOString();
            const targetColIds = new Set(columnsRef.current.map((c) => c.id));
            const fallbackCol = columnsRef.current[0]?.id ?? 'todo';
            commit(
              {
                kanbanCards: cardsRef.current.map((c) =>
                  c.id === cardId
                    ? {
                        ...c,
                        column: targetColIds.has(c.column) ? c.column : fallbackCol,
                        archivedAt: undefined,
                        updatedAt: now,
                        history: appendHistory(c, 'Brought back from archive', now),
                      }
                    : c,
                ),
              },
              'restored card from archive',
            );
            setToast({ message: 'Card brought back' });
          }}
          onDeleteForever={(cardId) => {
            commit(
              { kanbanCards: cardsRef.current.filter((c) => c.id !== cardId) },
              'permanently deleted archived card',
            );
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'shortcuts' && <ShortcutsModal onClose={() => setModal(null)} />}

      {modal === 'trello' && (
        <TrelloImportModal
          hasExistingCards={liveCards.length > 0}
          onImport={(preview, mode) => {
            if (mode === 'replace') {
              commit(
                {
                  kanbanColumns: preview.columns,
                  kanbanCards: preview.cards,
                  kanbanBoard: {
                    ...boardRef.current,
                    labels: preview.labels,
                    ...(preview.customFields.length ? { customFields: preview.customFields } : {}),
                  },
                },
                `imported Trello board “${preview.boardName}”`,
              );
            } else {
              const curCols = [...columnsRef.current];
              const colIdRemap = new Map<string, string>();
              for (const tc of preview.columns) {
                const match = curCols.find(
                  (c) => c.label.toLowerCase() === tc.label.toLowerCase(),
                );
                if (match) {
                  colIdRemap.set(tc.id, match.id);
                } else {
                  const freshId = curCols.some((c) => c.id === tc.id) ? newId('col') : tc.id;
                  colIdRemap.set(tc.id, freshId);
                  curCols.push({ ...tc, id: freshId });
                }
              }
              const remappedCards = preview.cards.map((c) => ({
                ...c,
                id: cardsRef.current.some((ex) => String(ex.id) === String(c.id))
                  ? newId('card')
                  : c.id,
                column: colIdRemap.get(c.column) ?? curCols[0]!.id,
              }));
              const mergedLabels = [...(boardRef.current.labels ?? [])];
              for (const l of preview.labels) {
                if (!mergedLabels.some((ex) => ex.id === l.id)) mergedLabels.push(l);
              }
              const mergedCfs = [...(boardRef.current.customFields ?? [])];
              for (const cf of preview.customFields) {
                if (!mergedCfs.some((ex) => ex.id === cf.id)) mergedCfs.push(cf);
              }
              commit(
                {
                  kanbanColumns: curCols,
                  kanbanCards: [...cardsRef.current, ...remappedCards],
                  kanbanBoard: {
                    ...boardRef.current,
                    labels: mergedLabels,
                    ...(mergedCfs.length ? { customFields: mergedCfs } : {}),
                  },
                },
                `merged ${preview.cards.length} cards from Trello`,
              );
            }
            setToast({
              message: `Brought in ${preview.cards.length} cards from “${preview.boardName}”`,
              action: 'Undo',
              run: undo,
            });
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'customFields' && (
        <CustomFieldsModal
          fields={boardMeta.customFields ?? []}
          onChange={(nextFields) =>
            commit(
              { kanbanBoard: { ...boardRef.current, customFields: nextFields } },
              'updated custom fields',
              'fields',
            )
          }
          onDeleteField={(fieldId) => {
            const removed = (boardMeta.customFields ?? []).find((f) => f.id === fieldId);
            const nextFields = (boardMeta.customFields ?? []).filter((f) => f.id !== fieldId);
            commit(
              {
                kanbanBoard: {
                  ...boardRef.current,
                  customFields: nextFields.length ? nextFields : undefined,
                },
                kanbanCards: cardsRef.current.map((c) => {
                  if (!c.fields || !(fieldId in c.fields)) return c;
                  const copy = { ...c.fields };
                  delete copy[fieldId];
                  return { ...c, fields: Object.keys(copy).length ? copy : undefined };
                }),
              },
              `deleted custom field ${removed?.name ?? ''}`.trim(),
            );
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'automations' && (
        <AutomationsModal
          automations={boardMeta.automations ?? {}}
          columns={columns}
          onChange={(nextAutos) => {
            commit(
              { kanbanBoard: { ...boardRef.current, automations: nextAutos } },
              'updated automations',
            );
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'templates' && (
        <TemplatesModal
          hasExistingCards={liveCards.length > 0}
          onApply={(tpl, includeSamples) => {
            const applied = applyBoardTemplate(
              tpl,
              cardsRef.current,
              boardRef.current.labels ?? [],
              includeSamples,
            );
            commit(
              {
                kanbanColumns: applied.columns,
                kanbanCards: applied.cards,
                kanbanBoard: {
                  ...boardRef.current,
                  labels: applied.labels,
                  ...(applied.automations
                    ? { automations: { ...boardRef.current.automations, ...applied.automations } }
                    : {}),
                },
              },
              `applied ${tpl.name} template`,
            );
            setToast({
              message: `Applied “${tpl.name}”`,
              action: 'Undo',
              run: undo,
            });
          }}
          onClose={() => setModal(null)}
        />
      )}

      {openCard && editing && isReadOnly && (
        <CardView
          key={openCard.id}
          card={editing}
          labels={labels}
          customFields={boardMeta.customFields}
          resolveCoverUrl={host?.resolveAssetUrl}
          phone={phone}
          onClose={closeCard}
        />
      )}
      {openCard && editing && !isReadOnly && (
        <CardEditor
          key={openCard.id}
          card={editing}
          columns={columns}
          labels={labels}
          customFields={boardMeta.customFields}
          otherNotes={otherNotes}
          phone={phone}
          focusActive={Boolean(host?.focusCardId && String(host.focusCardId) === String(editing.id))}
          focusCountdown={host?.focusCountdown}
          resolveAssetUrl={host?.resolveAssetUrl}
          calendarLinks={host?.calendarLinks}
          onChange={(changes, logMsg) => updateCard(editing.id, changes, logMsg)}
          onMove={(column) => place(editing.id, column)}
          onCopy={() => duplicateCards([editing.id])}
          onArchive={() => archiveCards([editing.id])}
          onDelete={() => deleteCard(editing.id)}
          onToggleFocus={host?.onStartFocus ? () => toggleFocusOnCard(editing.id) : undefined}
          onManageLabels={() => setModal('labels')}
          onOpenNote={host?.onOpenNote}
          onClose={closeCard}
        />
      )}
      {phone && sheetColumn && sheet && (
        <ColumnSheet
          key={sheet.id}
          column={sheet}
          columns={columns}
          index={columns.indexOf(sheet)}
          count={columns.length}
          cardCount={liveCards.filter((c) => c.column === sheet.id).length}
          actions={actions}
          isNew={sheetColumn.isNew}
          onClose={() => setSheetColumn(null)}
        />
      )}
    </div>
  );
}
