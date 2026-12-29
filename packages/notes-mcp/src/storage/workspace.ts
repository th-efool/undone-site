import { canonical, hashOf, NotesError, sha256, type Manifest, type NotebookRecord, type NoteRecord, type RepoFiles, type TaskRecord, type Version } from './types';

const MANIFEST = 'undone/manifest.json';
const TASKS = 'undone/schedules/tasks.json';
const SAFE_ID = /^[\w-]{1,160}$/;
const SAFE_PATH = /^undone\/(notebooks|notes|schedules)\/[^/\\]+\.json$/;
const TRIES = 5;

const parse = (text: string | null): unknown => {
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
};
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isEntry = (value: unknown) => record(value) && typeof value.id === 'string' && typeof value.path === 'string';

/** A workspace as it is at one moment. Records are read when they are asked for. */
export class View {
  private readonly records = new Map<string, unknown>();
  /** Files that are listed but can't be read. They are never dropped, only named. */
  readonly unreadable = new Set<string>();

  protected constructor(protected readonly version: Version, readonly manifest: Manifest) {}

  static async open(files: RepoFiles): Promise<View> {
    const { version, manifest } = await View.start(files);
    return new View(version, manifest);
  }

  protected static async start(files: RepoFiles) {
    const [version, owner] = await Promise.all([files.open(), files.owner()]);
    const [text] = version.id === null ? [null] : await version.read([MANIFEST]);
    if (text === null) return { version, manifest: { manifestVersion: 1, workspaceId: owner, notebooks: [], notes: [], canvases: [], assets: [], schedules: [] } as Manifest };
    const manifest = parse(text) as Manifest | null;
    if (!record(manifest) || !Array.isArray(manifest.notebooks) || !Array.isArray(manifest.notes) || !Array.isArray(manifest.assets) || ![...manifest.notebooks, ...manifest.notes].every(isEntry)) {
      throw new NotesError('undone/manifest.json is damaged, so nothing was read or changed. Restore it from the Git history of the notes repository.');
    }
    if (owner !== 'local-user' && manifest.workspaceId !== owner && manifest.workspaceId !== 'local-user') {
      throw new NotesError('This repository holds the notes of another Undone account.');
    }
    return { version, manifest };
  }

  private async load(paths: readonly string[]): Promise<void> {
    const missing = [...new Set(paths)].filter((path) => !this.records.has(path));
    if (!missing.length) return;
    const allowed = missing.filter((path) => SAFE_PATH.test(path) && !path.includes('..'));
    const texts = await this.version.read(allowed);
    allowed.forEach((path, index) => this.records.set(path, parse(texts[index] ?? null)));
    missing.forEach((path) => {
      if (!this.records.has(path)) this.records.set(path, null);
      if (this.records.get(path) === null) this.unreadable.add(path);
    });
  }

  private async all<T extends { id: string }>(entries: readonly { id: string; path: string }[]): Promise<T[]> {
    await this.load(entries.map(({ path }) => path));
    return entries.flatMap(({ id, path }) => {
      const found = this.records.get(path);
      if (record(found) && found.id === id && typeof found.title === 'string') return [found as unknown as T];
      this.unreadable.add(path);
      return [];
    });
  }

  notebooks(): Promise<NotebookRecord[]> {
    return this.all<NotebookRecord>(this.manifest.notebooks);
  }

  notes(): Promise<NoteRecord[]> {
    return this.all<NoteRecord>(this.manifest.notes);
  }

  async notebook(id: string): Promise<NotebookRecord> {
    const [found] = await this.all<NotebookRecord>(this.manifest.notebooks.filter((entry) => entry.id === id));
    if (found) return found;
    throw new NotesError(this.manifest.notebooks.some((entry) => entry.id === id) ? `The file of notebook "${id}" is damaged.` : `There is no notebook "${id}". Call list_notes for the ids.`);
  }

  async note(id: string): Promise<NoteRecord> {
    const [found] = await this.all<NoteRecord>(this.manifest.notes.filter((entry) => entry.id === id));
    if (found) return found;
    throw new NotesError(this.manifest.notes.some((entry) => entry.id === id) ? `The file of note "${id}" is damaged.` : `There is no note "${id}". Call list_notes or search_notes for the ids.`);
  }

  /** All tasks. The app keeps them in one file; versions before 0.3 of this server wrote one file each, which is read too. */
  async tasks(): Promise<TaskRecord[]> {
    const entries = this.manifest.schedules ?? [];
    await this.load(entries.map(({ path }) => path));
    const found = new Map<string, TaskRecord>();
    for (const { path } of entries) {
      const value = this.records.get(path);
      for (const one of Array.isArray(value) ? value : [value]) {
        if (record(one) && typeof one.id === 'string' && typeof one.title === 'string' && typeof one.date === 'string') found.set(one.id, one as unknown as TaskRecord);
        else this.unreadable.add(path);
      }
    }
    return [...found.values()];
  }
}

