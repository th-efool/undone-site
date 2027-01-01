import { merge3 } from '@undone/notes-board/merge';
import { PACE, fromParts, markOf, toParts, type LiveAnswer, type LiveInput, type Parts, type Peer } from '@/src/modules/notes/shared/live';
import { sharedBodySchema, type NoteKind, type SharedBody } from '@/src/modules/notes/shared/sharing';
import { ShareError, shareApi } from './api';

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
/** The parts of a note as the server would keep them. */
export const partsOf = (body: unknown): Parts => toParts(plain(sharedBodySchema.parse(body)) as SharedBody);
/** What others see of one part: without what only its owner knows. */
function shownPart(kind: NoteKind, key: string, raw: unknown): unknown {
  const found = sharedBodySchema.safeParse(fromParts(kind, new Map([[key, raw]])));
  return found.success ? toParts(plain(found.data)).get(key) : undefined;
}

export interface Change {
  key: string;
  /** `undefined`: somebody took it away. */
  theirs: unknown;
  /** From the part as it is here right now to what it becomes. `undefined` takes it away. */
  settle: (raw: unknown) => unknown;
}
export interface LiveCopy {
  kind: NoteKind;
  read: (skip: ReadonlySet<string>) => Promise<{ parts: Parts; updatedAt: string; title?: string } | null>;
  apply: (changes: readonly Change[]) => Promise<void>;
  picture: (hash: string) => Promise<Blob | null>;
  preview?: () => Promise<string | null>;
}
type Seen = { version: number; seen: Record<string, string> };

/** One note, here and on the server, and what both agreed on last. */
export class LiveNote {
  private version = 0;
  private seen: Map<string, string> | null = null;
  private readonly base: Parts = new Map();
  private title: string | undefined;
  private drawn = 0;
  private readonly skip = new Set<string>();

  constructor(readonly id: string, private readonly copy: LiveCopy, private readonly memory?: { key: string; editedAt: string | null }) {
    try {
      const kept = memory && (JSON.parse(localStorage.getItem(memory.key) ?? 'null') as (Seen & { id: string }) | null);
      if (kept?.id === id) [this.version, this.seen] = [kept.version, new Map(Object.entries(kept.seen))];
    } catch { /* It begins as if for the first time. */ }
  }
  /** This page starts with what the server just said. */
  begin(version: number, parts: Parts) {
    this.version = version;
    this.seen = new Map([...parts].map(([key, value]) => [key, markOf(value)]));
    parts.forEach((value, key) => this.base.set(key, value));
  }

  /** Sends what changed here, takes in what changed there. `dirty`: something may have changed here. */
  async turn(here: LiveInput['here'], dirty: boolean, canEdit = true): Promise<{ answer: LiveAnswer; again: boolean } | null> {
    for (let tries = 0; tries < 5; tries += 1) {
      const look = canEdit && (dirty || !this.seen);
      const local = look ? await this.copy.read(this.skip) : null;
      if (look && !local) return null;
      const puts: Record<string, unknown> = {};
      const dels: string[] = [];
      if (this.seen && local) {
        for (const [key, value] of local.parts) if (this.seen.get(key) !== markOf(value)) puts[key] = value;
        for (const key of this.seen.keys()) if (!local.parts.has(key)) dels.push(key);
        // What nobody changed since the last visit is what both began from.
        for (const [key, value] of local.parts) if (!this.base.has(key) && !(key in puts)) this.base.set(key, value);
      }
      const count = Object.keys(puts).length + dels.length;
      const title = this.seen && local?.title !== undefined && local.title !== this.title ? local.title.slice(0, 300) : undefined;
      const draws = count > 0 && this.copy.preview && Date.now() - this.drawn > 60_000;
      const preview = draws ? await this.copy.preview!().catch(() => null) : null;
      const answer = await shareApi.live(this.id, { version: this.version, puts, dels, here, ...(title !== undefined && { title }), ...(preview && { preview }) });
      if (answer.missing) {
        for (const hash of answer.missing) {
          const bytes = await this.copy.picture(hash).catch(() => null);
          if (bytes) await shareApi.sendPicture(this.id, hash, bytes);
          else this.skip.add(hash);
        }
        continue;
      }
      if (title !== undefined) this.title = title;
      if (draws) this.drawn = Date.now();
      return { answer, again: await this.take(answer, puts, dels, local) };
    }
    throw new ShareError('That didn’t work. Try again.', 500);
  }

  private async take(answer: LiveAnswer, puts: Record<string, unknown>, dels: string[], local: Awaited<ReturnType<LiveCopy['read']>>): Promise<boolean> {
    const first = !this.seen;
    const seen = (this.seen ??= new Map());
    const news: Parts = new Map(Object.entries(answer.puts));
    for (const key of answer.dels) news.set(key, undefined);
    /** This device never took part in it: the one that was changed last counts. */
    const newer = first && Boolean(local && this.memory && local.updatedAt > (this.memory.editedAt ?? ''));
    if (answer.all) {
      const known = first ? (newer ? [] : [...(local?.parts.keys() ?? [])]) : [...seen.keys()];
      for (const key of known) if (!news.has(key) && !(key in puts)) news.set(key, undefined);
    }
    // Taken by the server as it was sent.
    for (const [key, value] of Object.entries(puts)) if (!news.has(key)) { seen.set(key, markOf(value)); this.base.set(key, value); }
    for (const key of dels) if (!news.has(key)) { seen.delete(key); this.base.delete(key); }

    let again = first;
    const changes: Change[] = [];
    for (const [key, theirs] of news) {
      const mark = theirs === undefined ? undefined : markOf(theirs);
      const [before, was] = [seen.get(key), this.base.get(key)];
      if (mark === undefined || mark !== before || dels.includes(key) || key in puts) {
        changes.push({ key, theirs, settle: (raw) => {
          const mine = raw === undefined ? undefined : shownPart(this.copy.kind, key, raw);
          if (mine === undefined) return theirs === undefined ? raw : theirs;
          const own = markOf(mine);
          if (own === mark) return raw;
          const untouched = first ? !newer : own === before;
          if (theirs === undefined) {
            if (untouched) return undefined;
            again = true;
            return raw;
          }
          const both = untouched ? theirs : merge3(was, mine, theirs, key);
          if (markOf(both) !== mark) again = true;
          // What only I can see stays with it.
          return merge3(mine, raw, both);
        } });
      }
    }
    if (changes.length) await this.copy.apply(changes);
    for (const [key, theirs] of news) {
      if (theirs === undefined) { seen.delete(key); this.base.delete(key); } else { seen.set(key, markOf(theirs)); this.base.set(key, theirs); }
    }
    this.version = answer.version;
    if (this.memory && (changes.length || Object.keys(puts).length || dels.length || first)) {
      try {
        localStorage.setItem(this.memory.key, JSON.stringify({ id: this.id, version: this.version, seen: Object.fromEntries(seen) }));
      } catch { /* The next visit compares everything once. */ }
    }
    return again;
  }
}

