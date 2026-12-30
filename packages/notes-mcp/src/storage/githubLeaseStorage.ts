import { NotesError, type RepoFiles, type Version } from './types';

/** Leave to read and write one repository for a while. */
export interface Lease {
  token: string;
  repoFullName: string;
  defaultBranch: string;
  workspaceId: string;
  expiresAt: string;
}

class GitHubFault extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Blobs never change, so what was read once is kept. Shared by all requests of a server, hence the repository in the key. */
const kept = new Map<string, string>();
let keptSize = 0;
const MOST = 32 * 1024 * 1024;
function keep(key: string, text: string) {
  if (text.length > MOST / 8 || kept.has(key)) return;
  kept.set(key, text);
  keptSize += text.length;
  for (const [old, value] of kept) {
    if (keptSize <= MOST) break;
    kept.delete(old);
    keptSize -= value.length;
  }
}

async function inTurns<T>(items: readonly T[], most: number, run: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(most, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item);
  }));
}

const branchPath = (branch: string) => branch.split('/').map(encodeURIComponent).join('/');

/** Asks Undone for leave to work on the repository that belongs to a key. */
export function leaseFrom(site: string, key: string): () => Promise<Lease> {
  return async () => {
    const answer = await fetch(`${site.replace(/\/$/, '')}/api/notes/mcp/lease`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) })
      .catch(() => { throw new NotesError(`Undone can't be reached at ${site}. Check the connection and try again.`); });
    const body = (await answer.json().catch(() => ({}))) as Partial<Lease> & { error?: string };
    if (!answer.ok || !body.token) throw new NotesError(body.error || `Undone didn't open the notes (${answer.status}).`);
    return body as Lease;
  };
}

/** The notes repository on GitHub. Every change is one commit, made only on top of the version it was based on. */
export class GitHubFiles implements RepoFiles {
  private lease: Promise<Lease> | null = null;
  constructor(private readonly ask: () => Promise<Lease>, private readonly api = 'https://api.github.com') {}

  private async leave(): Promise<Lease> {
    const now = this.lease && (await this.lease.catch(() => null));
    if (now && Date.parse(now.expiresAt) - Date.now() > 120_000) return now;
    this.lease = this.ask();
    return this.lease;
  }

