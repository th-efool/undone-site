'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FileText,
  FolderInput,
  Kanban,
  LayoutGrid,
  List,
  MoreHorizontal,
  Palette,
  PenLine,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { NotePreview } from '../components/NotePreview/NotePreview';
import { filterLabels, matchesFilter, sortForList } from '../adapters/notes.adapter';
import { NotesFromBefore } from '../components/NotesFromBefore/NotesFromBefore';
import type { UseNotesResult } from '../hooks/useNotes';
import { useCanvasPreview, type CreateKind, type NotesList } from '../hooks/useNotesView';
import type { NoteDocument, NotebookEntity } from '../models/notes.models';
import { countLabel, notebookTone, timeAgo } from '../notes.utils';
import { isShared, useSharing } from '../../sharing/noteSharing';
import { menuAt, type MenuAt } from './Menu';
import { NotebookMark } from './NotebookMark';
import { startNoteDrag } from './Sidebar';
import ui from './ui.module.css';
import styles from './Library.module.css';

type ViewMode = 'grid' | 'list';
type KindFilter = 'all' | 'canvas' | 'kanban' | 'pinned';
type SortKey = 'recent' | 'title' | 'kind';

const VIEW_KEY = 'undone_notes_library_view';
const readView = (): ViewMode =>
  typeof window !== 'undefined' && window.localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';

const EMPTY = {
  notebook: ['Nothing here yet', 'Start a note or a board for this notebook.'],
  favorites: ['No favorites yet', 'Star a note or notebook to pin it here.'],
  archived: ['Trash is empty', 'Notes you move to trash wait here until you restore or delete them.'],
  away: ['Archive is empty', 'Put notes you are finished with here. Search still finds them.'],
};

function noteFacts(note: NoteDocument, elementCount: number): string {
  if (note.contentType === 'kanban') {
    const cols = (note.kanbanColumns ?? []).length;
    const cards = (note.kanbanCards ?? []).filter((c) => !c.archivedAt).length;
    return cards > 0 ? `${cols} cols · ${countLabel(cards, 'card')}` : `${cols || 3} cols · empty`;
  }
  return elementCount > 0 ? countLabel(elementCount, 'item') : 'Blank page';
}

interface NoteCardProps {
  note: NoteDocument;
  notebookTitle?: string;
  userId: string | null;
  wide?: boolean;
  viewMode: ViewMode;
  selected: boolean;
  selecting: boolean;
  renaming: boolean;
  onStartRename: () => void;
  onCommitRename: (nextTitle: string) => void;
  onCancelRename: () => void;
  onToggleSelect: (shift: boolean) => void;
  onToggleFavorite: () => void;
  onOpen: () => void;
  onMenu: (at: MenuAt) => void;
}

