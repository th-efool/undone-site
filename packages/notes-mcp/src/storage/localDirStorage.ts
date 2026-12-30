import { randomUUID } from 'node:crypto';
import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NotesError, sha256, type RepoFiles, type Version } from './types';

const readOrNull = async (file: string): Promise<string | null> => {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
};

/** A folder on this computer, such as a clone of the notes repository. */
export class LocalFiles implements RepoFiles {
  constructor(private readonly root: string) {}

  private at(file: string): string {
    const full = path.resolve(this.root, file);
    if (!full.startsWith(path.resolve(this.root, 'undone') + path.sep)) throw new NotesError(`"${file}" is outside of the notes folder.`);
    return full;
  }

  owner = async () => 'local-user';

  async open(): Promise<Version> {
    const manifest = await readOrNull(this.at('undone/manifest.json'));
    return {
      id: manifest === null ? null : sha256(manifest),
      has: (file) => access(this.at(file)).then(() => true, () => false),
      read: (files) => Promise.all(files.map((file) => readOrNull(this.at(file)))),
    };
  }

  async commit(version: Version, files: ReadonlyMap<string, string | null>): Promise<boolean> {
    if ((await this.open()).id !== version.id) return false;
    // The manifest comes last: until then the old one still describes what is there.
    const all = [...files].sort(([a], [b]) => Number(a.endsWith('/manifest.json')) - Number(b.endsWith('/manifest.json')));
    for (const [file, text] of all) if (text !== null) await this.write(this.at(file), text);
    for (const [file, text] of all) if (text === null) await rm(this.at(file), { force: true });
    return true;
  }

  private async write(file: string, text: string) {
    await mkdir(path.dirname(file), { recursive: true });
    const draft = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(draft, `${JSON.stringify(JSON.parse(text), null, 2)}\n`, 'utf8');
      await rename(draft, file);
    } catch (error) {
      await rm(draft, { force: true });
      throw error;
    }
  }
}
