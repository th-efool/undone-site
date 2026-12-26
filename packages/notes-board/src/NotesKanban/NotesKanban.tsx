'use client';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { AddCardRow, Composer } from './AddCard';
import { CardEditor } from './CardEditor';
import { CardView } from './CardView';
import { ColumnMenu, ColumnName, ColumnSheet, type ColumnActions } from './ColumnControls';
import { KanbanCard } from './KanbanCard';
import {
  DEFAULT_PRIORITY,
  DEFAULT_TYPE,
  moveCard,
  newId,
  restore,
  type Card,
  type CardId,
  type Column,
} from './board';
import { reducedMotion, useCardMotion, usePhone } from './motion';
import { useCardDrag } from './useCardDrag';
import styles from './NotesKanban.module.css';

export type { Column } from './board';

const INITIAL_COLUMNS: Column[] = [
  { id: 'todo', label: 'To Do' },
  { id: 'inprogress', label: 'In Progress' },
  { id: 'review', label: 'Review' },
  { id: 'done', label: 'Done' },
];

const TOAST_MS = 7000;
/** Width of the desktop side panel with its margins. */
const PANEL_SPACE = 420;

interface Toast {
  message: string;
  action: string;
  run: () => void;
}

/** `isReadOnly`: the board and its cards can be opened and scrolled, nothing else. */
export function NotesKanban({ noteId, notes, isReadOnly = false }: { noteId: string; notes: any; isReadOnly?: boolean }) {
  const note = notes?.state?.notes?.find((n: any) => n.id === noteId);
  const phone = usePhone();

  const [columns, _setColumns] = useState<Column[]>(
    note?.kanbanColumns?.length ? note.kanbanColumns : INITIAL_COLUMNS,
  );
  const [cards, _setCards] = useState<Card[]>(
    Array.isArray(note?.kanbanCards) ? note.kanbanCards : [],
  );

  // Handlers read the latest values through refs, so none of them writes to a previous
  // note, stale actions or an outdated list (U4).
  const columnsRef = useRef(columns);
  const cardsRef = useRef(cards);
  const noteIdRef = useRef(noteId);
  const patchNoteRef = useRef(notes?.actions?.patchNote);
  columnsRef.current = columns;
  cardsRef.current = cards;
  noteIdRef.current = noteId;
  patchNoteRef.current = notes?.actions?.patchNote;

  // Values this board last sent to the parent; the parent echoes them back via `note` (U6).
  const lastAppliedRef = useRef<{ columns: unknown; cards: unknown }>({
    columns: note?.kanbanColumns,
    cards: note?.kanbanCards,
  });

  /** Updates local state, then the parent. Never calls the parent inside a state updater (U5). */
  const commit = useCallback((patch: { kanbanColumns?: Column[]; kanbanCards?: Card[] }) => {
    if (patch.kanbanColumns) {
      columnsRef.current = patch.kanbanColumns;
      lastAppliedRef.current.columns = patch.kanbanColumns;
      _setColumns(patch.kanbanColumns);
    }
    if (patch.kanbanCards) {
      cardsRef.current = patch.kanbanCards;
      lastAppliedRef.current.cards = patch.kanbanCards;
      _setCards(patch.kanbanCards);
    }
    patchNoteRef.current?.(noteIdRef.current, patch);
  }, []);

  // Adopt changes made elsewhere (sidebar, another tab, a sync pull), ignoring the echo of
  // this board's own last commit so in-between local edits are not dropped.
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
  }, [note?.kanbanColumns, note?.kanbanCards]);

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
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState<Toast | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const shown = columns[Math.min(visible, columns.length - 1)];
  const editing = openCard && cards.find((card) => card.id === openCard.id);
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
        : Math.round(track.scrollLeft / track.clientWidth) + target;
    if (index < 0 || index >= columnsRef.current.length) return;
    track.scrollTo({
      left: index * track.clientWidth,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  }, []);

  /* ── Cards ── */
  const addCard = (column: string, label: string) => {
    const card: Card = {
      id: newId('card'),
      column,
      label,
      description: '',
      type: DEFAULT_TYPE,
      priority: DEFAULT_PRIORITY,
      updatedAt: new Date().toISOString(),
    };
    scrollEndRef.current = column;
    commit({ kanbanCards: [...cardsRef.current, card] });
  };

  const updateCard = (id: CardId, changes: Partial<Card>) =>
    commit({
      kanbanCards: cardsRef.current.map((card) =>
        card.id === id ? { ...card, ...changes, updatedAt: new Date().toISOString() } : card,
      ),
    });

  const place = (id: CardId, column: string, before: CardId | null = null) => {
    const next = moveCard(cardsRef.current, id, column, before);
    if (next === cardsRef.current) return;
    commit({ kanbanCards: next });
    const list = next.filter((card) => card.column === column);
    const label = columnsRef.current.find((item) => item.id === column)?.label;
    setAnnouncement(
      `${label}, position ${list.findIndex((card) => card.id === id) + 1} of ${list.length}`,
    );
  };

  const deleteCard = (id: CardId) => {
    const index = cardsRef.current.findIndex((card) => card.id === id);
    const item = cardsRef.current[index];
    setOpenCard(null);
    commit({ kanbanCards: cardsRef.current.filter((card) => card.id !== id) });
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
      setCollapsed((prev) => new Set([...prev].filter((id) => id !== to.id)));
      place(card.id, to.id);
      if (phone) showColumn(to.id);
      return;
    }
    const list = cardsRef.current.filter(({ column }) => column === card.column);
    const at = list.findIndex(({ id }) => id === card.id);
    if (event.key === 'ArrowUp' && at > 0) place(card.id, card.column, list[at - 1].id);
    if (event.key === 'ArrowDown' && at < list.length - 1)
      place(card.id, card.column, list[at + 2]?.id ?? null);
  };
  const moveByKeyRef = useRef(moveByKey);
  moveByKeyRef.current = moveByKey;
  const onCardKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>, card: Card) => moveByKeyRef.current(event, card),
    [],
  );

  const { target: drop, startDrag } = useCardDrag({
    root: rootRef,
    track: trackRef,
    ghostClass: styles.ghost,
    phone,
    showColumn,
    onDrop: ({ id, column, before }) => {
      // The board draws ids as text, but older cards may have numbers.
      const real = (text: string | null) =>
        cardsRef.current.find((card) => String(card.id) === text)?.id ?? null;
      landedRef.current = id;
      place(real(id)!, column, real(before));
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
    move: (id, step) => {
      const next = [...columnsRef.current];
      const at = next.findIndex((column) => column.id === id);
      const [column] = next.splice(at, 1);
      next.splice(at + step, 0, column);
      commit({ kanbanColumns: next });
      requestAnimationFrame(() =>
        phone
          ? showColumn(id)
          : columnElement(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
      );
    },
    remove: (id) => {
      const index = columnsRef.current.findIndex((column) => column.id === id);
      const column = columnsRef.current[index];
      const lost = cardsRef.current.flatMap((item, at) =>
        item.column === id ? [{ item, index: at }] : [],
      );
      setOpenCard(null);
      commit({
        kanbanColumns: columnsRef.current.filter((item) => item.id !== id),
        kanbanCards: cardsRef.current.filter((card) => card.column !== id),
      });
      const and = lost.length ? ` and ${lost.length} card${lost.length > 1 ? 's' : ''}` : '';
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
    commit({ kanbanColumns: [...columnsRef.current, { id, label: 'New Column' }] });
    if (phone) setSheetColumn({ id, isNew: true });
    else setRenaming(id);
    requestAnimationFrame(() =>
      phone ? showColumn(id) : trackRef.current?.scrollTo({ left: trackRef.current.scrollWidth }),
    );
  };

  /* ── After a render ── */
  useCardMotion(trackRef, landedRef);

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
      card?.querySelector('button')?.focus({
        preventScroll: phone,
        // After typing, browsers would ring the card on a phone too.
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

  // Keep the current tab in the middle of its strip, but still while a card is held over a tab.
  const dragging = !!drop;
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

  const slot = drop && (
    <li
      className={styles.slot}
      data-slot=""
      style={{ height: drop.height }}
    />
  );
  const sheet = sheetColumn && columns.find(({ id }) => id === sheetColumn.id);

  return (
    <div
      ref={rootRef}
      className={styles.board}
      data-dragging={drop ? '' : undefined}
      data-readonly={isReadOnly || undefined}
      data-panel={!phone && openCard ? '' : undefined}
      onClick={(event) => {
        // The side panel leaves the board usable, so a click on empty board closes it.
        if (
          !phone &&
          openCard &&
          !(event.target as Element).closest('button, dialog, input, textarea, [popover]')
        )
          closeCard();
      }}
    >
      {phone ? (
        <nav
          ref={tabsRef}
          className={styles.tabs}
          aria-label="Columns"
        >
          {columns.map((column, index) => {
            const current = column.id === shown.id;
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
                <span>{column.label}</span>
                <small>{cards.filter((card) => card.column === column.id).length || ''}</small>
                {current && !isReadOnly && (
                  <ChevronDown
                    size={16}
                    aria-label="Column options"
                  />
                )}
              </button>
            );
          })}
          {!isReadOnly && (
            <button
              type="button"
              aria-label="Add column"
              onClick={addColumn}
            >
              <Plus
                size={20}
                aria-hidden="true"
              />
            </button>
          )}
        </nav>
      ) : isReadOnly ? null : (
        <h2 className={styles.boardTitle}>{note?.title || 'Untitled'}</h2>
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
          const list = cards.filter((card) => card.column === column.id);
          if (!phone && collapsed.has(column.id)) {
            return (
              <section
                key={column.id}
                className={styles.collapsed}
                data-column={column.id}
                data-target={drop?.column === column.id || undefined}
              >
                <button
                  type="button"
                  aria-label={`Expand ${column.label}`}
                  onClick={() =>
                    setCollapsed((prev) => new Set([...prev].filter((id) => id !== column.id)))
                  }
                >
                  <span>{column.label}</span>
                  <small>{list.length || ''}</small>
                </button>
              </section>
            );
          }
          return (
            <section
              key={column.id}
              className={styles.column}
              data-column={column.id}
              aria-label={column.label}
            >
              {!phone && (
                <header className={styles.columnHeader}>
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
                      <small>{list.length || ''}</small>
                    </h3>
                  )}
                  {!isReadOnly && (
                    <ColumnMenu
                      column={column}
                      index={index}
                      count={columns.length}
                      actions={actions}
                      onRename={() => setRenaming(column.id)}
                      onCollapse={() => setCollapsed((prev) => new Set(prev).add(column.id))}
                    />
                  )}
                </header>
              )}
              <ul
                className={styles.list}
                data-list=""
              >
                {list.map((card) => (
                  <Fragment key={card.id}>
                    {drop?.column === column.id && drop.before === String(card.id) && slot}
                    <KanbanCard
                      card={card}
                      open={!phone && openCard?.id === card.id}
                      lifted={drop?.id === String(card.id)}
                      onOpen={open}
                      onPointerDown={isReadOnly ? undefined : startDrag}
                      onKeyDown={isReadOnly ? undefined : onCardKeyDown}
                    />
                  </Fragment>
                ))}
                {drop?.column === column.id && drop.before === null && slot}
                {phone && !list.length && !drop && (
                  <li className={styles.empty}>
                    {cards.length || isReadOnly
                      ? 'Nothing here yet.'
                      : 'What needs doing? Add your first card below.'}
                  </li>
                )}
              </ul>
              {!phone && !isReadOnly && (
                <AddCardRow
                  column={column.label}
                  onAdd={(title) => addCard(column.id, title)}
                />
              )}
            </section>
          );
        })}
        {!phone && !isReadOnly && (
          <button
            type="button"
            className={styles.addColumn}
            onClick={addColumn}
          >
            <Plus
              size={16}
              aria-hidden="true"
            />
            Add column
          </button>
        )}
      </div>

      {phone && !isReadOnly && (
        <Composer
          column={shown.label}
          onAdd={(title) => addCard(shown.id, title)}
        />
      )}

      <p
        className={styles.announcer}
        aria-live="polite"
      >
        {announcement}
      </p>
      {toast && (
        <div
          className={styles.toast}
          role="status"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => {
              toast.run();
              setToast(null);
            }}
          >
            {toast.action}
          </button>
        </div>
      )}

      {openCard && editing && isReadOnly && (
        <CardView
          key={openCard.id}
          card={editing}
          phone={phone}
          onClose={closeCard}
        />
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
          index={columns.indexOf(sheet)}
          count={columns.length}
          actions={actions}
          isNew={sheetColumn.isNew}
          onClose={() => setSheetColumn(null)}
        />
      )}
    </div>
  );
}
