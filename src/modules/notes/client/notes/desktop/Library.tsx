'use client';

import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Plus, Star } from 'lucide-react';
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

const EMPTY = {
  notebook: ['Nothing here yet', 'Start a note or a board for this notebook.'],
  favorites: ['No favorites yet', 'Right-click a note or notebook to add it here.'],
  archived: ['Trash is empty', 'Notes you move to trash wait here until you restore or delete them.'],
  away: ['Archive is empty', 'Put notes you are finished with here. Search still finds them.'],
};

interface NoteCardProps {
  note: NoteDocument;
  notebookTitle?: string;
  userId: string | null;
  wide?: boolean;
  onOpen: () => void;
  onMenu: (at: MenuAt) => void;
}

function NoteCard({ note, notebookTitle, userId, wide = false, onOpen, onMenu }: NoteCardProps) {
  const ref = useRef<HTMLLIElement>(null);
  const [seen, setSeen] = useState(false);
  const preview = useCanvasPreview(note, seen, userId);
  const shared = isShared(useSharing().notes.get(note.id));

  // A drawing is read only once its card is near the screen.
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

  return (
    <li
      ref={ref}
      className={styles.card}
      data-wide={wide || undefined}
      draggable={!note.archived}
      onDragStart={(event) => startNoteDrag(event, note.id)}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(menuAt(event));
      }}
    >
      <button type="button" className={styles.openCard} onClick={onOpen}>
        <NotePreview note={note} elements={preview.elements} className={styles.paper} />
        <span className={styles.cardText}>
          <span className={styles.cardTitle}>
            {note.title || 'Untitled Note'}
            {note.favorite && <Star size={13} fill="currentColor" aria-label="Favorite" />}
          </span>
          <span className={styles.cardMeta}>{[notebookTitle, edited, shared && 'Shared'].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
      <button
        type="button"
        className={styles.cardMore}
        aria-label={`Options for ${note.title || 'Untitled Note'}`}
        onClick={(event) => onMenu(menuAt(event))}
      >
        <MoreHorizontal size={17} />
      </button>
    </li>
  );
}

interface LibraryProps {
  notes: UseNotesResult;
  /** The open notebook or collection. Null is the start page with every note. */
  list: NotesList | null;
  onOpenList: (list: NotesList) => void;
  onOpenNote: (noteId: string) => void;
  onNoteMenu: (noteId: string, at: MenuAt) => void;
  onNotebookMenu: (notebookId: string, at: MenuAt) => void;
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
  onCreateMenu,
  onCreate,
}: LibraryProps) {
  const { state } = notes;
  if (!state) return null;

  const filter = list?.filter ?? 'all';
  const notebook = state.notebooks.find((item) => item.id === list?.notebookId);
  const titles = new Map(state.notebooks.map((item) => [item.id, item.title]));
  const belongs = (item: NoteDocument | NotebookEntity) =>
    filter === 'notebook'
      ? 'notebookId' in item && item.notebookId === list?.notebookId && !item.archived
      : matchesFilter({ ...state, filter }, item);

  const shown = sortForList(state.notes.filter(belongs), notebook);
  const shownNotebooks = list ? state.notebooks.filter(belongs) : [];
  const total = shown.length + shownNotebooks.length;
  const title = notebook ? notebook.title : filter === 'archived' ? 'Trash' : filterLabels[filter as 'all'];
  const canCreate = filter === 'all' || filter === 'notebook';
  const [recent, rest] = list || shown.length < 3 ? [null, shown] : [shown[0], shown.slice(1)];

  const card = (note: NoteDocument, wide = false) => (
    <NoteCard
      key={note.id}
      note={note}
      wide={wide}
      userId={notes.userId}
      notebookTitle={notebook ? undefined : titles.get(note.notebookId)}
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

  return (
    <div className={styles.library}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <div>
            <h1>{title}</h1>
            <p>{countLabel(total, shownNotebooks.length ? 'item' : 'note')}</p>
          </div>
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
            <button type="button" className={ui.primary} onClick={(event) => onCreateMenu(menuAt(event))}>
              <Plus size={17} />
              New
            </button>
          )}
        </header>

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

        {rest.length > 0 && <ul className={styles.grid}>{rest.map((note) => card(note))}</ul>}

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
    </div>
  );
}
