import { useEffect, useSyncExternalStore } from 'react';
import type { NoteRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { isTogether, type Audience, type MySharing, type NoteWithMe, type SentInvite, type SharedOwner, type SharedState } from '@/src/modules/notes/shared/sharing';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { ShareError, shareApi } from './api';
import { drawPreview, prepare, shrink } from './content';
import { storedCopy } from './copies';
import { LiveLoop, LiveNote, type LiveView } from './live';
import { openUpgradePrompt } from '@/src/client/components/global/UpgradePromptModal/UpgradePromptModal';

/** How long after the last change the shared note follows. */
const AFTER = 10_000;
const AGAIN = 60_000;

export interface Sharing {
  ready: boolean;
  guest: boolean;
  /** By the note's id on this device. */
  notes: ReadonlyMap<string, SharedState>;
  cohorts: MySharing['cohorts'];
  /** Other people's notes I was let into. */
  withMe: readonly NoteWithMe[];
  friends: readonly SharedOwner[];
  plan: NonNullable<MySharing['plan']>;
  /** Notes others may edit too: who is there, and whether all of it is sent. */
  live: ReadonlyMap<string, LiveView>;
  /** Why the last sending of a note failed for good. */
  problems: ReadonlyMap<string, string>;
  /** Notes with video or sound that stayed here. */
  left: ReadonlySet<string>;
}
const NOTHING: Sharing = { ready: false, guest: false, notes: new Map(), cohorts: [], withMe: [], friends: [], plan: { editors: 0 }, live: new Map(), problems: new Map(), left: new Set() };
export const isShared = (state?: SharedState) => Boolean(state && (state.open || state.cohorts.length || state.people?.length || state.invites?.length));

/** The plan does not hold this: what would is shown. */
function offer(error: unknown) {
  if (!(error instanceof ShareError) || (error.status !== 403 && error.status !== 409)) return;
  openUpgradePrompt({ code: error.status === 403 ? 'UPGRADE_REQUIRED' : 'TIER_QUOTA_EXCEEDED', message: error.message });
}

const listeners = new Set<() => void>();
let current: NoteSharing | null = null;
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => current?.sharing ?? NOTHING;

/** What I share, as last seen. */
export const useSharing = () => useSyncExternalStore(subscribe, snapshot, () => NOTHING);

/** Keeps this person's shared notes the same as on this device, until somebody else signs in. */
export function sharingOf(userId: string): NoteSharing {
  if (current?.userId !== userId) {
    current?.end();
    current = new NoteSharing(userId);
    listeners.forEach((listener) => listener());
  }
  return current!;
}
/** Starts, or asks again: other devices share too. */
export function useNoteSharing(userId: string | null): Sharing {
  useEffect(() => {
    if (userId) void sharingOf(userId).refresh();
    else { current?.end(); current = null; }
  }, [userId]);
  return useSharing();
}

/** This note is open on the screen, so others see me there and I see them. */
export function useLiveNote(userId: string | null, noteId: string | null): LiveView | undefined {
  const { notes, live } = useSharing();
  const state = noteId ? notes.get(noteId) : undefined;
  const together = isTogether(state);
  const shareId = state?.id;
  useEffect(() => {
    if (!userId || !noteId || !together) return;
    return sharingOf(userId).open(noteId);
  }, [userId, noteId, together, shareId]);
  return noteId ? live.get(noteId) : undefined;
}

export class NoteSharing {
  private readonly lives = new Map<string, { id: string; note: LiveNote; loop: LiveLoop }>();
  sharing = NOTHING;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly offs: (() => void)[];
  private turn: Promise<unknown> = Promise.resolve();
  private readonly workspace: LocalWorkspace;

  constructor(readonly userId: string) {
    this.workspace = LocalWorkspace.getLocalWorkspace(userId);
    const hidden = () => { if (document.visibilityState === 'hidden') this.flush(); };
    const flush = () => this.flush();
    const online = () => void this.refresh();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', flush);
    window.addEventListener('online', online);
    this.offs = [
      this.workspace.getRepository().onSaveSuccess(({ entityType, entityId }) => { if (entityType === 'note') void this.changed(entityId); }),
      this.workspace.onNoteDeleted((noteId) => void this.stop(noteId)),
      () => document.removeEventListener('visibilitychange', hidden),
      () => window.removeEventListener('pagehide', flush),
      () => window.removeEventListener('online', online),
    ];
  }

  end() {
    this.offs.forEach((off) => off());
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
    this.lives.forEach(({ loop }) => loop.end());
    this.lives.clear();
  }

  /** The note as others change it too. Nothing when only I do. */
  private together(noteId: string): { note: LiveNote; loop: LiveLoop } | null {
    const state = this.sharing.notes.get(noteId);
    const before = this.lives.get(noteId);
    if (before && state && before.id === state.id && isTogether(state)) return before;
    this.part(noteId);
    if (!state || !isTogether(state)) return null;
    const kind = this.workspace.getNotesState().notes.find(({ id }) => id === noteId)?.contentType === 'kanban' ? 'kanban' : 'canvas';
    const note = new LiveNote(state.id, storedCopy(this.userId, noteId, () => state.id, kind), { key: `undone.notes-live.${this.userId}.${noteId}`, editedAt: state.editedAt });
    const loop = new LiveLoop(note, (view) => {
      if (view.gone) { this.part(noteId); void this.refresh(); return; }
      this.set({ live: new Map(this.sharing.live).set(noteId, view) });
      this.setProblem(noteId, view.problem);
    });
    const made = { id: state.id, note, loop };
    this.lives.set(noteId, made);
    return made;
  }
  private part(noteId: string) {
    const before = this.lives.get(noteId);
    if (!before) return;
    this.lives.delete(noteId);
    before.loop.end();
    const live = new Map(this.sharing.live);
    live.delete(noteId);
    this.set({ live });
  }
  /** It is on the screen until the answer is called. */
  open(noteId: string): () => void {
    const live = this.together(noteId);
    live?.loop.open();
    return () => live?.loop.close();
  }
  /** Where I am on it. */
  at(noteId: string, tile: string | null, writing: boolean) {
    this.lives.get(noteId)?.loop.at(tile, writing);
  }

  private set(change: Partial<Sharing>) {
    this.sharing = { ...this.sharing, ...change };
    listeners.forEach((listener) => listener());
  }
  private setNote(noteId: string, state: SharedState | null) {
    const notes = new Map(this.sharing.notes);
    if (state) notes.set(noteId, state); else notes.delete(noteId);
    this.set({ notes });
  }
  private setProblem(noteId: string, problem?: string) {
    if (this.sharing.problems.get(noteId) === problem) return;
    const problems = new Map(this.sharing.problems);
    if (problem) problems.set(noteId, problem); else problems.delete(noteId);
    this.set({ problems });
  }
  /** One thing at a time, so nothing overtakes itself. */
  private next<T>(work: () => Promise<T>): Promise<T> {
    const done = this.turn.then(work);
    this.turn = done.catch(() => undefined);
    return done;
  }

  /** What the server knows, and then whatever happened here while nobody was sending. */
  refresh(): Promise<void> {
    return this.next(async () => {
      for (const id of this.unsent()) await this.stopped(id);
      const waiting = new Set(this.unsent());
      const { notes, cohorts, guest, withMe = [], friends = [], plan = NOTHING.plan } = await shareApi.mine();
      this.set({ ready: true, guest: Boolean(guest), cohorts, withMe, friends, plan, notes: new Map(notes.filter(({ id }) => !waiting.has(id)).map((state) => [state.noteId, state])) });
      for (const state of notes) {
        const note = isShared(state) && !waiting.has(state.id) ? await this.workspace.getRepository().getNote<NoteRecord>(state.noteId) : null;
        if (note?.archived) void this.stop(state.noteId);
        else if (note && isTogether(state)) this.together(state.noteId)?.loop.soon(0);
        else if (note && (!state.editedAt || new Date(note.updatedAt) > new Date(state.editedAt))) this.later(state.noteId, 0);
      }
    }).catch(() => undefined);
  }

  private async changed(noteId: string) {
    if (!isShared(this.sharing.notes.get(noteId))) return;
    const note = await this.workspace.getRepository().getNote<NoteRecord>(noteId);
    if (note?.archived) await this.stop(noteId);
    else if (isTogether(this.sharing.notes.get(noteId))) this.together(noteId)?.loop.changed();
    else this.later(noteId, document.visibilityState === 'hidden' ? 0 : AFTER);
  }
  private later(noteId: string, wait: number) {
    clearTimeout(this.timers.get(noteId));
    if (wait) this.timers.set(noteId, setTimeout(() => this.now(noteId), wait));
    else this.now(noteId);
  }
  private now(noteId: string) {
    clearTimeout(this.timers.get(noteId));
    this.timers.delete(noteId);
    void this.next(() => this.send(noteId)).then(() => this.setProblem(noteId), (error: unknown) => {
      const status = error instanceof ShareError ? error.status : -1;
      if (status === 404) void this.refresh();
      else if (status === 0 || status === 429 || status >= 500) this.later(noteId, AGAIN);
      else this.setProblem(noteId, error instanceof Error ? error.message : 'That didn’t work. Try again.');
    });
  }
  private flush() {
    for (const noteId of [...this.timers.keys()]) this.now(noteId);
  }

  private async send(noteId: string, first = false): Promise<void> {
    let state = this.sharing.notes.get(noteId);
    if (!state || !(first || isShared(state))) return;
    const repository = this.workspace.getRepository();
    const note = await repository.getNote<NoteRecord>(noteId);
    if (!note || note.archived) {
      if (first) throw new Error('This note isn’t on this device.');
      return;
    }
    const editedAt = new Date(note.updatedAt).toISOString();
    const skip = new Set<string>();
    let made = await prepare(repository, note, skip);
    const preview = await drawPreview(made).catch(() => null);
    for (let tries = 0; tries < 5; tries += 1) {
      const sent = await shareApi.send(state.id, { version: state.version, editedAt, title: note.title.slice(0, 300), preview, body: made.body });
      if ('version' in sent) {
        this.setNote(noteId, { ...state, version: sent.version, editedAt });
        const left = new Set(this.sharing.left);
        if (made.left) left.add(noteId); else left.delete(noteId);
        this.set({ left });
        return;
      }
      if ('stale' in sent) {
        state = { ...state, ...sent.stale };
        this.setNote(noteId, state);
        // Another device sent something newer than what is here.
        if (sent.stale.editedAt && sent.stale.editedAt >= editedAt) return;
        continue;
      }
      for (const hash of sent.missing) {
        const small = await shrink(made.pictures.get(hash)!).catch(() => null);
        if (small) await shareApi.sendPicture(state.id, hash, small);
        else skip.add(hash);
      }
      if (skip.size) made = await prepare(repository, note, skip);
    }
    throw new ShareError('That didn’t work. Try again.', 500);
  }

  /** Each is left alone when it is not named. The note is there before anybody can open it. */
  setAudience(noteId: string, who: Audience): Promise<SentInvite | undefined> {
    return this.next(async () => {
      let state = this.sharing.notes.get(noteId);
      if (!isShared(state)) {
        if (!who.open && !who.cohorts?.length && typeof (who.person ?? who.email)?.canEdit !== 'boolean') return undefined;
        const note = await this.workspace.getRepository().getNote<NoteRecord>(noteId);
        if (!state) {
          try {
            state = await shareApi.start(noteId, note?.contentType === 'kanban' ? 'kanban' : 'canvas');
          } catch (err) {
            offer(err);
            throw err;
          }
          this.setNote(noteId, state);
        }
        await this.send(noteId, true);
      } else {
        // Before anybody else may change it, or none may any more, both sides are the same.
        const live = this.lives.get(noteId);
        if (live) await live.note.turn(undefined, true).catch(() => null);
        else if (!isTogether(state)) await this.send(noteId);
      }
      const { note, invite } = await shareApi.audience(state!.id, who).catch((error: unknown) => { if ((who.person ?? who.email)?.canEdit) offer(error); throw error; });
      this.setNote(noteId, note);
      this.together(noteId)?.loop.soon(0);
      this.setProblem(noteId);
      this.remember(this.unsent().filter((id) => id !== state!.id));
      return invite;
    });
  }
  addCohort(noteId: string, cohortId: string) {
    return this.setAudience(noteId, { cohorts: [...new Set([...(this.sharing.notes.get(noteId)?.cohorts ?? []), cohortId])] });
  }

  /** Takes somebody else's note off my list. */
  async leave(id: string): Promise<void> {
    await shareApi.leave(id);
    this.set({ withMe: this.sharing.withMe.filter((note) => note.id !== id) });
  }

  /** In the trash or deleted: nobody reads it any more. */
  async stop(noteId: string): Promise<void> {
    this.part(noteId);
    clearTimeout(this.timers.get(noteId));
    this.timers.delete(noteId);
    const state = this.sharing.notes.get(noteId);
    if (!isShared(state)) return;
    this.remember([...this.unsent(), state!.id]);
    this.setNote(noteId, null);
    await this.next(() => this.stopped(state!.id));
  }
  private async stopped(id: string) {
    try {
      const { note } = await shareApi.stop(id);
      if (note) this.setNote(note.noteId, note);
    } catch (error) {
      if (!(error instanceof ShareError) || error.status !== 404) return; // Asked again when back online or on the next visit.
    }
    this.remember(this.unsent().filter((one) => one !== id));
  }
  /** Stops the server has not confirmed yet. They outlive the page: a deleted note leaves nothing else behind to notice it by. */
  private get key() { return `undone.notes-unshare.${this.userId}`; }
  private unsent(): string[] {
    try { return JSON.parse(window.localStorage.getItem(this.key) ?? '[]') as string[]; } catch { return []; }
  }
  private remember(ids: string[]) {
    try {
      if (ids.length) window.localStorage.setItem(this.key, JSON.stringify([...new Set(ids)]));
      else window.localStorage.removeItem(this.key);
    } catch { /* Storage is off: this visit still stops it. */ }
  }
}
