import type { RepoFiles } from '../storage/types';

/** A repository in memory. `meanwhile` runs once, right before the next save: somebody else being faster. */
export class MemoryFiles implements RepoFiles {
  files = new Map<string, string>();
  commits: string[] = [];
  meanwhile: (() => Promise<void> | void) | null = null;
  private version = 0;
  owner = async () => 'user-1';

  async open() {
    const now = new Map(this.files);
    return { id: this.files.size ? String(this.version) : null, has: (path: string) => now.has(path), read: async (paths: readonly string[]) => paths.map((path) => now.get(path) ?? null) };
  }

  async commit(version: { id: string | null }, files: ReadonlyMap<string, string | null>, message: string) {
    const other = this.meanwhile;
    this.meanwhile = null;
    await other?.();
    if ((await this.open()).id !== version.id) return false;
    for (const [path, text] of files) if (text === null) this.files.delete(path); else this.files.set(path, text);
    this.version += 1;
    this.commits.push(message);
    return true;
  }

  json = (path: string) => JSON.parse(this.files.get(path) ?? 'null');
  put(path: string, value: unknown) {
    this.files.set(path, typeof value === 'string' ? value : JSON.stringify(value));
    this.version += 1;
  }
}
