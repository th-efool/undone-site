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
} from 'react';
import { ChevronDown, PanelLeftClose, Plus, Undo2 } from 'lucide-react';
import { AddCardRow, Composer } from './AddCard';
import { CardEditor } from './CardEditor';
import { CardView } from './CardView';
import { ColumnMenu, ColumnName, ColumnSheet, type ColumnActions } from './ColumnControls';
import { KanbanCard } from './KanbanCard';
import {
  DEFAULT_BACKGROUND,
  DEFAULT_COLUMNS,
  DEFAULT_PRIORITY,
  DEFAULT_TYPE,
  HUES,
  appendHistory,
  columnHue,
  formatLength,
  hueStyle,
  isFinishingColumn,
  moveCard,
  moveCards,
  moveColumnTo,
  newId,
  restore,
  sortCardsInColumn,
  type BoardLabel,
  type BoardMeta,
  type Card,
  type CardId,
  type Column,
} from './board';
import { reducedMotion, useCardMotion, usePhone } from './motion';
import { useCardDrag } from './useCardDrag';
import styles from './NotesKanban.module.css';

export type { Column, Card, BoardMeta } from './board';

const TOAST_MS = 6500;
const PANEL_SPACE = 432;
const MAX_UNDO = 40;

interface Snapshot {
  columns: Column[];
  cards: Card[];
  board: BoardMeta;
  label: string;
}

interface Toast {
  message: string;
  action?: string;
  run?: () => void;
}

