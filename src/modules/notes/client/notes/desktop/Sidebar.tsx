'use client';

import { useState, type DragEvent, type MouseEvent, type RefObject } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import {
  Archive,
  ChevronRight,
  Download,
  Files,
  Kanban,
  ListTodo,
  MoreHorizontal,
  PanelLeftClose,
  PenLine,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { isAway, sortItems } from '../adapters/notes.adapter';
import { getLocalWorkspace } from '../../personal-workspace/local/facade';
import type { UseNotesResult } from '../hooks/useNotes';
import type { NotesList, NotesView } from '../hooks/useNotesView';
import type { NoteDocument, NotebookEntity } from '../models/notes.models';
import { matchesQuery, notebookTone } from '../notes.utils';
import { useSharing } from '../../sharing/noteSharing';
import { sharedPath, shownTitle } from '../../../shared/sharing';
import { menuAt, type MenuAt } from './Menu';
import { NotebookMark } from './NotebookMark';
import ui from './ui.module.css';
import styles from './Sidebar.module.css';

const DRAG_TYPE = 'application/x-undone-note';

export const startNoteDrag = (event: DragEvent, noteId: string) => {
  event.dataTransfer.setData(DRAG_TYPE, noteId);
  event.dataTransfer.effectAllowed = 'move';
};

export const NoteIcon = ({ note, size = 16 }: { note: NoteDocument; size?: number }) =>
  note.contentType === 'kanban' ? <Kanban size={size} /> : <PenLine size={size} />;

const COLLECTIONS = [
  { filter: 'favorites', label: 'Favorites', Icon: Star },
  { filter: 'away', label: 'Archive', Icon: Archive },
  { filter: 'archived', label: 'Trash', Icon: Trash2 },
] as const;

interface SidebarProps {
  notes: UseNotesResult;
  view: NotesView;
  searchRef: RefObject<HTMLInputElement | null>;
  tasksOpen: boolean;
  openTasks: number;
  onToggleTasks: () => void;
  onCollapse: () => void;
  onHome: () => void;
  onOpenList: (list: NotesList) => void;
  onOpenNote: (noteId: string) => void;
  onCreate: (at: MenuAt) => void;
  onNoteMenu: (noteId: string, at: MenuAt) => void;
  onNotebookMenu: (notebookId: string, at: MenuAt) => void;
}

export function Sidebar({
  notes,
  view,
  searchRef,
  tasksOpen,
  openTasks,
  onToggleTasks,
  onCollapse,
  onHome,
  onOpenList,
  onOpenNote,
  onCreate,
  onNoteMenu,
  onNotebookMenu,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [dropOn, setDropOn] = useState<string | null>(null);

  const withMe = useSharing().withMe.map((note) => ({ ...note, title: shownTitle(note) }));
  const notebooks = sortItems((notes.state?.notebooks ?? []).filter((item) => !item.archived), 'manual');
  const allNotes = (notes.state?.notes ?? []).filter((note) => !note.archived);
  const listed = notebooks.filter((item) => !item.away);
  const anyAway = [...notebooks, ...allNotes].some((item) => item.away);
  const openedNote = allNotes.find((note) => note.id === view.noteId);
  const activeNotebookId = openedNote?.notebookId ?? view.list?.notebookId ?? null;
  const searching = query.trim() !== '';
  const titles = new Map(notebooks.map((item) => [item.id, item.title]));
  const foundNotes = searching
    ? sortItems(allNotes, 'recentlyEdited').filter((note) => matchesQuery(note, query))
    : [];
  const foundWithMe = searching ? withMe.filter((note) => note.title.toLowerCase().includes(query.trim().toLowerCase())) : withMe;
  const foundNotebooks = searching ? notebooks.filter((item) => matchesQuery(item, query)) : [];

  const openFound = (open: () => void) => () => {
    open();
    setQuery('');
  };

  const noteRow = (note: NoteDocument, detail?: string) => (
    <li
      key={note.id}
      className={styles.row}
      data-active={note.id === view.noteId || undefined}
      draggable
      onDragStart={(event) => startNoteDrag(event, note.id)}
      onContextMenu={(event) => {
        event.preventDefault();
        onNoteMenu(note.id, menuAt(event));
      }}
    >
      <button
        type="button"
        className={styles.open}
        aria-current={note.id === view.noteId ? 'page' : undefined}
        onClick={detail === undefined ? () => onOpenNote(note.id) : openFound(() => onOpenNote(note.id))}
      >
        <NoteIcon note={note} />
        <span className={styles.name}>
          {note.title || 'Untitled Note'}
          {detail && <small>{detail}</small>}
        </span>
      </button>
      <button
        type="button"
        className={styles.more}
        aria-label={`Options for ${note.title || 'Untitled Note'}`}
        onClick={(event) => onNoteMenu(note.id, menuAt(event))}
      >
        <MoreHorizontal size={16} />
      </button>
    </li>
  );

  const sharedList = foundWithMe.length > 0 && (
    <>
      <h3>Shared with me</h3>
      <ul>
        {foundWithMe.map((note) => (
          <li key={note.id} className={styles.row}>
            <Link className={styles.open} href={sharedPath(note.id)}>
              {note.kind === 'kanban' ? <Kanban size={16} /> : <PenLine size={16} />}
              <span className={styles.name}>{note.title}<small>{note.owner.name}</small></span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );

  const notebookRow = (notebook: NotebookEntity) => {
    const active = notebook.id === activeNotebookId;
    const expanded = !searching && (toggled[notebook.id] ?? active);
    const own = sortItems(
      allNotes.filter((note) => note.notebookId === notebook.id && (notebook.away || !isAway(notes.state!, note))),
      'manual',
    );
    const openList = () => onOpenList({ filter: 'notebook', notebookId: notebook.id });
    return (
      <li key={notebook.id}>
        <div
          className={clsx(styles.row, dropOn === notebook.id && styles.drop)}
          data-active={(active && !openedNote) || undefined}
          onContextMenu={(event: MouseEvent) => {
            event.preventDefault();
            onNotebookMenu(notebook.id, menuAt(event));
          }}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
            event.preventDefault();
            setDropOn(notebook.id);
          }}
          onDragLeave={() => setDropOn(null)}
          onDrop={(event) => {
            setDropOn(null);
            const noteId = event.dataTransfer.getData(DRAG_TYPE);
            const note = allNotes.find((item) => item.id === noteId);
            if (note && note.notebookId !== notebook.id) notes.actions.moveNote(noteId, notebook.id);
          }}
        >
          {!searching && (
            <button
              type="button"
              className={styles.chevron}
              aria-label={`${expanded ? 'Hide' : 'Show'} notes in ${notebook.title}`}
              aria-expanded={expanded}
              onClick={() => setToggled({ ...toggled, [notebook.id]: !expanded })}
            >
              <ChevronRight size={14} />
            </button>
          )}
          <button
            type="button"
            className={styles.open}
            aria-current={active && !openedNote ? 'page' : undefined}
            onClick={searching ? openFound(openList) : openList}
          >
            <NotebookMark tone={notebookTone(notebook.color)} icon={notebook.icon} />
            <span className={styles.name}>{notebook.title}</span>
          </button>
          <button
            type="button"
            className={styles.more}
            aria-label={`Options for ${notebook.title}`}
            onClick={(event) => onNotebookMenu(notebook.id, menuAt(event))}
          >
            <MoreHorizontal size={16} />
          </button>
        </div>
        {expanded && own.length > 0 && <ul className={styles.children}>{own.map((note) => noteRow(note))}</ul>}
      </li>
    );
  };

  const home = !view.list && !view.noteId;

  return (
    <nav className={styles.sidebar} aria-label="Notes">
      <header className={styles.head}>
        <h2>Notes</h2>
        <button
          type="button"
          className={ui.iconButton}
          aria-label="Create"
          title="Create"
          onClick={(event) => onCreate(menuAt(event))}
        >
          <Plus size={19} />
        </button>
        <button type="button" className={ui.iconButton} aria-label="Hide sidebar" title="Hide sidebar  [" onClick={onCollapse}>
          <PanelLeftClose size={18} />
        </button>
      </header>

      <div className={styles.search}>
        <Search size={16} aria-hidden="true" />
        <input
          ref={searchRef}
          data-composite-input=""
          aria-label="Search notes"
          placeholder="Search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setQuery('');
              event.currentTarget.blur();
            }
            if (event.key === 'Enter' && foundNotes[0]) openFound(() => onOpenNote(foundNotes[0].id))();
          }}
        />
        {searching ? (
          <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
            <X size={15} />
          </button>
        ) : (
          <kbd>/</kbd>
        )}
      </div>

      <div className={styles.scroll}>
        {searching ? (
          <>
            {foundNotes.length > 0 && (
              <ul>{foundNotes.map((note) => noteRow(note, titles.get(note.notebookId) ?? ''))}</ul>
            )}
            {foundNotebooks.length > 0 && (
              <>
                <h3>Notebooks</h3>
                <ul>{foundNotebooks.map(notebookRow)}</ul>
              </>
            )}
            {sharedList}
            {!foundNotes.length && !foundNotebooks.length && !foundWithMe.length && (
              <p className={styles.none}>Nothing matches “{query.trim()}”.</p>
            )}
          </>
        ) : (
          <>
            <ul>
              <li className={styles.row} data-active={home || undefined}>
                <button type="button" className={styles.open} aria-current={home ? 'page' : undefined} onClick={onHome}>
                  <Files size={17} />
                  <span className={styles.name}>All notes</span>
                </button>
              </li>
              {COLLECTIONS.filter(({ filter }) => filter !== 'away' || anyAway || view.list?.filter === 'away').map(({ filter, label, Icon }) => {
                const active = !view.noteId && view.list?.filter === filter;
                return (
                  <li key={filter} className={styles.row} data-active={active || undefined}>
                    <button
                      type="button"
                      className={styles.open}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => onOpenList({ filter, notebookId: null })}
                    >
                      <Icon size={17} />
                      <span className={styles.name}>{label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {listed.length > 0 && (
              <>
                <h3>Notebooks</h3>
                <ul>{listed.map(notebookRow)}</ul>
              </>
            )}
            {sharedList}
          </>
        )}
      </div>

      <div className={styles.footerBar}>
        <button type="button" className={styles.tasks} aria-pressed={tasksOpen} onClick={onToggleTasks}>
          <ListTodo size={18} />
          Tasks
          {openTasks > 0 && <span>{openTasks}</span>}
        </button>
        <button
          type="button"
          className={styles.backupBtn}
          title="Download offline workspace backup (.json)"
          aria-label="Download backup"
          onClick={async () => {
            try {
              const bundle = await getLocalWorkspace(notes.userId || 'local-user').exportRecoveryBundle();
              const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `undone-notes-backup-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
              notes.setToast('Backup downloaded.');
            } catch {
              notes.setToast('Could not create backup.');
            }
          }}
        >
          <Download size={16} />
        </button>
      </div>
    </nav>
  );
}