/** A workspace with changes that aren't saved yet. */
export class Draft extends View {
  private readonly changed = { notebooks: new Map<string, NotebookRecord>(), notes: new Map<string, NoteRecord>() };
  private nextTasks: TaskRecord[] | null = null;
  private said: string[] = [];

  static override async open(files: RepoFiles): Promise<Draft> {
    const { version, manifest } = await View.start(files);
    return new Draft(version, manifest);
  }

  /** A line for the Git history. */
  say(line: string) {
    this.said.push(line.replace(/\s+/g, ' ').slice(0, 120));
  }

  override async notebooks() {
    const kept = (await super.notebooks()).map((one) => this.changed.notebooks.get(one.id) ?? one);
    return [...kept, ...[...this.changed.notebooks.values()].filter(({ id }) => !kept.some((one) => one.id === id))];
  }
  override async notes() {
    const kept = (await super.notes()).map((one) => this.changed.notes.get(one.id) ?? one);
    return [...kept, ...[...this.changed.notes.values()].filter(({ id }) => !kept.some((one) => one.id === id))];
  }
  override async notebook(id: string) {
    return this.changed.notebooks.get(id) ?? super.notebook(id);
  }
  override async note(id: string) {
    return this.changed.notes.get(id) ?? super.note(id);
  }
  override async tasks() {
    return this.nextTasks ?? super.tasks();
  }

  putNotebook(notebook: NotebookRecord) {
    this.changed.notebooks.set(notebook.id, notebook);
  }
  putNote(note: NoteRecord) {
    this.changed.notes.set(note.id, note);
  }
  putTasks(tasks: TaskRecord[]) {
    this.nextTasks = tasks;
  }

  /** Saves everything at once. False when somebody else wrote in between. */
  async save(files: RepoFiles): Promise<boolean> {
    const out = new Map<string, string | null>();
    const manifest: Manifest = { ...this.manifest, notebooks: [...this.manifest.notebooks], notes: [...this.manifest.notes], canvases: [...(this.manifest.canvases ?? [])] };
    const place = <T extends { id: string; path: string; hash: string }>(list: T[], entry: T, value: unknown) => {
      if (!SAFE_ID.test(entry.id)) throw new NotesError(`"${entry.id}" can't be used as an id.`);
      const at = list.findIndex(({ id }) => id === entry.id);
      if (at >= 0 && list[at]!.hash === entry.hash) return;
      if (at >= 0 && list[at]!.path !== entry.path) out.set(list[at]!.path, null);
      if (at >= 0) list[at] = entry;
      else list.push(entry);
      out.set(entry.path, canonical(value));
    };
    for (const one of this.changed.notebooks.values()) place(manifest.notebooks, { id: one.id, path: `undone/notebooks/${one.id}.json`, hash: hashOf(one) }, one);
    for (const one of this.changed.notes.values()) {
      const entry = { id: one.id, path: `undone/notes/${one.id}.json`, hash: hashOf(one), contentType: one.contentType };
      place(manifest.notes, entry, one);
      manifest.canvases = [...manifest.canvases!.filter(({ noteId }) => noteId !== one.id), ...(one.contentType === 'canvas' ? [{ noteId: one.id, path: entry.path, hash: entry.hash }] : [])];
    }

    const old = this.manifest.schedules ?? [];
    const own = old.length === 0 || (old.length === 1 && old[0]!.id === 'tasks' && old[0]!.path === TASKS);
    if (this.nextTasks || !own) {
      const tasks = await this.tasks();
      if ([...this.unreadable].some((path) => old.some((entry) => entry.path === path))) throw new NotesError('The file with the tasks is damaged, so nothing was changed. Restore undone/schedules from the Git history of the notes repository.');
      const text = canonical(tasks);
      manifest.schedules = tasks.length ? [{ id: 'tasks', path: TASKS, hash: sha256(text) }] : [];
      if (tasks.length) out.set(TASKS, text);
      for (const { path } of old) if (SAFE_PATH.test(path) && (path !== TASKS || !tasks.length)) out.set(path, null);
    }

    if (!out.size) return true;
    out.set(MANIFEST, canonical(manifest));
    return files.commit(this.version, out, this.said.length > 1 ? `Claude: ${this.said.length} changes\n\n${this.said.join('\n')}` : `Claude: ${this.said[0] ?? 'change notes'}`);
  }
}

/** One change after another, each on top of what is there by then. When another device was faster, the change is made again on its version. */
export class Workspace {
  private last: Promise<unknown> = Promise.resolve();
  constructor(private readonly files: RepoFiles) {}

  view(): Promise<View> {
    return View.open(this.files);
  }

  change<T>(make: (draft: Draft) => Promise<T>): Promise<T> {
    const turn = this.last.then(async () => {
      for (let n = 0; n < TRIES; n += 1) {
        if (n) await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** n * (0.5 + Math.random())));
        const draft = await Draft.open(this.files);
        const result = await make(draft);
        if (await draft.save(this.files)) return result;
      }
      throw new NotesError('The notes keep changing on another device, so nothing was saved. Try again in a moment.');
    });
    this.last = turn.catch(() => undefined);
    return turn;
  }
}