/** `isReadOnly`: the board and its cards can be opened and scrolled, nothing else. */
export function NotesKanban({
  noteId,
  notes,
  isReadOnly = false,
}: {
  noteId: string;
  notes: any;
  isReadOnly?: boolean;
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

  const undoStackRef = useRef<Snapshot[]>([]);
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
    ) => {
      if (undoLabel) {
        undoStackRef.current = [
          ...undoStackRef.current.slice(-(MAX_UNDO - 1)),
          {
            columns: structuredClone(columnsRef.current),
            cards: structuredClone(cardsRef.current),
            board: structuredClone(boardRef.current),
            label: undoLabel,
          },
        ];
        setCanUndo(true);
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
  const landedRef = useRef<string | null>(null);
  const focusRef = useRef<CardId | null>(null);
  const scrollEndRef = useRef<string | null>(null);

  const [visible, setVisible] = useState(0);
  const [openCard, setOpenCard] = useState<{ id: CardId; column: string } | null>(null);
  const [sheetColumn, setSheetColumn] = useState<{ id: string; isNew: boolean } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  // Read-only visitors can fold/unfold locally without mutating the note.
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

  const liveCards = useMemo(() => cards.filter((c) => !c.archivedAt), [cards]);
  const labelsMap = useMemo(() => {
    const map = new Map<string, BoardLabel>();
    for (const lab of boardMeta.labels ?? []) map.set(lab.id, lab);
    return map;
  }, [boardMeta.labels]);
  const hasFinishingCol = useMemo(() => columns.some((c) => isFinishingColumn(c)), [columns]);

  const undo = useCallback(() => {
    const snap = undoStackRef.current.pop();
    setCanUndo(undoStackRef.current.length > 0);
    if (!snap) {
      setToast({ message: 'Nothing to undo' });
      return;
    }
    commit({
      kanbanColumns: snap.columns,
      kanbanCards: snap.cards,
      ...(Object.keys(snap.board).length > 0 || Object.keys(boardRef.current).length > 0
        ? { kanbanBoard: snap.board }
        : {}),
    });
    if (openCard && !snap.cards.some((c) => c.id === openCard.id && !c.archivedAt)) {
      setOpenCard(null);
    }
    setToast({ message: `Undone: ${snap.label}` });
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

  /* ── Cards ── */
  const addCard = (column: string, label: string) => {
    const now = new Date().toISOString();
    const targetCol = columnsRef.current.find((c) => c.id === column);
    const card: Card = {
      id: newId('card'),
      column,
      label,
      description: '',
      type: DEFAULT_TYPE,
      priority: DEFAULT_PRIORITY,
      createdAt: now,
      updatedAt: now,
      ...(isFinishingColumn(targetCol) ? { doneAt: now } : {}),
      history: [{ text: 'Made this card', at: now }],
    };
    scrollEndRef.current = column;
    commit({ kanbanCards: [...cardsRef.current, card] }, `added “${label.slice(0, 28)}”`);
  };

  const updateCard = (id: CardId, changes: Partial<Card>) =>
    commit({
      kanbanCards: cardsRef.current.map((card) =>
        card.id === id ? { ...card, ...changes, updatedAt: new Date().toISOString() } : card,
      ),
    });

  const place = (id: CardId, column: string, before: CardId | null = null) => {
    const prevCard = cardsRef.current.find((c) => c.id === id);
    const next = moveCard(cardsRef.current, id, column, before);
    if (next === cardsRef.current) return;
    const destCol = columnsRef.current.find((item) => item.id === column);
    const finished = isFinishingColumn(destCol);
    const now = new Date().toISOString();
    const withMeta =
      prevCard && prevCard.column !== column
        ? next.map((c) =>
            c.id === id
              ? {
                  ...c,
                  doneAt: finished ? c.doneAt ?? now : undefined,
                  history: appendHistory(c, `Moved to ${destCol?.label ?? column}`, now),
                }
              : c,
          )
        : next;
    commit(
      { kanbanCards: withMeta },
      prevCard && prevCard.column !== column ? `moved to ${destCol?.label ?? column}` : 'moved card',
    );
    const list = withMeta.filter((card) => card.column === column && !card.archivedAt);
    setAnnouncement(
      `${destCol?.label}, position ${list.findIndex((card) => card.id === id) + 1} of ${list.length}`,
    );
  };

  const toggleCardDone = useCallback(
    (card: Card) => {
      const currentCol = columnsRef.current.find((c) => c.id === card.column);
      const finishCol = columnsRef.current.find((c) => isFinishingColumn(c));
      const firstOpenCol = columnsRef.current.find((c) => !isFinishingColumn(c));
      const targetCol = isFinishingColumn(currentCol) ? firstOpenCol : finishCol;
      if (!targetCol || targetCol.id === card.column) return;
      place(card.id, targetCol.id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const deleteCard = (id: CardId) => {
    const index = cardsRef.current.findIndex((card) => card.id === id);
    const item = cardsRef.current[index];
    if (!item) return;
    setOpenCard(null);
    commit(
      { kanbanCards: cardsRef.current.filter((card) => card.id !== id) },
      `deleted “${(item.label ?? 'card').slice(0, 24)}”`,
    );
    setToast({
      message: 'Card deleted',
      action: 'Undo',
      run: () => commit({ kanbanCards: restore(cardsRef.current, [{ item, index }]) }),
    });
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

  const open = useCallback((card: Card) => setOpenCard({ id: card.id, column: card.column }), []);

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
    showColumn,
    onDrop: ({ id, ids, column, before }) => {
      const real = (text: string | null) =>
        cardsRef.current.find((card) => String(card.id) === text)?.id ?? null;
      landedRef.current = id;
      if (ids.length > 1) {
        const realIds = ids.map((item) => real(item)).filter((v): v is CardId => v !== null);
        const next = moveCards(cardsRef.current, realIds, column, real(before));
        if (next !== cardsRef.current) {
          const colLabel = columnsRef.current.find((c) => c.id === column)?.label ?? column;
          commit({ kanbanCards: next }, `moved ${realIds.length} cards to ${colLabel}`);
        }
        return;
      }
      const primaryId = real(id);
      if (primaryId !== null) place(primaryId, column, real(before));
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
      }),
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
      const next = moveCards(cardsRef.current, movingIds, toId, null);
      commit({ kanbanCards: next }, `moved ${movingIds.length} cards to ${toCol.label}`);
      setToast({
        message: `${movingIds.length} card${movingIds.length > 1 ? 's' : ''} moved to ${toCol.label}`,
        action: 'Undo',
        run: undo,
      });
    },
    archiveAllCards: (id) => {
      const col = columnsRef.current.find((c) => c.id === id);
      const now = new Date().toISOString();
      let count = 0;
      const next = cardsRef.current.map((c) => {
        if (c.column === id && !c.archivedAt) {
          count += 1;
          return { ...c, archivedAt: now, updatedAt: now };
        }
        return c;
      });
      if (!count) return;
      if (openCard && openCard.column === id) setOpenCard(null);
      commit({ kanbanCards: next }, `archived ${count} cards from ${col?.label ?? 'column'}`);
      setToast({
        message: `Archived ${count} card${count > 1 ? 's' : ''}`,
        action: 'Undo',
        run: undo,
      });
    },
    fold: (id, folded) => setColumnFolded(id, folded),
    remove: (id) => {
      const index = columnsRef.current.findIndex((column) => column.id === id);
      const column = columnsRef.current[index];
      if (!column) return;
      const lost = cardsRef.current.flatMap((item, at) =>
        item.column === id ? [{ item, index: at }] : [],
      );
      setOpenCard(null);
      commit(
        {
          kanbanColumns: columnsRef.current.filter((item) => item.id !== id),
          kanbanCards: cardsRef.current.filter((card) => card.column !== id),
        },
        `deleted ${column.label}`,
      );
      const liveLost = lost.filter((l) => !l.item.archivedAt).length;
      const and = liveLost ? ` and ${liveLost} card${liveLost > 1 ? 's' : ''}` : '';
      setToast({
        message: `Deleted ${column.label}${and}`,
        action: 'Undo',
        run: () =>
          commit({
            kanbanColumns: restore(columnsRef.current, [{ item: column, index }]),
            kanbanCards: restore(cardsRef.current, lost),
          }),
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

  /* ── Ctrl+Z keyboard shortcut ── */
  useEffect(() => {
    if (isReadOnly) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isReadOnly, undo]);

  /* ── After a render ── */
  useCardMotion(trackRef, landedRef, liveCards.length);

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

  const slot = drop && <li className={styles.slot} data-slot="" style={{ height: drop.height }} />;
  const sheet = sheetColumn && columns.find(({ id }) => id === sheetColumn.id);
  const bg = boardMeta.background || DEFAULT_BACKGROUND;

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
          openCard &&
          !(event.target as Element).closest('button, dialog, input, textarea, [popover]')
        )
          closeCard();
      }}
    >
      {phone ? (
        <nav ref={tabsRef} className={styles.tabs} aria-label="Columns">
          {columns.map((column, index) => {
            const current = column.id === shown.id;
            const hue = columnHue(column, index);
            const count = liveCards.filter((card) => card.column === column.id).length;
            return (
              <button
                key={column.id}
                type="button"
                data-tab={column.id}
                data-target={drop?.column === column.id || undefined}
                aria-current={current || undefined}
                aria-haspopup={current && !isReadOnly ? 'dialog' : undefined}
                onClick={() =>
                  current && !isReadOnly
                    ? setSheetColumn({ id: column.id, isNew: false })
                    : showColumn(index - visible)
                }
              >
                <span className={styles.hueDot} style={{ background: HUES[hue].dot }} />
                <span>{column.label}</span>
                <small>{count || ''}</small>
                {current && !isReadOnly && <ChevronDown size={15} aria-label="Column options" />}
              </button>
            );
          })}
          {!isReadOnly && (
            <button type="button" aria-label="Add column" onClick={addColumn}>
              <Plus size={19} aria-hidden="true" />
            </button>
          )}
        </nav>
      ) : isReadOnly ? null : (
        <header className={styles.topBar}>
          <h2 className={styles.boardTitle}>{note?.title || 'Untitled'}</h2>
          <span className={styles.spacer} />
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
        </header>
      )}

      <div
        ref={trackRef}
        className={styles.track}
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
          const list = liveCards.filter((card) => card.column === column.id);
          const overLimit = Boolean(column.limit && list.length > column.limit);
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
                  <small>{list.length}</small>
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
                      {(list.length > 0 || Boolean(column.limit)) && (
                        <span
                          className={styles.colCount}
                          data-over={overLimit || undefined}
                          title={overLimit ? 'More cards than the limit you set' : undefined}
                        >
                          {column.limit ? `${list.length} of ${column.limit}` : list.length}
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
                        cardCount={list.length}
                        actions={actions}
                        onRename={() => setRenaming(column.id)}
                        onCollapse={() => setColumnFolded(column.id, true)}
                      />
                    </>
                  )}
                </header>
              )}
              <ul className={styles.list} data-list="">
                {list.map((card, cardIdx) => (
                  <Fragment key={card.id}>
                    {drop?.column === column.id && drop.before === String(card.id) && slot}
                    <KanbanCard
                      card={card}
                      index={cardIdx}
                      open={!phone && openCard?.id === card.id}
                      lifted={Boolean(drop?.ids.includes(String(card.id)))}
                      finished={finished}
                      canTick={!isReadOnly && hasFinishingCol}
                      labelsMap={labelsMap}
                      customFields={boardMeta.customFields}
                      onOpen={open}
                      onToggleDone={isReadOnly ? undefined : toggleCardDone}
                      onPointerDown={isReadOnly ? undefined : startDrag}
                      onKeyDown={isReadOnly ? undefined : onCardKeyDown}
                    />
                  </Fragment>
                ))}
                {drop?.column === column.id && drop.before === null && slot}
                {phone && !list.length && !drop && (
                  <li className={styles.empty}>
                    {liveCards.length || isReadOnly
                      ? 'Nothing here yet.'
                      : 'What needs doing? Add your first card below.'}
                  </li>
                )}
              </ul>
              {!phone && !isReadOnly && (
                <AddCardRow column={column.label} onAdd={(title) => addCard(column.id, title)} />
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

      {phone && !isReadOnly && (
        <Composer column={shown.label} onAdd={(title) => addCard(shown.id, title)} />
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

      {openCard && editing && isReadOnly && (
        <CardView key={openCard.id} card={editing} phone={phone} onClose={closeCard} />
      )}
      {openCard && editing && !isReadOnly && (
        <CardEditor
          key={openCard.id}
          card={editing}
          columns={columns}
          phone={phone}
          onChange={(changes) => updateCard(editing.id, changes)}
          onMove={(column) => place(editing.id, column)}
          onDelete={() => deleteCard(editing.id)}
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
