'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ChevronLeft, MoreHorizontal } from 'lucide-react';
import type { UseNotesResult } from '@/src/modules/notes/client/notes/hooks/useNotes';
import type { NoteDocument } from '@/src/modules/notes/client/notes/models/notes.models';
import { useCanvasScene } from '@/src/modules/notes/client/notes/hooks/useCanvasScene';
import { useNotePage } from '@/src/modules/notes/client/notes/hooks/useNotePage';
import { useCanvasPersistence } from '@/src/modules/notes/client/notes/hooks/useCanvasPersistence';
import { NotesSaveStatus } from '@/src/modules/notes/client/notes/components/NotesSaveStatus/NotesSaveStatus';
import { useOnline } from '@/src/modules/notes/client/notes/hooks/useNotesView';
import { FocusPill } from '@/src/modules/notes/client/notes/desktop/FocusPill';
import { isShared, sharingOf, useLiveNote, useSharing } from '@/src/modules/notes/client/sharing/noteSharing';
import { Here, peopleOn } from '@/src/modules/notes/client/sharing/Here';
import styles from './CanvasScreen.module.css';

const Loading = () => <p className={styles.message}>Opening your note...</p>;

const NotesCanvas = dynamic(
  () => import('@/src/modules/notes/client/notes/components/CanvasEditorWrapper'),
  { ssr: false, loading: Loading },
);

const NotesKanban = dynamic(
  () => import('@/src/modules/notes/client/notes/components/KanbanEditorWrapper'),
  { ssr: false, loading: Loading },
);

function TitleField({ title, onSave }: { title: string; onSave: (title: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <button type="button" className={styles.title} aria-label={`Rename ${title}`} onClick={() => setDraft(title)}>
        {title}
      </button>
    );
  }
  return (
    <input
      autoFocus
      className={styles.titleInput}
      data-composite-input=""
      aria-label="Note title"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft.trim() && draft.trim() !== title) onSave(draft.trim());
        setDraft(null);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setDraft(null);
      }}
    />
  );
}

interface CanvasScreenProps {
  notes: UseNotesResult;
  note: NoteDocument;
  onBack: () => void;
  onOptions: () => void;
  onOpenNote: (id: string) => void;
  onOpenTasks: () => void;
}

export function CanvasScreen({ notes, note, onBack, onOptions, onOpenNote, onOpenTasks }: CanvasScreenProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const online = useOnline();
  const shared = isShared(useSharing().notes.get(note.id));
  const isCanvas = note.contentType === 'canvas';
  const canvasId = isCanvas ? note.id : null;

  const {
    incoming,
    changes,
    initialScene,
    loading,
    loadFailed,
    retryLoad,
    canvasState,
    setCanvasState,
    handleSceneChange,
    sceneRef,
    isDirtyRef,
    saveTrigger,
  } = useCanvasScene(canvasId, notes.userId);

  useCanvasPersistence(canvasId, sceneRef, isDirtyRef, setCanvasState, saveTrigger);

  const ownPage = useNotePage(note, notes, onOpenNote);
  const { userId } = notes;
  const live = useLiveNote(userId, note.id);
  const page = useMemo(() => ({
    ...ownPage, people: peopleOn(live),
    onWhere: (tile: string | null, writing: boolean) => { if (userId) sharingOf(userId).at(note.id, tile, writing); },
  }), [ownPage, live, userId, note.id]);

  useEffect(() => {
    document.body.dataset.mobileNav = 'hidden';
    return () => {
      delete document.body.dataset.mobileNav;
    };
  }, []);

  // Phone keyboards cover the page instead of resizing it: fit the editor to what is visible.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const fit = () => {
      const root = rootRef.current;
      if (!root || viewport.scale > 1.01) return;
      root.style.height = `${viewport.height}px`;
      root.style.top = `${viewport.offsetTop}px`;
    };
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, []);

  // The canvas reports its own saves; a board, a blank canvas and offline use the notes status.
  const canvasReports =
    canvasState.status === 'saving' ||
    canvasState.status === 'error' ||
    (canvasState.status === 'saved' && online);
  const notesStatus = notes.syncStatus === 'saved' && !online ? 'offline' : notes.syncStatus;

  return (
    <div ref={rootRef} className={styles.editor}>
      <header className={styles.bar}>
        <button type="button" className={styles.iconButton} aria-label="Back" onClick={onBack}>
          <ChevronLeft size={26} strokeWidth={1.75} />
        </button>
        <div className={styles.heading}>
          <TitleField
            title={note.title || 'Untitled Note'}
            onSave={(title) => notes.actions.patchNote(note.id, { title })}
          />
          <div role="status" className={styles.state}>
            {shared && <span>Shared</span>}
            <NotesSaveStatus state={isCanvas && canvasReports ? canvasState : undefined} syncStatus={notesStatus} />
          </div>
        </div>
        <Here view={live} />
        <FocusPill phone="bar" onOpen={onOpenTasks} />
        <button type="button" className={styles.iconButton} aria-label="Note options" onClick={onOptions}>
          <MoreHorizontal size={22} />
        </button>
      </header>

      <div className={isCanvas ? styles.canvas : styles.board}>
        {!isCanvas ? (
          <NotesKanban noteId={note.id} notes={notes} onOpenNote={onOpenNote} />
        ) : loading ? (
          <Loading />
        ) : loadFailed ? (
          <div className={styles.message} role="alert">
            <p>{canvasState.errorMessage}</p>
            <button type="button" onClick={retryLoad}>
              Try again
            </button>
          </div>
        ) : (
          <NotesCanvas noteId={note.id} initialScene={initialScene} onSceneChange={handleSceneChange} incoming={incoming} changes={changes} forLessons={Boolean(note.capture)} page={page} />
        )}
      </div>
    </div>
  );
}
