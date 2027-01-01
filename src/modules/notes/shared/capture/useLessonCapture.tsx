'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { useRecorder } from '@/src/client/hooks/useRecorder';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import type { KeptItem, KeptPlace, Undo } from '../../client/capture/store';
import { CaptureTray, type Receipt } from './CaptureTray';
import type { CaptureInput, LessonPlace } from './contracts';
import { canTakeTab, letGoOfTab, readCover, readFile, takePicture } from './frame';

/** What the tools need from whatever plays the lesson. Read at the moment of use. */
export interface LessonPlayer {
  place(): LessonPlace | null;
  playing(): boolean;
  setPlaying(on: boolean): void;
  /** Goes to a second of a piece of this lesson. */
  goTo(chunkId: string, second?: number): void;
  video(): HTMLVideoElement | null;
  surface(): HTMLElement | null;
  cover(): string | null;
  bookmarked(): boolean;
  setBookmarked(chunkId: string, on: boolean): void;
}

export interface CaptureTools {
  picture(): void;
  write(): void;
  record(): void;
  bookmark(): void;
  toggleList(): void;
  /** Which of them is open. */
  open: 'write' | 'record' | 'list' | null;
  busy: boolean;
  /** Number of items saved from this lesson (populated after first save or opening the list). */
  count: number;
}

/** Loaded at the first use: until then a lesson costs nothing extra. */
const store = () => import('../../client/capture/store');
const RECORDING = { maxSeconds: 300 };
const draftKey = (chunkId: string) => `undone_capture_draft_${chunkId}`;
/** Words typed in the player before it could keep them. */
const oldDraftKey = (chunkId: string) => `sidequest_note_${chunkId}`;

export const readDraft = (chunkId: string) => {
  try {
    return localStorage.getItem(draftKey(chunkId)) ?? localStorage.getItem(oldDraftKey(chunkId)) ?? '';
  } catch {
    return '';
  }
};
export const writeDraft = (chunkId: string, text: string) => {
  try {
    if (text) localStorage.setItem(draftKey(chunkId), text);
    else localStorage.removeItem(draftKey(chunkId));
    localStorage.removeItem(oldDraftKey(chunkId));
  } catch {
    // The words are still on screen.
  }
};

function useSafeSession() {
  try {
    return useSession();
  } catch {
    return { data: null };
  }
}