  private async call<T>(path: string, body?: { method: string; json: unknown }, again = true): Promise<T> {
    const { token, repoFullName } = await this.leave();
    const answer = await fetch(`${this.api}${path.replace('{repo}', `/repos/${repoFullName}`)}`, {
      method: body?.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'undone-notes-mcp', ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body.json) }),
      signal: AbortSignal.timeout(30_000),
    }).catch(() => { throw new NotesError('GitHub can\'t be reached, so nothing was read or saved. Try again in a moment.'); });
    if (answer.ok) return (await answer.json()) as T;
    if (answer.status === 401 && again) {
      this.lease = null;
      return this.call(path, body, false);
    }
    const { message = '' } = (await answer.json().catch(() => ({}))) as { message?: string };
    if (answer.status === 429 || (answer.status === 403 && /rate limit/i.test(message))) throw new NotesError('GitHub asks to slow down. Try again in a few minutes.');
    if (answer.status === 401 || answer.status === 403) throw new NotesError('Undone may no longer open the notes repository. Connect GitHub again in Undone Notes.');
    throw new GitHubFault(answer.status, `GitHub answered ${answer.status}${message ? `: ${message.slice(0, 200)}` : ''}`);
  }

  owner = async () => (await this.leave()).workspaceId;

  async open(): Promise<Version> {
    const { defaultBranch, repoFullName } = await this.leave();
    let head: string | null;
    try {
      head = (await this.call<{ object: { sha: string } }>(`{repo}/git/ref/heads/${branchPath(defaultBranch)}`)).object.sha;
    } catch (error) {
      // 409: a repository without a single commit.
      if (!(error instanceof GitHubFault) || (error.status !== 404 && error.status !== 409)) throw error;
      head = null;
    }
    if (!head) return { id: null, has: () => false, read: async (files) => files.map(() => null) };

    const { tree } = await this.call<{ tree: { sha: string } }>(`{repo}/git/commits/${head}`);
    const list = await this.call<{ truncated?: boolean; tree: { path: string; sha: string; type: string }[] }>(`{repo}/git/trees/${tree.sha}?recursive=1`);
    if (list.truncated) throw new NotesError('The notes repository holds too many files to be read this way.');
    const shas = new Map(list.tree.filter(({ type }) => type === 'blob').map(({ path, sha }) => [path, sha]));
    return { id: head, has: (file) => shas.has(file), read: (files) => this.blobs(repoFullName, files.map((file) => shas.get(file) ?? null)) };
  }

  /** Many at once with one question, and the big ones, which that leaves out, one by one. */
  private async blobs(repo: string, shas: readonly (string | null)[]): Promise<(string | null)[]> {
    const got = new Map<string, string>();
    const missing = [...new Set(shas)].filter((sha): sha is string => {
      const text = sha ? kept.get(`${repo}:${sha}`) : undefined;
      if (sha && text !== undefined) got.set(sha, text);
      return Boolean(sha) && text === undefined;
    });
    const take = (sha: string, text: string) => {
      got.set(sha, text);
      keep(`${repo}:${sha}`, text);
    };
  const validMissing = missing.filter((sha) => /^[0-9a-f]{40}$/i.test(sha));
    if (validMissing.length > 4) {
      const [owner, name] = repo.split('/');
      const groups = Array.from({ length: Math.ceil(validMissing.length / 60) }, (_, n) => validMissing.slice(n * 60, n * 60 + 60));
      await inTurns(groups, 3, async (group) => {
        const query = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${group.map((sha, n) => `b${n}:object(oid:"${sha}"){...on Blob{text isTruncated}}`).join('')}}}`;
        const answer = await this.call<{ data?: { repository?: Record<string, { text?: string | null; isTruncated?: boolean } | null> } }>('/graphql', { method: 'POST', json: { query, variables: { owner, name } } }).catch((error: unknown) => {
          if (error instanceof NotesError) throw error;
          return null;
        });
        group.forEach((sha, n) => {
          const blob = answer?.data?.repository?.[`b${n}`];
          if (typeof blob?.text === 'string' && !blob.isTruncated) take(sha, blob.text);
        });
      });
    }
    await inTurns(validMissing.filter((sha) => !got.has(sha)), 8, async (sha) => {
      const { content } = await this.call<{ content: string }>(`{repo}/git/blobs/${sha}`);
      take(sha, Buffer.from(content, 'base64').toString('utf8'));
    });
    return shas.map((sha) => (sha ? got.get(sha) ?? null : null));
  }

  async commit(version: Version, files: ReadonlyMap<string, string | null>, message: string): Promise<boolean> {
    const { defaultBranch, repoFullName } = await this.leave();
    let head = version.id;
    if (!head) {
      // GitHub takes no trees or commits before there is a first file.
      try {
        const made = await this.call<{ commit: { sha: string } }>('{repo}/contents/README.md', {
          method: 'PUT', json: { message: 'Start the notes repository', branch: defaultBranch, content: Buffer.from(`# ${repoFullName.split('/')[1]}\n\nPersonal workspace synchronized by Undone.\n`).toString('base64') },
        });
        head = made.commit.sha;
      } catch (error) {
        if (error instanceof GitHubFault && (error.status === 409 || error.status === 422)) return false;
        throw error;
      }
    }
    const { tree: base } = await this.call<{ tree: { sha: string } }>(`{repo}/git/commits/${head}`);
    const entries: { path: string; mode: '100644'; type: 'blob'; content?: string; sha?: null }[] = [];
    for (const [path, text] of files) {
      // GitHub refuses to remove what isn't there.
      if (text === null && !(await version.has(path))) continue;
      entries.push({ path, mode: '100644', type: 'blob', ...(text === null ? { sha: null } : { content: text }) });
    }
    const tree = await this.call<{ sha: string }>('{repo}/git/trees', { method: 'POST', json: { base_tree: base.sha, tree: entries } });
    const commit = await this.call<{ sha: string }>('{repo}/git/commits', { method: 'POST', json: { message, tree: tree.sha, parents: [head] } });
    try {
      await this.call(`{repo}/git/refs/heads/${branchPath(defaultBranch)}`, { method: 'PATCH', json: { sha: commit.sha, force: false } });
      return true;
    } catch (error) {
      if (error instanceof GitHubFault && (error.status === 409 || error.status === 422)) return false;
      throw error;
    }
  }
}
