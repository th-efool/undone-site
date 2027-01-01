'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useToast } from '@/src/client/hooks/useToast';
import { StatusPage } from '@/src/client/components/global/StatusPage/StatusPage';
import { Face } from '@/src/modules/social/shared/face/Face';
import { shownTitle, type SharedHead, type SharedNoteView } from '@/src/modules/notes/shared/sharing';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import type { KanbanNoteData } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { toBoard, toKanbanNoteData, type BoardColumn, type KanbanBoardMeta } from '../notes/adapters/kanban.adapter';
import type { PagePatch } from '../notes/repositories/canvas.repository';
import type { CanvasSceneData } from '../notes/models/canvas.models';
import { ShareError, pictureUrl, shareApi } from './api';
import { Pictures, boardCopy, pageCopy } from './copies';
import { saveCopy, withPictures } from './copy';
import { Here, peopleOn } from './Here';
import { LiveLoop, LiveNote, partsOf, type LiveCopy, type LiveView } from './live';
import styles from './SharedNotePage.module.css';

const Opening = () => <p className={styles.opening} role="status">Opening…</p>;
const NotesCanvas = dynamic(() => import('../notes/components/CanvasEditorWrapper'), { ssr: false, loading: Opening });
const NotesKanban = dynamic(() => import('../notes/components/KanbanEditorWrapper'), { ssr: false, loading: Opening });
const nothing = () => undefined;

type Me = { id: string; guest: boolean } | null;
const addressOf = (id: string) => (hash: string) => new URL(pictureUrl(id, hash), window.location.origin).href;
const SAYS = { saved: 'Saved', saving: 'Saving…', offline: 'Offline. Your changes are sent when you’re back.', problem: 'Not saved' } as const;

/** Somebody's note as it is right now, and for whoever may change it, the same one everybody works on. */
export function SharedNotePage({ head, me }: { head: SharedHead; me: Me }) {
  /** With an account the page asks by itself what is new. Everybody else gets it when they come back to it. */
  const follows = Boolean(me && !me.guest);
  const [live, setLive] = useState<LiveView>();
  const { data, error } = useQuery({
    queryKey: ['shared-note', head.id, me?.id], queryFn: () => shareApi.read(head.id), staleTime: follows ? Infinity : 0, gcTime: 0, refetchOnWindowFocus: !follows,
    retry: (count, failure) => count < 2 && !(failure instanceof ShareError && failure.status === 404),
  });
  const { owner } = data ?? head;
  const canEdit = !head.mine && (live?.canEdit ?? data?.canEdit ?? head.canEdit ?? false);
  if (live?.gone || (error instanceof ShareError && error.status === 404)) return <StatusPage title="This note isn’t shared any more" message={`Only ${owner.name} can share it again.`} action={<Link href="/notes">Your notes</Link>} />;
  return (
    <main className={styles.page}>
      <header className={styles.bar}>
        <h1>{shownTitle(data ?? head)}</h1>
        <Link className={styles.owner} href={`/u/${encodeURIComponent(owner.username ?? owner.id)}`}><Face person={owner} />{owner.name}</Link>
        <Here view={live} />
        {!head.mine && <span className={styles.may} data-problem={live?.status === 'problem' || undefined} role="status" title={canEdit ? live?.problem : undefined}>{!canEdit ? 'Can view' : live ? live.problem ?? SAYS[live.status] : 'Can edit'}</span>}
        {head.mine ? <OpenOwn noteId={head.noteId!} userId={me!.id} /> : <Save note={data} me={me} />}
      </header>
      <div className={styles.note}>
        {data ? follows ? <Together key={head.id} note={data} canEdit={canEdit} live={live} tell={setLive} /> : <Still key={data.version} note={data} /> : error ? <p className={styles.opening} role="alert">{error.message}</p> : <Opening />}
      </div>
    </main>
  );
}

/** As it was when it was asked for. */
function Still({ note }: { note: SharedNoteView }) {
  const drawn = useMemo(() => withPictures(note, addressOf(note.id)), [note]);
  const board = useMemo(() => ('cards' in drawn ? shownBoard(note, drawn as KanbanNoteData) : null), [drawn, note]);
  return board ? <NotesKanban noteId={note.id} notes={board} isReadOnly />
    : <NotesCanvas noteId={note.id} incoming={null} initialScene={drawn as never} onSceneChange={nothing} isReadOnly />;
}

interface TogetherProps { note: SharedNoteView; canEdit: boolean; live?: LiveView; tell: (view: LiveView) => void }
const Together = (props: TogetherProps) => (props.note.body.kind === 'kanban' ? <TogetherBoard {...props} /> : <TogetherPage {...props} />);