export function useLessonCapture(player: LessonPlayer, lessonId: string | null, chunkId: string | null, { reading = false, disabled = false, directVideo = false } = {}): { tools: CaptureTools; layer: ReactNode } {
  const user = useSafeSession().data?.user;
  const userId = user?.id && !isSharedGuestAccount(user) ? user.id : null;
  const latest = useRef(player);
  useEffect(() => { latest.current = player; });

  const [open, setOpen] = useState<CaptureTools['open']>(null);
  const [writing, setWriting] = useState<LessonPlace | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [items, setItems] = useState<KeptItem[]>([]);
  const [connected, setConnected] = useState<boolean | null>(null);
  const resume = useRef(false);
  const recordedAt = useRef<LessonPlace | null>(null);

  const say = useCallback((next: Omit<Receipt, 'key'>) => setReceipt({ ...next, key: crypto.randomUUID() }), []);
  const lessonRef = useRef(lessonId);
  useEffect(() => { lessonRef.current = lessonId; }, [lessonId]);

  const refresh = useCallback(async () => {
    if (!userId || !lessonId) return;
    const found = await (await store()).listLesson(userId, lessonId);
    if (lessonRef.current === lessonId) setItems(found);
  }, [userId, lessonId]);

  // From the first use on, this page also carries the notes to GitHub, as /notes does.
  const sync = useRef<{ waiting: () => boolean; stop: () => void; now: () => Promise<unknown> } | null>(null);
  const starting = useRef(false);
  const saving = useRef<(() => void) | null>(null);
  const startSync = useCallback(async () => {
    if (!userId || starting.current) return;
    starting.current = true;
    // Folders and clouds save from here too, as on /notes. Code that can't be fetched, as when offline,
    // is no reason to disturb the lesson: the notes are on this device and go out on the next visit.
    void import('../../client/personal-workspace/cloud/useCloudSaves').then(({ cloudSavesOf }) => {
      if (starting.current) saving.current = cloudSavesOf(userId).start();
    }).catch(() => {});
    const status = await fetch('/api/personal-workspace/github/status').then((r) => (r.ok ? r.json() : null)).catch(() => null) as { connected?: boolean } | null;
    setConnected(status ? Boolean(status.connected) : null);
    if (!status?.connected || !starting.current) return;
    const code = await Promise.all([
      import('../../client/personal-workspace/sync/run'), import('../../client/personal-workspace/local/facade'),
    ]).catch(() => null);
    if (!code || !starting.current) return;
    const [{ runWorkspaceSync }, { LocalWorkspace }] = code;
    const run = runWorkspaceSync(LocalWorkspace.getLocalWorkspace(userId));
    sync.current = { waiting: run.waiting, stop: run.stop, now: () => run.coordinator.syncNow() };
  }, [userId]);
  useEffect(() => () => {
    starting.current = false;
    saving.current?.();
    saving.current = null;
    const run = sync.current;
    sync.current = null;
    if (run?.waiting()) void run.now().finally(run.stop);
    else run?.stop();
  }, [userId]);
  useEffect(() => letGoOfTab, []);

  const pause = useCallback(() => {
    resume.current = latest.current.playing();
    if (resume.current) latest.current.setPlaying(false);
  }, []);
  const carryOn = useCallback(() => {
    if (resume.current) latest.current.setPlaying(true);
    resume.current = false;
  }, []);

  const saveAgain = useRef<(input: CaptureInput, note?: string) => void>(() => {});
  const save = useCallback(async (input: CaptureInput, note?: string): Promise<KeptPlace | null> => {
    if (!userId) return null;
    try {
      const kept = await (await store()).keep(userId, input);
      say({
        text: note ?? 'Saved', kept, picture: input.kind === 'picture' ? input.file?.dataUrl : undefined,
        undo: async () => {
          await (await store()).takeOut(userId, kept.noteId, kept.id, kept.made);
          if (input.kind === 'moment') latest.current.setBookmarked(input.place.chunkId, false);
          await refresh();
        },
      });
      void refresh();
      void startSync();
      return kept;
    } catch (error) {
      console.error('[capture] not kept', error);
      say({ text: 'This could not be saved.', bad: true, retry: () => saveAgain.current(input, note) });
      return null;
    }
  }, [userId, say, refresh, startSync]);
  useEffect(() => { saveAgain.current = (input, note) => void save(input, note); }, [save]);

  const allowed = useCallback(() => {
    if (userId) return true;
    say({ text: 'Log in to keep notes from lessons.', link: { label: 'Log in', href: '/auth' } });
    return false;
  }, [userId, say]);

  const picture = useCallback(async () => {
    const place = latest.current.place();
    if (!place || !allowed() || busy) return;
    setBusy(true);
    try {
      const result = await takePicture(latest.current.video(), latest.current.surface());
      if (result === 'refused') {
        say({ text: 'No picture taken. Choose this tab when your browser asks what to share.', bad: true, retry: () => void picture() });
      } else if (result === 'none') {
        const cover = await readCover(latest.current.cover());
        await save({ kind: 'moment', place, ...(cover && { file: cover }) }, 'No picture could be taken here, so the time was saved');
      } else {
        await save({ kind: 'picture', place, file: result });
      }
    } finally {
      setBusy(false);
    }
  }, [allowed, busy, save, say]);

  const write = useCallback(() => {
    if (open === 'write') { setOpen(null); carryOn(); return; }
    const place = latest.current.place();
    if (!place || !allowed()) return;
    pause();
    setWriting(place);
    setOpen('write');
  }, [open, allowed, pause, carryOn]);

  const keepWords = useCallback(async (text: string) => {
    if (!writing || !text.trim()) return;
    setOpen(null);
    carryOn();
    if (await save({ kind: 'text', text, place: writing })) writeDraft(writing.chunkId, '');
  }, [writing, save, carryOn]);

  const recorder = useRecorder(useCallback((message: string) => { say({ text: message, bad: true }); setOpen(null); carryOn(); }, [say, carryOn]), RECORDING);
  const { state: recording, recorded, start, stop, cancel } = recorder;
  const record = useCallback(() => {
    if (open === 'record') { void stop(); return; }
    const place = latest.current.place();
    if (!place || !allowed()) return;
    pause();
    recordedAt.current = place;
    setOpen('record');
    void start();
  }, [open, stop, start, allowed, pause]);
  const cancelRecording = useCallback(() => { cancel(); setOpen(null); carryOn(); }, [cancel, carryOn]);
  // Also when it stopped by itself, at the longest it may be.
  useEffect(() => {
    if (recording !== 'done' || !recorded || !recordedAt.current) return;
    const place = recordedAt.current;
    recordedAt.current = null;
    setOpen(null);
    carryOn();
    void readFile(recorded.file).then((dataUrl) =>
      save({ kind: 'voice', place, file: { dataUrl, mimeType: recorded.file.type, seconds: recorded.seconds } })).then(cancel);
  }, [recording, recorded, save, cancel, carryOn]);
  // Too short to be meant: the recorder dropped it.
  const wasOn = useRef(false);
  useEffect(() => {
    if (recording === 'on') wasOn.current = true;
    if (recording !== 'off' || !wasOn.current) return;
    wasOn.current = false;
    setOpen((now) => (now === 'record' ? null : now));
    if (recordedAt.current) carryOn();
  }, [recording, carryOn]);

  const bookmark = useCallback(async () => {
    const place = latest.current.place();
    if (!place) return;
    const on = !latest.current.bookmarked();
    latest.current.setBookmarked(place.chunkId, on);
    if (!userId) return;
    if (on) {
      const cover = await readCover(latest.current.cover());
      await save({ kind: 'moment', place, ...(cover && { file: cover }) }, 'Bookmarked');
      return;
    }
    const { listLesson, takeOut } = await store();
    const own = (await listLesson(userId, place.lessonId)).filter(({ meta }) => meta.kind === 'moment' && meta.chunkId === place.chunkId);
    for (const { noteId, id } of own) await takeOut(userId, noteId, id);
    void refresh();
  }, [userId, save, refresh]);

  const toggleList = useCallback(() => {
    if (open === 'list') { setOpen(null); return; }
    if (!allowed()) return;
    setReceipt(null);
    setOpen('list');
    void startSync();
  }, [open, allowed, startSync]);

  const dropItem = useCallback(async (item: KeptItem) => {
    if (!userId) return;
    let back: Undo;
    try {
      back = await (await store()).takeOut(userId, item.noteId, item.id);
    } catch {
      say({ text: 'This could not be deleted.', bad: true });
      return;
    }
    if (item.meta.kind === 'moment') latest.current.setBookmarked(item.meta.chunkId, false);
    await refresh();
    say({ text: 'Deleted', undo: async () => {
      await back();
      if (item.meta.kind === 'moment') latest.current.setBookmarked(item.meta.chunkId, true);
      await refresh();
    } });
  }, [userId, refresh, say]);

  const move = useCallback(async (from: KeptPlace, to: string | null, whole: boolean) => {
    if (!userId) return;
    try {
      const kept = await (await store()).moveTo(userId, from, to, whole);
      say({ text: 'Moved', kept });
      void refresh();
    } catch (error) {
      say({ text: error instanceof Error ? error.message : 'This could not be moved.', bad: true });
    }
  }, [userId, refresh, say]);

  // Another piece: words in the box stay with the piece they were written for.
  const [shown, setShown] = useState({ chunkId, lessonId });
  if (shown.chunkId !== chunkId || shown.lessonId !== lessonId) {
    setShown({ chunkId, lessonId });
    if (open === 'write') setOpen(null);
    if (shown.lessonId !== lessonId) setItems([]);
  }
  useEffect(() => { resume.current = false; }, [chunkId]);
  const listOpen = open === 'list';
  useEffect(() => { if (listOpen || starting.current) void refresh(); }, [listOpen, refresh]);

  // Words selected in a reading.
  const [selected, setSelected] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!reading) return;
    const read = () => {
      const selection = window.getSelection();
      const text = selection?.toString().trim() ?? '';
      const node = selection?.anchorNode;
      const element = node instanceof Element ? node : node?.parentElement;
      if (!text || !selection?.rangeCount || !element?.closest('[data-reading-scroll]')) { setSelected(null); return; }
      const box = selection.getRangeAt(0).getBoundingClientRect();
      setSelected({ text, x: box.left + box.width / 2, y: box.top });
    };
    document.addEventListener('selectionchange', read);
    window.addEventListener('scroll', read, true);
    return () => { document.removeEventListener('selectionchange', read); window.removeEventListener('scroll', read, true); };
  }, [reading, chunkId]);
  const keepQuote = useCallback(() => {
    const place = latest.current.place();
    if (!selected || !place || !allowed()) return;
    window.getSelection()?.removeAllRanges();
    void save({ kind: 'quote', text: selected.text, place });
  }, [selected, allowed, save]);

  const tools: CaptureTools = useMemo(() => ({
    picture: () => void picture(), write, record, bookmark: () => void bookmark(), toggleList, open, busy, count: items.length,
  }), [picture, write, record, bookmark, toggleList, open, busy, items.length]);

  useEffect(() => {
    if (disabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (target.isContentEditable || target.closest('input, textarea, select, [role="dialog"], [role="menu"], [role="listbox"]'))) return;
      if (event.key === 'Escape' && open) {
        if (open === 'record') cancelRecording();
        else { setOpen(null); carryOn(); }
        event.preventDefault();
        return;
      }
      const run = ({ s: reading ? undefined : tools.picture, n: tools.write, v: tools.record, b: tools.bookmark } as Record<string, (() => void) | undefined>)[event.key.toLowerCase()];
      if (!run) return;
      event.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabled, reading, tools, open, cancelRecording, carryOn]);

  const canTakePicture = !reading && (directVideo || canTakeTab());
  const layer = (
    <CaptureTray
      userId={userId}
      open={open}
      tools={tools}
      canTakePicture={canTakePicture}
      onClose={() => { setOpen(null); carryOn(); }}
      writing={writing}
      onKeepWords={(text) => void keepWords(text)}
      recorder={recorder}
      onStopRecording={() => void stop()}
      onCancelRecording={cancelRecording}
      items={items}
      place={() => latest.current.place()}
      onGoTo={(id, second) => latest.current.goTo(id, second)}
      onDrop={(item) => void dropItem(item)}
      onMove={(from, to, whole) => void move(from, to, whole)}
      onChanged={(undo) => {
        say({ text: 'Settings saved', undo: async () => { await undo(); await refresh(); } });
        void refresh();
      }}
      connected={connected}
      receipt={receipt}
      onReceiptGone={(key) => setReceipt((now) => (now?.key === key ? null : now))}
      onFailed={(text) => say({ text, bad: true })}
      selected={reading ? selected : null}
      onKeepQuote={keepQuote}
    />
  );
  return { tools, layer };
}
