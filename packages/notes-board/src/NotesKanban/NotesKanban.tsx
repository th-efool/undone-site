'use client';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Kanban, WillowDark } from '@svar-ui/react-kanban';
import '@svar-ui/react-kanban/all.css';
import './kanban-dark.css';
import styles from './NotesKanban.module.css';
import { KanbanCard } from './KanbanCard';
import { CardEditor } from './CardEditor';

/* ── Status dot CSS class per column ── */
const colCssMap: Record<string, string> = {
  todo:        'sqhq-col-todo',
  inprogress:  'sqhq-col-inprogress',
  review:      'sqhq-col-review',
  done:        'sqhq-col-done',
};

/** Saved boards keep their ids, so a counter that restarts on reload would repeat them. */
const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const INITIAL_COLUMNS: Column[] = [
  { id: 'todo',       label: 'To Do'       },
  { id: 'inprogress', label: 'In Progress' },
  { id: 'review',     label: 'Review'      },
  { id: 'done',       label: 'Done'        },
];

const INITIAL_CARDS: any[] = [];

export interface Column { id: string; label: string }

export function NotesKanban({ noteId, notes }: { noteId: string, notes: any }) {
  const note = notes?.state?.notes?.find((n: any) => n.id === noteId);

  const [columns, _setColumns] = useState<Column[]>(
    note?.kanbanColumns?.length ? note.kanbanColumns : INITIAL_COLUMNS
  );
  const [cards, _setCards]     = useState<any[]>(
    Array.isArray(note?.kanbanCards) ? note.kanbanCards : INITIAL_CARDS
  );

  // Latest values for event handlers registered once per SVAR api instance (U4): reading
  // them through refs means a handler never writes to a previous note or stale actions.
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
  const commit = useCallback((patch: { kanbanColumns?: Column[]; kanbanCards?: any[] }) => {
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

  const setColumns = (updater: Column[] | ((prev: Column[]) => Column[])) => {
    commit({ kanbanColumns: typeof updater === 'function' ? updater(columnsRef.current) : updater });
  };

  const setCards = (updater: any[] | ((prev: any[]) => any[])) => {
    commit({ kanbanCards: typeof updater === 'function' ? updater(cardsRef.current) : updater });
  };

  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editingColVal, setEditingColVal] = useState('');
  const [editorCard, setEditorCard]     = useState<any | null>(null);
  const [editorAnchor, setEditorAnchor] = useState<{ x: number; y: number } | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [api, setApi] = useState<any>(null);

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

  /* ── Listen to SVAR internal drag-and-drop / sort events to persist them ── */
  const registeredApis = useRef(new WeakSet<object>());
  useEffect(() => {
    if (!api || registeredApis.current.has(api)) return;
    // SVAR offers no handler removal, so register exactly once per api instance (U4).
    registeredApis.current.add(api);

    const syncState = () => {
      const currentCards = api.getCards();
      const currentColumns = api.getState().columns;
      const patch: { kanbanColumns?: Column[]; kanbanCards?: any[] } = {};
      if (JSON.stringify(cardsRef.current) !== JSON.stringify(currentCards)) patch.kanbanCards = currentCards;
      if (JSON.stringify(columnsRef.current) !== JSON.stringify(currentColumns)) patch.kanbanColumns = currentColumns;
      if (patch.kanbanCards || patch.kanbanColumns) commit(patch);
    };

    api.on('move-card', syncState);
    api.on('update-card', syncState);
    api.on('add-card', syncState);
    api.on('delete-card', syncState);
    api.on('update-column', syncState);
  }, [api, commit]);

  /* ── Intercept double-click (desktop) + double-tap (mobile) for rename ── */
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    const triggerRename = (target: Element) => {
      const titleEl = target.closest('.wx-title');
      const colEl   = target.closest('[data-col-id]') as HTMLElement | null;
      if (!titleEl || !colEl) return;
      const colId = colEl.dataset.colId;
      if (!colId) return;
      const col = columns.find(c => c.id === colId);
      if (!col) return;
      setEditingColId(colId);
      setEditingColVal(col.label);
    };

    const dblClickHandler = (e: MouseEvent) => {
      e.preventDefault();
      triggerRename(e.target as Element);
    };

    // Mobile: detect two taps within 300ms on the same column title
    let lastTapTarget: Element | null = null;
    let lastTapTime = 0;
    const touchEndHandler = (e: TouchEvent) => {
      const now = Date.now();
      const target = e.target as Element;
      if (now - lastTapTime < 300 && lastTapTarget === target.closest('.wx-title')) {
        e.preventDefault();
        triggerRename(target);
      }
      lastTapTarget = target.closest('.wx-title');
      lastTapTime = now;
    };

    wrapper.addEventListener('dblclick', dblClickHandler);
    wrapper.addEventListener('touchend', touchEndHandler, { passive: false });
    return () => {
      wrapper.removeEventListener('dblclick', dblClickHandler);
      wrapper.removeEventListener('touchend', touchEndHandler);
    };
  }, [columns]);


  /* ── Native dragging (SVAR handles touch natively, removing custom pointer intercept to fix mobile) ── */


  /* ── Card menu open: open editor near card ── */
  const handleCardMenu = useCallback((card: any, e: React.MouseEvent) => {
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setEditorCard(card);
    setEditorAnchor({ x: rect.right + 8, y: rect.top });
  }, []);

  const handleSaveCard = (updated: any) => {
    if (updated.isNew) {
      const { isNew, ...cardToSave } = updated;
      setCards((prev: any[]) => [...prev, cardToSave]);
    } else {
      setCards((prev: any[]) => prev.map(c => c.id === updated.id ? { ...c, ...updated } : c));
    }
    setEditorCard(null);
  };

  /* ── Add column ── */
  const addColumn = () => {
    const id = newId('col');
    setColumns((prev: any[]) => [...prev, { id, label: 'New Column' }]);
    // Start renaming immediately
    setEditingColId(id);
    setEditingColVal('New Column');
  };

  /* ── Commit column rename ── */
  const commitColRename = () => {
    if (!editingColId) return;
    const trimmed = editingColVal.trim();
    if (trimmed) {
      setColumns((prev: any[]) => prev.map(c => c.id === editingColId ? { ...c, label: trimmed } : c));
    }
    setEditingColId(null);
  };

  /* ── Add card to column ── */
  const addCard = useCallback((colId: string) => {
    const id = newId('card');
    const card = { id, column: colId, label: '', description: '', type: 'Task', priority: 'medium', updatedAt: new Date().toISOString(), isNew: true };
    setEditorCard(card);
    setEditorAnchor(null); // center-screen fallback
  }, []);

  const columnCss = (_cards: any[], column: any): string =>
    colCssMap[column.id as string] ?? 'sqhq-col-custom';

  return (
    <div className={`${styles.kanbanContainer} sqhq-kanban-wrapper`} ref={wrapperRef}>
      {/* Column rename dialog — centered modal */}
      {editingColId && (
        <div className="sqhq-col-rename-backdrop" onClick={commitColRename}>
          <div className="sqhq-col-rename-dialog" onClick={e => e.stopPropagation()}>
            <label className="sqhq-col-rename-label">Rename column</label>
            <input
              className="sqhq-col-rename-input-dialog"
              autoFocus
              value={editingColVal}
              onChange={e => setEditingColVal(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') commitColRename();
                if (e.key === 'Escape') setEditingColId(null);
              }}
              onBlur={commitColRename}
            />
            <div className="sqhq-col-rename-actions">
              <button className="sqhq-col-rename-btn" onClick={() => setEditingColId(null)}>Cancel</button>
              <button className="sqhq-col-rename-btn primary" onClick={commitColRename}>Save</button>
            </div>
          </div>
        </div>
      )}

      <WillowDark>
        <div className="sqhq-board-row">
          {/* Inject data-col-id on each column for our dblclick handler and custom add button */}
          <ColIdInjector columns={columns} onAddCard={addCard} root={wrapperRef} />

          <Kanban
            init={setApi}
            cards={cards}
            columns={columns}
            columnCss={columnCss}
            cardContent={(props: any) => (
              <KanbanCard
                {...props}
                onMenuClick={(e: React.MouseEvent) => handleCardMenu(props.card, e)}
                onUpdateCard={(id: string | number, updates: any) => {
                  setCards((prev: any[]) => prev.map(c => c.id === id ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c));
                }}
              />
            )}
            card={{
              priority:    false,
              deadline:    false,
              progress:    false,
              tags:        false,
              description: false,
              menu:        false,  // we own the 3-dot via cardContent
            }}
          />

          {/* ＋ Add column button — wrapped to prevent flex stretching */}
          <div>
            <button
              className="sqhq-add-col-btn"
              onClick={addColumn}
              onTouchEnd={(e) => {
                // Ensure immediate execution on mobile
                e.preventDefault();
                addColumn();
              }}
            >
              <span className="sqhq-add-col-icon">+</span>
              <span className="sqhq-add-col-label">Add column</span>
            </button>
          </div>
        </div>
      </WillowDark>

      {editorCard && (
        <CardEditor
          card={editorCard}
          anchor={editorAnchor}
          mode={editorCard.isNew ? 'create' : 'edit'}
          onSave={handleSaveCard}
          onClose={() => setEditorCard(null)}
        />
      )}
    </div>
  );
}