function NoteCard({
  note,
  notebookTitle,
  userId,
  wide = false,
  viewMode,
  selected,
  selecting,
  renaming,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onToggleSelect,
  onToggleFavorite,
  onOpen,
  onMenu,
}: NoteCardProps) {
  const ref = useRef<HTMLLIElement>(null);
  const [seen, setSeen] = useState(false);
  const preview = useCanvasPreview(note, seen, userId);
  const shared = isShared(useSharing().notes.get(note.id));
  const isBoard = note.contentType === 'kanban';

  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setSeen(true);
        observer.disconnect();
      },
      { rootMargin: '300px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const edited = timeAgo(preview.savedAt > note.updatedAt ? preview.savedAt : note.updatedAt);
  const facts = noteFacts(note, preview.elements.length);
  const kindLabel = isBoard ? 'Board' : 'Note';
  const metaParts = [notebookTitle, facts, edited, shared && 'Shared'].filter(Boolean).join(' · ');

  if (viewMode === 'list' && !wide) {
    return (
      <li
        ref={ref}
        className={styles.row}
        data-selected={selected || undefined}
        data-board={isBoard || undefined}
        draggable={!note.archived && !renaming}
        onDragStart={(event) => startNoteDrag(event, note.id)}
        onContextMenu={(event) => {
          event.preventDefault();
          onMenu(menuAt(event));
        }}
      >
        {!note.archived && (
          <button
            type="button"
            className={styles.selectBox}
            aria-label={selected ? `Deselect ${note.title}` : `Select ${note.title}`}
            aria-pressed={selected}
            onClick={(event) => onToggleSelect(event.shiftKey)}
          >
            {selected && <Check size={13} strokeWidth={3} />}
          </button>
        )}
        <button
          type="button"
          className={styles.rowOpen}
          onClick={(event) => (selecting ? onToggleSelect(event.shiftKey) : onOpen())}
        >
          <span className={styles.rowThumb}>
            <NotePreview note={note} elements={preview.elements} className={styles.rowPaper} />
          </span>
          <span className={styles.rowBody}>
            {renaming ? (
              <input
                className={styles.renameInput}
                defaultValue={note.title}
                autoFocus
                aria-label="Rename note"
                onClick={(event) => event.stopPropagation()}
                onBlur={(event) => onCommitRename(event.target.value)}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter') event.currentTarget.blur();
                  if (event.key === 'Escape') onCancelRename();
                }}
              />
            ) : (
              <span
                className={styles.rowTitle}
                onDoubleClick={(event) => {
                  if (note.archived) return;
                  event.stopPropagation();
                  onStartRename();
                }}
              >
                {note.title || 'Untitled Note'}
              </span>
            )}
            <span className={styles.rowSub}>{metaParts}</span>
          </span>
          <span className={styles.kindPill} data-board={isBoard || undefined}>
            {isBoard ? <Kanban size={12} aria-hidden="true" /> : <FileText size={12} aria-hidden="true" />}
            {kindLabel}
          </span>
        </button>
        {!note.archived && (
          <button
            type="button"
            className={styles.starBtn}
            aria-label={note.favorite ? 'Remove from favorites' : 'Add to favorites'}
            aria-pressed={note.favorite}
            data-on={note.favorite || undefined}
            onClick={onToggleFavorite}
          >
            <Star size={15} fill={note.favorite ? 'currentColor' : 'none'} />
          </button>
        )}
        <button
          type="button"
          className={styles.rowMore}
          aria-label={`Options for ${note.title || 'Untitled Note'}`}
          onClick={(event) => onMenu(menuAt(event))}
        >
          <MoreHorizontal size={17} />
        </button>
      </li>
    );
  }

  return (
    <li
      ref={ref}
      className={styles.card}
      data-wide={wide || undefined}
      data-selected={selected || undefined}
      data-board={isBoard || undefined}
      draggable={!note.archived && !renaming}
      onDragStart={(event) => startNoteDrag(event, note.id)}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(menuAt(event));
      }}
      onKeyDown={(event) => {
        if (renaming) return;
        if (event.key === 'F2' && !note.archived) {
          event.preventDefault();
          onStartRename();
        }
        if ((event.key === 'f' || event.key === 'F') && !event.metaKey && !event.ctrlKey && !note.archived) {
          event.preventDefault();
          onToggleFavorite();
        }
      }}
    >
      <button
        type="button"
        className={styles.openCard}
        onClick={(event) => {
          if (selecting || event.shiftKey) {
            onToggleSelect(event.shiftKey);
            return;
          }
          onOpen();
        }}
      >
        <span className={styles.paperFrame}>
          <NotePreview note={note} elements={preview.elements} className={styles.paper} />
          <span className={styles.cardBadge} data-board={isBoard || undefined}>
            {isBoard ? <Kanban size={11} aria-hidden="true" /> : <FileText size={11} aria-hidden="true" />}
            {kindLabel}
          </span>
        </span>
        <span className={styles.cardText}>
          {renaming ? (
            <input
              className={styles.renameInput}
              defaultValue={note.title}
              autoFocus
              aria-label="Rename note"
              onClick={(event) => event.stopPropagation()}
              onBlur={(event) => onCommitRename(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'Escape') onCancelRename();
              }}
            />
          ) : (
            <span
              className={styles.cardTitle}
              title={note.archived ? undefined : 'Double-click to rename'}
              onDoubleClick={(event) => {
                if (note.archived) return;
                event.stopPropagation();
                onStartRename();
              }}
            >
              <span>{note.title || 'Untitled Note'}</span>
            </span>
          )}
          <span className={styles.cardMeta}>{metaParts}</span>
        </span>
      </button>

      {!note.archived && (
        <div className={styles.cardOverlay} data-active={selected || note.favorite || selecting || undefined}>
          <button
            type="button"
            className={styles.overlayBtn}
            data-check=""
            data-on={selected || undefined}
            aria-label={selected ? `Deselect ${note.title}` : `Select ${note.title}`}
            aria-pressed={selected}
            onClick={(event) => {
              event.stopPropagation();
              onToggleSelect(event.shiftKey);
            }}
          >
            <Check size={13} strokeWidth={3} />
          </button>
          <div className={styles.overlayRight}>
            <button
              type="button"
              className={styles.overlayBtn}
              data-star=""
              data-on={note.favorite || undefined}
              aria-label={note.favorite ? 'Remove from favorites' : 'Add to favorites'}
              aria-pressed={note.favorite}
              onClick={(event) => {
                event.stopPropagation();
                onToggleFavorite();
              }}
            >
              <Star size={14} fill={note.favorite ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              className={styles.overlayBtn}
              aria-label={`Options for ${note.title || 'Untitled Note'}`}
              onClick={(event) => {
                event.stopPropagation();
                onMenu(menuAt(event));
              }}
            >
              <MoreHorizontal size={15} />
            </button>
          </div>
        </div>
      )}
      {note.archived && (
        <button
          type="button"
          className={styles.cardMore}
          aria-label={`Options for ${note.title || 'Untitled Note'}`}
          onClick={(event) => onMenu(menuAt(event))}
        >
          <MoreHorizontal size={17} />
        </button>
      )}
    </li>
  );
}

