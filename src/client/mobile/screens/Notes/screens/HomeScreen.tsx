'use client';

import { useState } from 'react';
import { Archive, CloudAlert, CloudCheck, CloudOff, CloudUpload, ListTodo, Plus, Star, Trash2 } from 'lucide-react';
import type { NotesSyncStatus, UseNotesResult } from '@/src/modules/notes/client/notes/hooks/useNotes';
import { WorkspaceSyncControl } from '@/src/modules/notes/client/notes/components/WorkspaceSyncControl';
import { NotesFromBefore } from '@/src/modules/notes/client/notes/components/NotesFromBefore/NotesFromBefore';
import { isAway, sortItems } from '@/src/modules/notes/client/notes/adapters/notes.adapter';
import { CreateSheet, type CreateKind } from '../components/CreateSheet';
import { NotePreview } from '@/src/modules/notes/client/notes/components/NotePreview/NotePreview';
import { NotebookRow, NoteRow, WithMeRow } from '../components/Rows';
import { useSharing } from '@/src/modules/notes/client/sharing/noteSharing';
import { shownTitle } from '@/src/modules/notes/shared/sharing';
import { SearchField } from '../components/SearchField';
import { useCanvasPreview, useOnline, type NotesList } from '@/src/modules/notes/client/notes/hooks/useNotesView';
import { matchesQuery, timeAgo } from '@/src/modules/notes/client/notes/notes.utils';
import styles from '../NotesMobile.module.css';

const STATUS = {
  saved: { label: 'Saved', Icon: CloudCheck },
  saving: { label: 'Saving', Icon: CloudUpload },
  offline: { label: 'Offline', Icon: CloudOff },
  error: { label: 'Not saved', Icon: CloudAlert },
};

function SaveState({ syncStatus }: { syncStatus: NotesSyncStatus }) {
  const online = useOnline();
  const key = syncStatus === 'saved' && !online ? 'offline' : syncStatus;
  const { label, Icon } = STATUS[key];
  return (
    <div className={styles.saveState} data-state={key} role="status">
      <Icon size={26} strokeWidth={1.5} aria-hidden="true" />
      {label}
    </div>
  );
}

const COLLECTIONS = [
  { filter: 'favorites', label: 'Favorites', Icon: Star },
  { filter: 'away', label: 'Archive', Icon: Archive },
  { filter: 'archived', label: 'Trash', Icon: Trash2 },
] as const;

interface HomeScreenProps {
  notes: UseNotesResult;
  /** False while a note covers this screen. */
  active: boolean;
  onOpenList: (list: NotesList) => void;
  onOpenTasks: () => void;
  onOpenNote: (noteId: string) => void;
  onNoteOptions: (noteId: string) => void;
  onCreate: (kind: CreateKind, notebookId?: string) => void;
}

