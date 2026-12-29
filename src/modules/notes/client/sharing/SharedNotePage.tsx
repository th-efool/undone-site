'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useToast } from '@/src/client/hooks/useToast';
import { StatusPage } from '@/src/client/components/global/StatusPage/StatusPage';
import { Face } from '@/src/modules/social/shared/face/Face';
import { shownTitle, type SharedHead, type SharedNoteView } from '@/src/modules/notes/shared/sharing';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { toBoard } from '../notes/adapters/kanban.adapter';
import { ShareError, pictureUrl, shareApi } from './api';
import { saveCopy, withPictures } from './copy';
import { httpCollabTransport } from './httpCollabTransport';
import styles from './SharedNotePage.module.css';

const Opening = () => <p className={styles.opening} role="status">Opening…</p>;
const NotesCanvas = dynamic(() => import('../notes/components/CanvasEditorWrapper'), { ssr: false, loading: Opening });
const NotesKanban = dynamic(() => import('../notes/components/KanbanEditorWrapper'), { ssr: false, loading: Opening });
const nothing = () => undefined;

/** Somebody's note as it is right now. */
export function SharedNotePage({ head, me }: { head: SharedHead; me: { id: string; guest: boolean } | null }) {
  const [liveCollab, setLiveCollab] = useState(false);
  const { data, error } = useQuery({
    queryKey: ['shared-note', head.id, me?.id], queryFn: () => shareApi.read(head.id), staleTime: 0, refetchOnWindowFocus: true,
    retry: (count, failure) => count < 2 && !(failure instanceof ShareError && failure.status === 404),
  });
  const { owner } = data ?? head;
  const canCollab = Boolean(me && !me.guest && (data ? !('cards' in data) : head.kind === 'canvas'));
  if (error instanceof ShareError && error.status === 404) return <StatusPage title="This note isn’t shared any more" message={`Only ${owner.name} can share it again.`} action={<Link href="/notes">Your notes</Link>} />;
  return (
    <main className={styles.page}>
      <header className={styles.bar}>
        <h1>{shownTitle(data ?? head)}</h1>
        <Link className={styles.owner} href={`/u/${encodeURIComponent(owner.username ?? owner.id)}`}><Face person={owner} />{owner.name}</Link>
        {canCollab && (
          <button type="button" className={styles.collab} aria-pressed={liveCollab} onClick={() => setLiveCollab((v) => !v)}>
            {liveCollab ? 'Live collab: On' : 'Live collab'}
          </button>
        )}
        {head.mine ? <OpenOwn noteId={head.noteId!} userId={me!.id} /> : <Save note={data} me={me} />}
      </header>
      <div className={styles.note}>
        {data ? <Note key={data.version} note={data} me={me} liveCollab={liveCollab && canCollab} /> : error ? <p className={styles.opening} role="alert">{error.message}</p> : <Opening />}
      </div>
    </main>
  );
}

function Note({ note, me, liveCollab }: { note: SharedNoteView; me: { id: string; guest: boolean } | null; liveCollab: boolean }) {
  const drawn = useMemo(() => withPictures(note, (hash) => new URL(pictureUrl(note.id, hash), window.location.origin).href), [note]);
  const board = useMemo(() => {
    if (!('cards' in drawn)) return null;
    const { columns, cards, board: boardMeta } = toBoard(drawn as Parameters<typeof toBoard>[0]);
    return { state: { notes: [{ id: note.id, title: shownTitle(note), kanbanColumns: columns, kanbanCards: cards, kanbanBoard: boardMeta }] } };
  }, [drawn, note]);
  const transport = useMemo(() => (liveCollab && !board ? httpCollabTransport(note.id) : null), [liveCollab, board, note.id]);
  useEffect(() => () => transport?.destroy(), [transport]);
  const collab = useMemo(
    () => (transport && me && !me.guest ? { transport, peerId: me.id, name: 'Collaborator', color: '#38bdf8' } : undefined),
    [transport, me],
  );
  return board ? (
    <NotesKanban noteId={note.id} notes={board} isReadOnly />
  ) : (
    <NotesCanvas noteId={note.id} incoming={null} initialScene={drawn as never} onSceneChange={nothing} isReadOnly={!liveCollab} collab={collab} />
  );
}

const openPath = (noteId: string) => `/notes?note=${encodeURIComponent(noteId)}`;

/** The real note, where it is on this device. */
function OpenOwn({ noteId, userId }: { noteId: string; userId: string }) {
  const [here, setHere] = useState(false);
  useEffect(() => {
    let current = true;
    const repository = LocalWorkspace.getLocalWorkspace(userId).getRepository();
    repository.initialize().then(() => repository.getNote(noteId)).then((note) => { if (current) setHere(Boolean(note)); }).catch(nothing);
    return () => { current = false; };
  }, [noteId, userId]);
  return here ? <Link className={styles.main} href={openPath(noteId)}>Open in Notes</Link> : null;
}

function Save({ note, me }: { note?: SharedNoteView; me: { id: string; guest: boolean } | null }) {
  const toast = useToast();
  const save = useMutation({
    mutationFn: async (shared: SharedNoteView) => {
      const id = await saveCopy(shared, me?.id ?? null);
      if (me && !me.guest) void shareApi.countSave(shared.id).catch(nothing);
      return id;
    },
    onError: () => toast.error('It couldn’t be saved. Try again.'),
  });
  if (save.data) return <Link className={styles.main} href={openPath(save.data)}>Open in Notes</Link>;
  return <button type="button" className={styles.main} disabled={!note || save.isPending} onClick={() => save.mutate(note!)}>{save.isPending ? 'Saving…' : 'Save to my notes'}</button>;
}