/**
 * Injects `data-col-id` attributes onto SVAR column DOM nodes
 * and a custom Add button to bypass SVAR native card addition.
 */
export function ColIdInjector({
  columns,
  onAddCard,
  root,
}: {
  columns: Column[];
  onAddCard: (colId: string) => void;
  /** This board's wrapper; without it two open boards would cross-wire their columns (U7). */
  root?: React.RefObject<HTMLElement | null>;
}) {
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    const colEls = root?.current
      ? root.current.querySelectorAll<HTMLElement>('.wx-column')
      : document.querySelectorAll<HTMLElement>('.sqhq-kanban-wrapper .wx-column');

    colEls.forEach((el, idx) => {
      const col = columns[idx];
      if (!col) return;
      el.dataset.colId = col.id;

      const header = el.querySelector('.wx-column-header');
      if (header && !header.querySelector('.sqhq-custom-add-btn')) {
        const addBtn = document.createElement('button');
        addBtn.className = 'sqhq-custom-add-btn';
        addBtn.innerHTML = '+';
        addBtn.title = 'Add Card';

        let lastTouchTime = 0;
        const handleAdd = (e: Event) => {
          e.stopPropagation();
          // Prevent synthetic click from firing after touchend
          if (e.type === 'click' && Date.now() - lastTouchTime < 500) {
            e.preventDefault();
            return;
          }
          if (e.type === 'touchend') {
            lastTouchTime = Date.now();
          }
          onAddCard(col.id);
        };

        addBtn.addEventListener('click', handleAdd);
        addBtn.addEventListener('touchend', handleAdd);
        header.appendChild(addBtn);

        cleanups.push(() => {
          addBtn.removeEventListener('click', handleAdd);
          addBtn.removeEventListener('touchend', handleAdd);
          addBtn.remove();
        });
      }
    });

    return () => {
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [columns, onAddCard, root]);

  return null;
}