export function HomeScreen({ notes, active, onOpenList, onOpenTasks, onOpenNote, onNoteOptions, onCreate }: HomeScreenProps) {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const allNotes = (notes.state?.notes ?? []).filter((note) => !note.archived);
  const notebooks = sortItems(notes.state?.notebooks ?? [], notes.state?.notebookSort ?? 'manual').filter(
    (notebook) => !notebook.archived,
  );
  const titles = new Map(notebooks.map((notebook) => [notebook.id, notebook.title]));
  const recentNotes = sortItems(allNotes, 'recentlyEdited');
  const recent = recentNotes.find((note) => !isAway(notes.state!, note));
  const anyAway = [...notebooks, ...allNotes].some((item) => item.away);
  const preview = useCanvasPreview(recent, active, notes.userId);

  const searching = query.trim() !== '';
  const foundNotes = searching ? recentNotes.filter((note) => matchesQuery(note, query)) : [];
  const foundNotebooks = searching ? notebooks.filter((notebook) => matchesQuery(notebook, query)) : notebooks.filter((notebook) => !notebook.away);
  const withMe = useSharing().withMe.filter((note) => !searching || shownTitle(note).toLowerCase().includes(query.trim().toLowerCase()));
  const targetNotebook = notebooks.find((notebook) => notebook.id === recent?.notebookId) ?? notebooks[0];

  const notebookList = foundNotebooks.length > 0 && (
    <section className={styles.section}>
      <h2>Notebooks</h2>
      <ul className={styles.list}>
        {foundNotebooks.map((notebook) => (
          <NotebookRow
            key={notebook.id}
            notebook={notebook}
            noteCount={allNotes.filter((note) => note.notebookId === notebook.id).length}
            onOpen={() => onOpenList({ filter: 'notebook', notebookId: notebook.id })}
          />
        ))}
      </ul>
    </section>
  );

  const sharedList = withMe.length > 0 && (
    <section className={styles.section}>
      <h2>Shared with me</h2>
      <ul className={styles.list}>{withMe.map((note) => <WithMeRow key={note.id} note={note} />)}</ul>
    </section>
  );

  return (
    <>
      <div className={styles.scroll}>
        <header className={styles.brandRow}>
          <span className={styles.wordmark}>Undone</span>
          <div className={styles.headState}>
            <SaveState syncStatus={notes.syncStatus} />
            {/* Mounted for the whole visit: it also runs the GitHub sync while a note is open. */}
            {notes.sessionReady !== false && !notes.guest && (
              <WorkspaceSyncControl userId={notes.userId} isSavingLocal={notes.syncStatus === 'saving'} />
            )}
          </div>
        </header>
        <h1 className={styles.pageTitle}>Notes</h1>
        <SearchField value={query} onChange={setQuery} placeholder="Search notes" />

        {searching ? (
          <>
            {foundNotes.length > 0 && (
              <section className={styles.section}>
                <h2>Notes</h2>
                <ul className={styles.list}>
                  {foundNotes.map((note) => (
                    <NoteRow
                      key={note.id}
                      note={note}
                      notebookTitle={titles.get(note.notebookId)}
                      onOpen={() => onOpenNote(note.id)}
                      onMore={() => onNoteOptions(note.id)}
                    />
                  ))}
                </ul>
              </section>
            )}
            {notebookList}
            {sharedList}
            {!foundNotes.length && !foundNotebooks.length && !withMe.length && (
              <div className={styles.empty}>
                <h2>Nothing found</h2>
                <p>No note or notebook matches &quot;{query.trim()}&quot;.</p>
              </div>
            )}
          </>
        ) : (
          <>
            <div className={styles.collections}>
              <button type="button" onClick={onOpenTasks}>
                <ListTodo size={24} strokeWidth={1.75} aria-hidden="true" />
                Tasks
              </button>
              {COLLECTIONS.filter(({ filter }) => filter !== 'away' || anyAway).map(({ filter, label, Icon }) => (
                <button key={filter} type="button" onClick={() => onOpenList({ filter, notebookId: null })}>
                  <Icon size={24} strokeWidth={1.75} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
            <NotesFromBefore notes={notes} />
            {recent && (
              <section className={styles.section}>
                <h2>Continue writing</h2>
                <button type="button" className={styles.continueCard} onClick={() => onOpenNote(recent.id)}>
                  <NotePreview note={recent} elements={preview.elements} />
                  <span className={styles.continueText}>
                    <span className={styles.continueTitle}>{recent.title || 'Untitled Note'}</span>
                    <span>
                      Edited {timeAgo(preview.savedAt > recent.updatedAt ? preview.savedAt : recent.updatedAt)}
                    </span>
                  </span>
                </button>
              </section>
            )}
            {notebookList || (
              <div className={styles.empty}>
                <h2>A place for your notes</h2>
                <p>Make a notebook, then write, sketch or plan inside it.</p>
                <button type="button" className={styles.primary} onClick={() => onCreate('notebook')}>
                  Create a notebook
                </button>
              </div>
            )}
            {sharedList}
          </>
        )}
      </div>

      <button type="button" className={styles.fab} aria-label="Create" onClick={() => setCreating(true)}>
        <Plus size={28} strokeWidth={1.75} />
      </button>
      {creating && (
        <CreateSheet
          withNotebook
          notebookTitle={targetNotebook?.title}
          onCreate={(kind) => onCreate(kind, targetNotebook?.id)}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