/** Keeps the note the same as everybody else's while it is open. */
function useLoop(note: SharedNoteView, canEdit: boolean, copy: LiveCopy, tell: (view: LiveView) => void) {
  const loop = useRef<LiveLoop | null>(null);
  const start = useRef({ note, canEdit });
  useEffect(() => {
    const { note: first, canEdit: may } = start.current;
    const shared = new LiveNote(first.id, copy);
    shared.begin(first.version, partsOf(first.body));
    const made = new LiveLoop(shared, tell, { canEdit: may, dirty: false });
    loop.current = made;
    made.open();
    return () => { loop.current = null; made.end(); };
  }, [copy, tell]);
  return loop;
}

/** What is on the screen right now, for what happens between two drawings of the page. */
const keep = <T,>(value: T) => ({ get: () => value, set: (next: T) => { value = next; } });

function TogetherPage({ note, canEdit, live, tell }: TogetherProps) {
  const [scene] = useState(() => keep(withPictures(note, addressOf(note.id)) as unknown as CanvasSceneData));
  const [changes, setChanges] = useState<{ patch: PagePatch; done: (scene: CanvasSceneData) => void } | null>(null);
  const copy = useMemo(() => pageCopy(new Pictures(addressOf(note.id)), scene.get, (patch) => new Promise((resolve) => {
    setChanges({ patch, done: (after) => { scene.set(after); resolve(); } });
  })), [note.id, scene]);
  const loop = useLoop(note, canEdit, copy, tell);
  const changed = useCallback((after: CanvasSceneData) => {
    scene.set(after);
    loop.current?.changed();
  }, [loop, scene]);
  const page = useMemo(() => ({ name: shownTitle(note), people: peopleOn(live), onWhere: (tile: string | null, writing: boolean) => loop.current?.at(tile, writing) }), [note, live, loop]);
  // It starts again when somebody is let in or out meanwhile, from what is on the screen.
  const first = useMemo(() => ({ canEdit, scene: scene.get() }), [canEdit, scene]);
  return <NotesCanvas key={String(canEdit)} noteId={note.id} incoming={null} initialScene={first.scene as never} changes={changes} onSceneChange={canEdit ? changed : nothing} isReadOnly={!canEdit} page={page} />;
}

const shownBoard = (note: SharedNoteView, data: KanbanNoteData) => {
  const { columns, cards, board } = toBoard(data);
  return { state: { notes: [{ id: note.id, title: shownTitle(note), kanbanColumns: columns, kanbanCards: cards, kanbanBoard: board }] } };
};
const LINK = 'asset://';

function TogetherBoard({ note, canEdit, tell }: TogetherProps) {
  // Pictures are kept by name, as everybody has them, and only shown with an address.
  const [data, setData] = useState(() => { const { kind: _kind, ...body } = note.body as Extract<SharedNoteView['body'], { kind: 'kanban' }>; return body as unknown as KanbanNoteData; });
  const [now] = useState(() => keep(data));
  const put = useCallback((next: KanbanNoteData) => { now.set(next); setData(next); }, [now]);
  const [mine] = useState(() => new Map<string, string>());
  const pictures = useMemo(() => new Pictures(addressOf(note.id)), [note.id]);
  const copy = useMemo(() => boardCopy(pictures, now.get, (change) => put(change(now.get()))), [now, pictures, put]);
  const loop = useLoop(note, canEdit, copy, tell);

  const patchNote = useCallback((_id: string, patch: { kanbanColumns?: unknown[]; kanbanCards?: unknown[]; kanbanBoard?: KanbanBoardMeta }) => {
    const shown = toBoard(now.get());
    const named = (cards: unknown[]) => cards.map((card) => {
      const { cover } = card as { cover?: string };
      const hash = /\/pictures\/([0-9a-f]{64})$/.exec(cover ?? '')?.[1] ?? [...mine].find(([, url]) => url === cover)?.[0];
      return hash ? { ...(card as object), cover: LINK + hash } : card;
    });
    put(toKanbanNoteData((patch.kanbanColumns ?? shown.columns) as BoardColumn[], named(patch.kanbanCards ?? shown.cards), patch.kanbanBoard ?? shown.board));
    loop.current?.changed();
    for (const { cover } of now.get().cards) if (cover?.startsWith('data:')) {
      void pictures.nameOf(cover).then((hash) => {
        if (!hash) return;
        mine.set(hash, cover);
        put({ ...now.get(), cards: now.get().cards.map((card) => (card.cover === cover ? { ...card, cover: LINK + hash } : card)) });
        loop.current?.changed();
      }).catch(nothing);
    }
  }, [loop, mine, now, pictures, put]);

  const notes = useMemo(() => {
    const address = addressOf(note.id);
    const cards = data.cards.map((card) => (card.cover?.startsWith(LINK) ? { ...card, cover: mine.get(card.cover.slice(LINK.length)) ?? address(card.cover.slice(LINK.length)) } : card));
    return { ...shownBoard(note, { ...data, cards }), actions: { patchNote } };
  }, [data, mine, note, patchNote]);
  return <NotesKanban noteId={note.id} notes={notes} isReadOnly={!canEdit} theirs />;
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

function Save({ note, me }: { note?: SharedNoteView; me: Me }) {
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
