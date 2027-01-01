'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { flushSync } from 'react-dom';
import { PanelLeftOpen, Share2 } from 'lucide-react';
import { surfaceTokens } from '@undone/notes-board/surfaces';
import { useUnifiedTasks } from '@/src/client/hooks/useUnifiedTasks';
import { CanvasSwitcher } from './components/NotesComponents';
import { WorkspaceSyncControl } from './components/WorkspaceSyncControl';
import { sortItems } from './adapters/notes.adapter';
import { ConfirmDialog, NameDialog } from './desktop/Dialogs';
import { CreateMenu, NotebookMenu, NoteMenu } from './desktop/ItemMenu';
import { FocusPill } from './desktop/FocusPill';
import { Library } from './desktop/Library';
import type { MenuAt } from './desktop/Menu';
import { Sidebar } from './desktop/Sidebar';
import { TasksPanel } from './desktop/TasksPanel';

const ShareDialog = dynamic(() => import('./components/ShareDialog').then((m) => m.ShareDialog), { ssr: false });
const NotebookStyleDialog = dynamic(
  () => import('./desktop/NotebookStyleDialog').then((m) => m.NotebookStyleDialog),
  { ssr: false },
);
const CaptureSettingsDialog = dynamic(
  () => import('../../shared/capture/CaptureSettingsDialog').then((m) => m.CaptureSettingsDialog),
  { ssr: false },
);
import { tidyUp, useArranged } from './hooks/useArranged';
import { useCanvasPersistence } from './hooks/useCanvasPersistence';
import { useCanvasScene } from './hooks/useCanvasScene';
import { useNotePage } from './hooks/useNotePage';
import { useTaskLife } from './tasks/useTaskLife';
import type { UseNotesResult } from './hooks/useNotes';
import { isShared, sharingOf, useLiveNote, useSharing } from '../sharing/noteSharing';
import { Here, peopleOn } from '../sharing/Here';
import { useNotesKeyboardShortcuts } from './hooks/useNotesKeyboardShortcuts';
import { useCreateItem, useNotesView, type NotesList } from './hooks/useNotesView';
import type { NoteDocument } from './models/notes.models';

import ui from './desktop/ui.module.css';
import styles from './Notes.module.css';

const EditorLoading = () => <div className={styles.loadingScene}>Opening…</div>;

// The editors pull in large libraries, so they load only when a note is opened.
const NotesCanvas = dynamic(() => import('./components/CanvasEditorWrapper'), { ssr: false, loading: EditorLoading });
const NotesKanban = dynamic(() => import('./components/KanbanEditorWrapper'), { ssr: false, loading: EditorLoading });

const SIDEBAR_KEY = 'undone_notes_sidebar';
const readSidebar = () => window.localStorage.getItem(SIDEBAR_KEY) !== 'closed';
const onStorage = (onChange: () => void) => {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
};
const toggleSidebar = () => {
  window.localStorage.setItem(SIDEBAR_KEY, readSidebar() ? 'closed' : 'open');
  window.dispatchEvent(new StorageEvent('storage')); // The browser only tells other tabs.
};

type OpenMenu = { kind: 'create' | 'note' | 'notebook'; id: string | null; at: MenuAt };
type OpenDialog = { kind: 'rename' | 'new' | 'delete'; item: 'note' | 'notebook'; id: string };