export type LiveStatus = 'saved' | 'saving' | 'offline' | 'problem';
export interface LiveView { people: readonly Peer[]; canEdit: boolean; status: LiveStatus; problem?: string; gone?: boolean }

/** Keeps asking while somebody looks: often with others there, seldom alone, never in the background. */
export class LiveLoop {
  view: LiveView = { people: [], canEdit: true, status: 'saved' };
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private dirty: boolean;
  private ended = false;
  private moved = Date.now();
  private here: { at: string | null; writing: boolean } | undefined;
  private offs: (() => void)[] = [];
  private failures = 0;

  constructor(private readonly note: LiveNote, private readonly tell: (view: LiveView) => void, { canEdit = true, dirty = true } = {}) {
    this.view = { ...this.view, canEdit };
    this.dirty = dirty;
  }
  /** I have it open. */
  open() {
    this.here = { at: null, writing: false };
    const seen = () => {
      if (document.visibilityState === 'hidden') this.leave();
      else this.soon(0);
    };
    const bye = () => this.leave();
    const back = () => this.soon(0);
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('pagehide', bye);
    window.addEventListener('online', back);
    this.offs = [() => document.removeEventListener('visibilitychange', seen), () => window.removeEventListener('pagehide', bye), () => window.removeEventListener('online', back)];
    this.soon(0);
  }
  close() {
    if (this.here) this.leave();
    this.offs.forEach((off) => off());
    this.offs = [];
    this.here = undefined;
  }
  end() {
    this.close();
    this.ended = true;
    clearTimeout(this.timer);
  }
  /** What is left is sent, and I am gone. */
  private leave() {
    clearTimeout(this.timer);
    this.set({ people: [] });
    void this.turn(null);
  }
  /** Something changed here. */
  changed() {
    this.dirty = true;
    this.moved = Date.now();
    if (this.view.canEdit) this.set({ status: 'saving', problem: undefined });
    this.soon(1_000);
  }
  at(tile: string | null, writing: boolean) {
    if (!this.here || (this.here.at === tile && this.here.writing === writing)) return;
    this.here = { at: tile, writing };
    this.moved = Date.now();
    if (this.view.people.length) this.soon(600);
  }
  private set(change: Partial<LiveView>) {
    this.view = { ...this.view, ...change };
    if (!this.ended) this.tell(this.view);
  }
  private due = 0;
  soon(wait: number) {
    if (this.ended) return;
    const due = Date.now() + wait;
    if (this.timer && this.due <= due && this.due > Date.now()) return;
    clearTimeout(this.timer);
    this.due = due;
    this.timer = setTimeout(() => { this.timer = undefined; void this.turn(this.here); }, wait);
  }
  private async turn(here: { at: string | null; writing: boolean } | null | undefined): Promise<void> {
    if (this.running) { if (here) this.soon(300); return; }
    if (!navigator.onLine) { this.set({ status: 'offline' }); return; }
    this.running = true;
    const dirty = this.dirty;
    this.dirty = false;
    try {
      const done = await this.note.turn(here, dirty, this.view.canEdit);
      if (!done) return this.end();
      this.failures = 0;
      if (Object.keys(done.answer.puts).length + done.answer.dels.length) this.moved = Date.now();
      if (done.again) this.dirty = true;
      this.set({ ...(here && { people: done.answer.people }), canEdit: done.answer.canEdit, status: this.dirty && done.answer.canEdit ? 'saving' : 'saved', problem: undefined });
    } catch (error) {
      if (dirty) this.dirty = true;
      const status = error instanceof ShareError ? error.status : -1;
      this.failures += 1;
      if (status === 404) { this.set({ gone: true }); this.end(); return; }
      if (status === 403) this.set({ canEdit: false, problem: undefined, status: 'saved' });
      else if (status === 0) this.set({ status: 'offline' });
      else this.set({ status: 'problem', problem: error instanceof Error ? error.message : 'That didn’t work. Try again.' });
    } finally {
      this.running = false;
      if (!this.ended) this.next(here === null);
    }
  }
  private next(left: boolean) {
    if (this.failures) return this.soon(Math.min(60_000, 4_000 * 2 ** this.failures));
    if (this.dirty) return this.soon(300);
    if (!this.here || left || document.visibilityState === 'hidden') return;
    const quiet = Date.now() - this.moved > PACE.quietAfter;
    this.soon(quiet ? PACE.quiet : this.view.people.length ? PACE.together : PACE.alone);
  }
}