interface LibraryProps {
  notes: UseNotesResult;
  list: NotesList | null;
  onOpenList: (list: NotesList) => void;
  onOpenNote: (noteId: string) => void;
  onNoteMenu: (noteId: string, at: MenuAt) => void;
  onNotebookMenu: (notebookId: string, at: MenuAt) => void;
  onNotebookStyle?: (notebookId: string) => void;
  onCreateMenu: (at: MenuAt) => void;
  onCreate: (kind: CreateKind) => void;
}

export function Library({
  notes,
  list,
  onOpenList,
  onOpenNote,
  onNoteMenu,
  onNotebookMenu,
  onNotebookStyle,
  onCreateMenu,
  onCreate,
}: LibraryProps) {
  const { state, actions } = notes;
  const [viewMode, setViewMode] = useState<ViewMode>(readView);
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('recent');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);

  useEffect(() => {
    setSelectedIds(new Set());
    setRenamingId(null);
    setKindFilter('all');
    setMoveOpen(false);
  }, [list?.filter, list?.notebookId]);

  useEffect(() => {
    if (!selectedIds.size) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedIds(new Set());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedIds.size]);

  const setView = (next: ViewMode) => {
    setViewMode(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {}
  };

  const filter = list?.filter ?? 'all';
  const notebook = state?.notebooks.find((item) => item.id === list?.notebookId);
  const titles = useMemo(
    () => new Map((state?.notebooks ?? []).map((item) => [item.id, item.title])),
    [state?.notebooks],
  );
  const belongs = (item: NoteDocument | NotebookEntity) =>
    state
      ? filter === 'notebook'
        ? 'notebookId' in item && item.notebookId === list?.notebookId && !item.archived
        : matchesFilter({ ...state, filter }, item)
      : false;

  const allShown = useMemo(() => (state ? sortForList(state.notes.filter(belongs), notebook) : []), [state, filter, list?.notebookId, notebook]);
  const counts = useMemo(
    () => ({
      all: allShown.length,
      canvas: allShown.filter((n) => n.contentType !== 'kanban').length,
      kanban: allShown.filter((n) => n.contentType === 'kanban').length,
      pinned: allShown.filter((n) => n.favorite).length,
    }),
    [allShown],
  );

  const filteredNotes = useMemo(() => {
    const base = allShown.filter((n) => {
      if (kindFilter === 'canvas') return n.contentType !== 'kanban';
      if (kindFilter === 'kanban') return n.contentType === 'kanban';
      if (kindFilter === 'pinned') return n.favorite;
      return true;
    });
    if (sortKey === 'title') return [...base].sort((a, b) => a.title.localeCompare(b.title));
    if (sortKey === 'kind') return [...base].sort((a, b) => a.contentType.localeCompare(b.contentType) || b.updatedAt.localeCompare(a.updatedAt));
    return [...base].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [allShown, kindFilter, sortKey]);

  if (!state) return null;

  const shownNotebooks = list ? state.notebooks.filter(belongs) : [];
  const otherNotebooks = state.notebooks.filter((item) => !item.archived && item.id !== list?.notebookId);
  const total = allShown.length + shownNotebooks.length;
  const title = notebook ? notebook.title : filter === 'archived' ? 'Trash' : filterLabels[filter as 'all'];
  const canCreate = filter === 'all' || filter === 'notebook';
  const [recent, rest] =
    list || kindFilter !== 'all' || sortKey !== 'recent' || viewMode === 'list' || filteredNotes.length < 3
      ? [null, filteredNotes]
      : [filteredNotes[0], filteredNotes.slice(1)];
  const selecting = selectedIds.size > 0;
  const lastUpdated = allShown.reduce<string>((latest, n) => (n.updatedAt > latest ? n.updatedAt : latest), '');

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const batchFavorite = () => {
    const targets = state.notes.filter((n) => selectedIds.has(n.id));
    const turnOn = targets.some((n) => !n.favorite);
    targets.forEach((n) => actions.patchNote(n.id, { favorite: turnOn }));
    setSelectedIds(new Set());
  };
  const batchTrash = () => {
    selectedIds.forEach((id) => actions.patchNote(id, { archived: true }));
    notes.setToast(`Moved ${countLabel(selectedIds.size, 'item')} to trash.`);
    setSelectedIds(new Set());
  };
  const batchMove = (nbId: string) => {
    selectedIds.forEach((id) => actions.moveNote(id, nbId));
    setMoveOpen(false);
    setSelectedIds(new Set());
  };

  const card = (note: NoteDocument, wide = false) => (
    <NoteCard
      key={note.id}
      note={note}
      wide={wide}
      viewMode={viewMode}
      userId={notes.userId}
      selected={selectedIds.has(note.id)}
      selecting={selecting}
      renaming={renamingId === note.id}
      notebookTitle={notebook ? undefined : titles.get(note.notebookId)}
      onStartRename={() => setRenamingId(note.id)}
      onCommitRename={(nextTitle) => {
        setRenamingId(null);
        if (nextTitle.trim() && nextTitle.trim() !== note.title) {
          actions.patchNote(note.id, { title: nextTitle });
        }
      }}
      onCancelRename={() => setRenamingId(null)}
      onToggleSelect={() => toggleSelect(note.id)}
      onToggleFavorite={() => actions.patchNote(note.id, { favorite: !note.favorite })}
      onOpen={() => onOpenNote(note.id)}
      onMenu={(at) => onNoteMenu(note.id, at)}
    />
  );

  if (!list && total === 0) {
    const started = state.notebooks.some((item) => !item.archived);
    return (
      <div className={styles.welcome}>
        <div>
          <NotesFromBefore notes={notes} />
          <h1>A place for your notes</h1>
          <p>Write, sketch and plan in one quiet space.</p>
          <div className={styles.welcomeActions}>
            <button type="button" className={ui.primary} onClick={() => onCreate(started ? 'canvas' : 'notebook')}>
              {started ? 'Start a note' : 'Create a notebook'}
            </button>
            {started && (
              <button type="button" className={ui.quiet} onClick={() => onCreate('kanban')}>
                Start a board
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const [emptyTitle, emptyText] = EMPTY[filter as keyof typeof EMPTY] ?? [];
  const summaryParts = notebook
    ? [
        counts.canvas > 0 && countLabel(counts.canvas, 'note'),
        counts.kanban > 0 && countLabel(counts.kanban, 'board'),
        counts.pinned > 0 && `${counts.pinned} pinned`,
        lastUpdated && `updated ${timeAgo(lastUpdated)}`,
      ].filter(Boolean)
    : [countLabel(total, shownNotebooks.length ? 'item' : 'note')];

  return (
    <div className={styles.library}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <div className={styles.headTitle}>
            {notebook && (
              <span className={styles.headMark}>
                <NotebookMark size={26} tone={notebookTone(notebook.color)} icon={notebook.icon} />
              </span>
            )}
            <div>
              <h1>{title}</h1>
              <p>{summaryParts.length ? summaryParts.join(' · ') : 'Empty notebook'}</p>
            </div>
          </div>

          <div className={styles.headActions}>
            {notebook && onNotebookStyle && (
              <button
                type="button"
                className={styles.toolPill}
                onClick={() => onNotebookStyle(notebook.id)}
                title="Backgrounds, grids & new note colors"
              >
                <Palette size={15} />
                <span>Style rules</span>
              </button>
            )}
            {notebook && (
              <button
                type="button"
                className={ui.iconButton}
                aria-label="Notebook options"
                onClick={(event) => onNotebookMenu(notebook.id, menuAt(event))}
              >
                <MoreHorizontal size={19} />
              </button>
            )}
            {canCreate && (
              <div className={styles.createGroup}>
                <button type="button" className={ui.primary} onClick={() => onCreate('canvas')}>
                  <Plus size={16} />
                  <span>Note</span>
                </button>
                <button type="button" className={styles.createBoard} onClick={() => onCreate('kanban')}>
                  <Kanban size={15} />
                  <span>Board</span>
                </button>
                <button
                  type="button"
                  className={styles.createMore}
                  aria-label="More create options"
                  onClick={(event) => onCreateMenu(menuAt(event))}
                >
                  <Plus size={16} />
                </button>
              </div>
            )}
          </div>
        </header>

        {allShown.length > 0 && (
          <div className={styles.toolbar}>
            <div className={styles.filterPills} role="group" aria-label="Filter items">
              {([
                ['all', 'All', counts.all],
                ['canvas', 'Notes', counts.canvas],
                ['kanban', 'Boards', counts.kanban],
                ['pinned', 'Pinned', counts.pinned],
              ] as [KindFilter, string, number][]).map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={kindFilter === id}
                  disabled={id !== 'all' && n === 0 && kindFilter !== id}
                  onClick={() => setKindFilter(id)}
                >
                  {label}
                  <span>{n}</span>
                </button>
              ))}
            </div>

            <div className={styles.toolbarRight}>
              <select
                className={styles.sortSelect}
                aria-label="Sort items"
                value={sortKey}
                onChange={(event) => setSortKey(event.target.value as SortKey)}
              >
                <option value="recent">Recent</option>
                <option value="title">Name A–Z</option>
                <option value="kind">Type</option>
              </select>
              <div className={styles.viewSwitch} role="group" aria-label="View layout">
                <button
                  type="button"
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  onClick={() => setView('grid')}
                >
                  <LayoutGrid size={15} />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  aria-pressed={viewMode === 'list'}
                  onClick={() => setView('list')}
                >
                  <List size={15} />
                </button>
              </div>
            </div>
          </div>
        )}

        {!list && <NotesFromBefore notes={notes} />}
        {recent && <ul className={styles.recent}>{card(recent, true)}</ul>}

        {shownNotebooks.length > 0 && (
          <ul className={styles.notebooks}>
            {shownNotebooks.map((item) => (
              <li
                key={item.id}
                onContextMenu={(event) => {
                  event.preventDefault();
                  onNotebookMenu(item.id, menuAt(event));
                }}
              >
                <button
                  type="button"
                  className={styles.openNotebook}
                  disabled={item.archived}
                  onClick={() => onOpenList({ filter: 'notebook', notebookId: item.id })}
                >
                  <NotebookMark size={22} tone={notebookTone(item.color)} icon={item.icon} />
                  <span>{item.title}</span>
                </button>
                <button
                  type="button"
                  className={ui.iconButton}
                  aria-label={`Options for ${item.title}`}
                  onClick={(event) => onNotebookMenu(item.id, menuAt(event))}
                >
                  <MoreHorizontal size={17} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {rest.length > 0 && (
          <ul className={viewMode === 'list' ? styles.list : styles.grid}>
            {rest.map((note) => card(note))}
            {canCreate && viewMode === 'grid' && kindFilter === 'all' && (
              <li className={styles.addTile}>
                <button type="button" onClick={() => onCreate('canvas')}>
                  <PenLine size={16} />
                  <span>New note</span>
                </button>
                <button type="button" onClick={() => onCreate('kanban')}>
                  <Kanban size={16} />
                  <span>New board</span>
                </button>
              </li>
            )}
          </ul>
        )}

        {filteredNotes.length === 0 && total > 0 && (
          <div className={styles.empty}>
            <h2>No {kindFilter === 'pinned' ? 'pinned items' : kindFilter === 'kanban' ? 'boards' : 'notes'} here</h2>
            <p>Switch back to All to see everything in this view.</p>
            <div className={styles.welcomeActions}>
              <button type="button" className={ui.quiet} onClick={() => setKindFilter('all')}>
                Show all
              </button>
            </div>
          </div>
        )}

        {total === 0 && (
          <div className={styles.empty}>
            <h2>{emptyTitle}</h2>
            <p>{emptyText}</p>
            {filter === 'notebook' && (
              <div className={styles.welcomeActions}>
                <button type="button" className={ui.primary} onClick={() => onCreate('canvas')}>
                  Start a note
                </button>
                <button type="button" className={ui.quiet} onClick={() => onCreate('kanban')}>
                  Start a board
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {selecting && (
        <div className={styles.batchBar} role="region" aria-label="Selected items actions">
          <b>{selectedIds.size} selected</b>
          <button type="button" onClick={batchFavorite}>
            <Star size={14} />
            Favorite
          </button>
          {otherNotebooks.length > 0 && (
            <div className={styles.moveWrap}>
              <button type="button" onClick={() => setMoveOpen((v) => !v)}>
                <FolderInput size={14} />
                Move
              </button>
              {moveOpen && (
                <div className={styles.movePop}>
                  {otherNotebooks.map((nb) => (
                    <button key={nb.id} type="button" onClick={() => batchMove(nb.id)}>
                      <NotebookMark size={16} tone={notebookTone(nb.color)} icon={nb.icon} />
                      <span>{nb.title}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <button type="button" data-danger="" onClick={batchTrash}>
            <Trash2 size={14} />
            Trash
          </button>
          <button type="button" aria-label="Clear selection" onClick={() => setSelectedIds(new Set())}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