export function NotesDesktop({ model: notes }: { model: UseNotesResult }) {
  const { state, actions } = notes;
  const { view, open, back } = useNotesView();
  const { tasks } = useUnifiedTasks();
  const searchRef = useRef<HTMLInputElement>(null);
  const sidebarOpen = useSyncExternalStore(onStorage, readSidebar, () => true);
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [organising, setOrganising] = useState<string | null>(null);
  const [styleNotebookId, setStyleNotebookId] = useState<string | null>(null);
  const arranged = useArranged();
  const [trashed, setTrashed] = useState<NoteDocument | null>(null);

  const findNote = (id: string | null | undefined) => state?.notes.find((note) => note.id === id);
  const findNotebook = (id: string | null | undefined) => state?.notebooks.find((item) => item.id === id);
  const note = findNote(view.noteId);
  const notebook = findNotebook(note?.notebookId);
  const listNotebook = findNotebook(view.list?.notebookId);
  const listGone = view.list?.filter === 'notebook' && (!listNotebook || listNotebook.archived);
  const list = listGone ? null : view.list;
  const isCanvas = note?.contentType === 'canvas';

  const openNote = useCallback(
    (noteId: string) => {
      actions.selectNote(noteId);
      open({ ...view, noteId });
    },
    [actions, open, view],
  );
  const openList = useCallback(
    (next: NotesList) => {
      if (next.notebookId) actions.selectNotebook(next.notebookId);
      open({ list: next, noteId: null });
    },
    [actions, open],
  );

  const createItem = useCreateItem(
    notes,
    useCallback(
      (kind, id) => {
        if (kind === 'note') {
          openNote(id);
          return;
        }
        openList({ filter: 'notebook', notebookId: id });
        setDialog({ kind: 'new', item: 'notebook', id });
      },
      [openList, openNote],
    ),
  );
  /** New notes go in the notebook on screen, else the one edited last. */
  const homeNotebookId = () => {
    const live = (state?.notebooks ?? []).filter((item) => !item.archived);
    const recent = sortItems((state?.notes ?? []).filter((item) => !item.archived), 'recentlyEdited')[0];
    const wanted = [notebook?.id, list?.notebookId, recent?.notebookId];
    return wanted.find((id) => live.some((item) => item.id === id)) ?? live[0]?.id;
  };
  const create = (kind: 'canvas' | 'kanban' | 'notebook', notebookId?: string) =>
    createItem(kind, notebookId ?? homeNotebookId());

  // The open note or notebook was deleted, here or in another tab: step out of it.
  const wasShownRef = useRef(false);
  const isOpen = Boolean(view.noteId || view.list);
  const isShown = Boolean(view.noteId ? note : list);
  useEffect(() => {
    if (isOpen && !isShown && wasShownRef.current) back();
    wasShownRef.current = isShown;
  }, [isOpen, isShown, back]);

  const trash = (item: NoteDocument) => {
    actions.patchNote(item.id, { archived: true });
    setTrashed(item);
    if (view.noteId === item.id) back();
  };
  useEffect(() => {
    if (!trashed) return;
    const timer = setTimeout(() => setTrashed(null), 5000);
    return () => clearTimeout(timer);
  }, [trashed]);

  useNotesKeyboardShortcuts({
    ownKeys: isCanvas || note?.contentType === 'kanban',
    onNewNote: () => create('canvas'),
    onNewNotebook: () => create('notebook'),
    onShare: () => note && !note.archived && setSharing(note.id),
    onToggleSidebar: toggleSidebar,
    onSearch: () => {
      if (!sidebarOpen) flushSync(toggleSidebar);
      searchRef.current?.focus();
    },
  });

  const canvasId = isCanvas ? note.id : null;
  const canvas = useCanvasScene(canvasId, notes.userId);
  useCanvasPersistence(canvasId, canvas.sceneRef, canvas.isDirtyRef, canvas.setCanvasState, canvas.saveTrigger);

  const userId = notes.userId;
  const live = useLiveNote(userId, note && !note.archived ? note.id : null);
  const noteIsShared = isShared(useSharing().notes.get(note?.id ?? ''));
  const shareable = note && !note.archived ? note.id : null;
  const openNotebookStyle = useCallback(() => {
    if (notebook) setStyleNotebookId(notebook.id);
  }, [notebook]);
  const ownPage = useNotePage(note, notes, openNote, toolbar, openNotebookStyle);
  const page = useMemo(
    () => (shareable ? {
      ...ownPage, share: { on: noteIsShared, open: () => setSharing(shareable) }, people: peopleOn(live),
      onWhere: (tile: string | null, writing: boolean) => { if (userId) sharingOf(userId).at(shareable, tile, writing); },
    } : ownPage),
    [ownPage, shareable, noteIsShared, live, userId],
  );
  useTaskLife(notes.userId);

  const openMenu = (kind: OpenMenu['kind']) => (id: string, at: MenuAt) => setMenu({ kind, id, at });
  const closeMenu = () => setMenu(null);
  const menuNote = menu?.kind === 'note' ? findNote(menu.id) : undefined;
  const menuNotebook = menu?.kind === 'notebook' ? findNotebook(menu.id) : undefined;
  const dialogNote = dialog?.item === 'note' ? findNote(dialog.id) : undefined;
  const dialogNotebook = dialog?.item === 'notebook' ? findNotebook(dialog.id) : undefined;
  const dialogItem = dialogNote ?? dialogNotebook;
  const sharedNote = findNote(sharing);
  const styleNotebook = findNotebook(styleNotebookId);
  const boardSurface = note?.contentType === 'kanban' ? surfaceTokens(note.kanbanBoard?.background) : null;
  const workspaceStyle = boardSurface
    ? ({
        '--bar-bg': boardSurface.bg,
        '--bar-ink': boardSurface.ink,
        '--bar-soft': boardSurface.soft,
        '--note-pill-bg': boardSurface.pillBg,
        '--note-pill-ink': boardSurface.pillInk,
        '--note-pill-shadow': boardSurface.pillShadow,
      } as React.CSSProperties)
    : undefined;
  const toast = trashed ? 'Moved to trash.' : arranged.text || notes.toast;
  const undo = trashed
    ? () => {
        actions.patchNote(trashed.id, { archived: false });
        setTrashed(null);
      }
    : arranged.text
      ? arranged.undo
      : toast.includes('Undo')
        ? notes.undo
        : null;

  return (
    <main className={styles.notes}>
      {sidebarOpen && (
        <Sidebar
          notes={notes}
          view={{ list, noteId: note?.id ?? null }}
          searchRef={searchRef}
          tasksOpen={tasksOpen}
          openTasks={tasks.filter((task) => task.status === 'pending').length}
          onToggleTasks={() => setTasksOpen(!tasksOpen)}
          onCollapse={toggleSidebar}
          onHome={() => open({ list: null, noteId: null })}
          onOpenList={openList}
          onOpenNote={openNote}
          onCreate={(at) => setMenu({ kind: 'create', id: null, at })}
          onNoteMenu={openMenu('note')}
          onNotebookMenu={openMenu('notebook')}
        />
      )}

      <section className={styles.workspace} data-notes-workspace="" style={workspaceStyle}>
        <header className={styles.topbar} data-over-library={!note || undefined}>
          {!sidebarOpen && (
            <button
              type="button"
              className={ui.iconButton}
              aria-label="Show sidebar"
              title="Show sidebar  ["
              onClick={toggleSidebar}
            >
              <PanelLeftOpen size={18} />
            </button>
          )}
          <div className={styles.crumb}>
            {note && (
              <>
                <button
                  type="button"
                  className={styles.crumbNotebook}
                  onClick={() =>
                    notebook && !notebook.archived
                      ? openList({ filter: 'notebook', notebookId: notebook.id })
                      : open({ list: null, noteId: null })
                  }
                >
                  {notebook?.title ?? 'All notes'}
                </button>
                <span className={styles.crumbSeparator}>/</span>
                <CanvasSwitcher
                  open={switcherOpen}
                  onToggle={() => setSwitcherOpen(!switcherOpen)}
                  onClose={() => setSwitcherOpen(false)}
                  notes={(state?.notes ?? []).filter(
                    (item) => item.notebookId === note.notebookId && !item.archived,
                  )}
                  selectedId={note.id}
                  onSelect={(id) => {
                    setSwitcherOpen(false);
                    openNote(id);
                  }}
                  title={note.title}
                  onTitleChange={(title) => actions.patchNote(note.id, { title })}
                />
              </>
            )}
          </div>
          <div className={styles.actions} data-dock={note ? '' : undefined}>
            <Here view={live} />
            <FocusPill onOpen={() => setTasksOpen(true)} />
            {/* The open page puts Find, Share and the rest here. */}
            <div ref={setToolbar} className={styles.pageTools} />
            {/* Mounted for the whole visit: it also runs the GitHub sync. */}
            {notes.sessionReady !== false && !notes.guest && (
              <WorkspaceSyncControl
                userId={notes.userId}
                local={isCanvas && ['saving', 'error'].includes(canvas.canvasState.status) ? (canvas.canvasState.status as 'saving' | 'error') : notes.syncStatus}
              />
            )}
            {note?.archived && (
              <button
                type="button"
                className={styles.restore}
                onClick={() => actions.patchNote(note.id, { archived: false })}
              >
                Restore from trash
              </button>
            )}
            {/* A page of tiles has this in its own tools. Everything else about a note is in the sidebar. */}
            {note && !note.archived && (
              <button
                type="button"
                data-share=""
                className={noteIsShared ? styles.shared : ui.iconButton}
                aria-label={noteIsShared ? 'Shared. Change who reads this note' : 'Share note'}
                title={noteIsShared ? 'Others can read this note' : 'Share'}
                onClick={() => setSharing(note.id)}
              >
                <Share2 size={17} />
                {noteIsShared && 'Shared'}
              </button>
            )}
          </div>
        </header>

        <div className={styles.content}>
          {!note ? (
            <Library
              notes={notes}
              list={list}
              onOpenList={openList}
              onOpenNote={openNote}
              onNoteMenu={openMenu('note')}
              onNotebookMenu={openMenu('notebook')}
              onNotebookStyle={(id) => setStyleNotebookId(id)}
              onCreateMenu={(at) => setMenu({ kind: 'create', id: null, at })}
              onCreate={create}
            />
          ) : note.contentType === 'kanban' ? (
            <NotesKanban
              key={note.id}
              noteId={note.id}
              notes={notes}
              onOpenNote={openNote}
              onOpenNotebookStyle={openNotebookStyle}
            />
          ) : canvas.loadFailed ? (
            <div className={styles.loadingScene} role="alert">
              <p>{canvas.canvasState.errorMessage ?? 'This note could not be opened.'}</p>
              <button type="button" className={ui.quiet} onClick={canvas.retryLoad}>
                Try again
              </button>
            </div>
          ) : canvas.loading || !canvas.initialScene ? (
            <EditorLoading />
          ) : (
            <NotesCanvas
              key={note.id}
              noteId={note.id}
              initialScene={canvas.initialScene}
              onSceneChange={canvas.handleSceneChange}
              incoming={canvas.incoming}
              changes={canvas.changes}
              forLessons={Boolean(note.capture)}
              page={page}
            />
          )}
        </div>
      </section>

      {tasksOpen && <TasksPanel onOpenNote={openNote} onClose={() => setTasksOpen(false)} />}

      {menu?.kind === 'create' && <CreateMenu at={menu.at} onClose={closeMenu} onCreate={(kind) => create(kind)} />}
      {menu && menuNote && (
        <NoteMenu
          at={menu.at}
          note={menuNote}
          notebooks={state?.notebooks ?? []}
          actions={actions}
          onClose={closeMenu}
          onRename={() => setDialog({ kind: 'rename', item: 'note', id: menuNote.id })}
          onShare={() => setSharing(menuNote.id)}
          onTidy={menuNote.capture && notes.userId ? () => void tidyUp(notes.userId!, menuNote.id, arranged.show) : undefined}
          onTrash={() => trash(menuNote)}
          onDelete={() => setDialog({ kind: 'delete', item: 'note', id: menuNote.id })}
        />
      )}
      {menu && menuNotebook && (
        <NotebookMenu
          at={menu.at}
          notebook={menuNotebook}
          actions={actions}
          onClose={closeMenu}
          onCreate={(kind) => create(kind, menuNotebook.id)}
          onRename={() => setDialog({ kind: 'rename', item: 'notebook', id: menuNotebook.id })}
          onStyleRules={() => setStyleNotebookId(menuNotebook.id)}
          onSettings={menuNotebook.capture && notes.userId ? () => setOrganising(menuNotebook.id) : undefined}
          onTrash={() => {
            actions.archiveNotebook(menuNotebook.id, true);
            if (note?.notebookId === menuNotebook.id) open({ list: null, noteId: null });
          }}
          onDelete={() => setDialog({ kind: 'delete', item: 'notebook', id: menuNotebook.id })}
        />
      )}

      {dialog && dialogItem && dialog.kind !== 'delete' && (
        <NameDialog
          title={dialog.kind === 'new' ? 'Name your notebook' : dialogNote ? 'Rename note' : 'Name and color'}
          label={dialogNote ? 'Note title' : 'Notebook title'}
          value={dialogItem.title}
          color={dialogNotebook?.color}
          onSave={(title, color) =>
            dialogNote
              ? actions.patchNote(dialogItem.id, { title })
              : actions.patchNotebook(dialogItem.id, { title, color })
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete' && dialogItem && (
        <ConfirmDialog
          title={`Delete “${dialogItem.title || 'Untitled Note'}”?`}
          text={dialogNote ? 'This note will be deleted.' : 'This notebook and every note in it will be deleted.'}
          action="Delete"
          onConfirm={() => {
            setTrashed(null); // Its Undo would hide the one for this delete.
            if (dialogNote) actions.deleteNote(dialogItem.id, true);
            else actions.deleteNotebook(dialogItem.id, true);
          }}
          onClose={() => setDialog(null)}
        />
      )}

      {organising && notes.userId && (
        <CaptureSettingsDialog
          userId={notes.userId}
          notebookId={organising}
          onSaved={(undo) => arranged.show('Settings saved.', undo)}
          onFailed={arranged.show}
          onClose={() => setOrganising(null)}
        />
      )}

      {sharedNote && (
        <ShareDialog
          note={sharedNote}
          userId={notes.userId}
          showTextExports={!note || sharedNote.id !== note.id}
          onMessage={notes.setToast}
          onClose={() => setSharing(null)}
        />
      )}

      {styleNotebook && (
        <NotebookStyleDialog
          notebookTitle={styleNotebook.title}
          initial={styleNotebook.noteStyle}
          onSave={(noteStyle) => actions.patchNotebook(styleNotebook.id, { noteStyle })}
          onClose={() => setStyleNotebookId(null)}
        />
      )}

      {toast && (
        <div className={ui.toast} role="status">
          {toast.replace(' Undo available.', '')}
          {undo && (
            <button type="button" onClick={undo}>
              Undo
            </button>
          )}
        </div>
      )}
    </main>
  );
}
