import { createServer, type Server } from 'node:http';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import './useDom';
import { GitHubFiles } from '../storage/githubLeaseStorage';
import { LocalFiles } from '../storage/localDirStorage';
import { sha256 as long } from '../storage/types';
import { Workspace } from '../storage/workspace';
import { runNotesTool } from '../tools/index';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

/** As much of GitHub as notes need, with its habits: no trees before a first commit, no removing what isn't there, no skipping ahead. */
/** GitHub's own ids have 40 characters; anything else is never asked for. */
const sha256 = (text: string) => long(text).slice(0, 40);

class FakeGitHub {
  blobs = new Map<string, string>();
  trees = new Map<string, Map<string, string>>();
  commits = new Map<string, { tree: string; parents: string[]; message: string }>();
  head: string | null = null;
  truncated = false;
  refuse: { status: number; message: string } | null = null;
  asked: string[] = [];
  beforeRef: (() => void) | null = null;
  server!: Server;

  private blob(text: string) { const sha = sha256(text); this.blobs.set(sha, text); return sha; }
  private tree(files: Map<string, string>) { const sha = sha256(JSON.stringify([...files])); this.trees.set(sha, files); return sha; }
  commit(files: Map<string, string>, message: string, parents = this.head ? [this.head] : []) { const tree = this.tree(files); const sha = sha256(tree + message + parents + this.commits.size); this.commits.set(sha, { tree, parents, message }); return sha; }
  files = () => (this.head ? this.trees.get(this.commits.get(this.head)!.tree)! : new Map<string, string>());
  text = (file: string) => this.blobs.get(this.files().get(file)!)!;
  write(file: string, text: string) { this.head = this.commit(new Map([...this.files(), [file, this.blob(text)]]), 'elsewhere'); }

  answer(method: string, url: string, token: string, body: Any): [number, unknown] {
    this.asked.push(`${method} ${url}`);
    if (this.refuse) { const { status, message } = this.refuse; this.refuse = null; return [status, { message }]; }
    if (token === 'old') return [401, { message: 'Bad credentials' }];
    if (url === '/graphql') return [200, { data: { repository: Object.fromEntries([...body.query.matchAll(/(b\d+):object\(oid:"(\w+)"\)/g)].map(([, name, sha]: string[]) => [name, { text: this.blobs.get(sha!)!.length > 5000 ? null : this.blobs.get(sha!), isTruncated: this.blobs.get(sha!)!.length > 5000 }])) } }];
    const at = url.replace('/repos/me/notes', '');
    if (at === '/git/ref/heads/feature/x') return this.head ? [200, { object: { sha: this.head } }] : [409, { message: 'Git Repository is empty.' }];
    if (at === '/contents/README.md') { if (this.head) return [422, {}]; this.head = this.commit(new Map([['README.md', this.blob(Buffer.from(body.content, 'base64').toString())]]), body.message); return [201, { commit: { sha: this.head } }]; }
    if (!this.head) return [409, { message: 'Git Repository is empty.' }];
    if (at.startsWith('/git/commits/')) return [200, { tree: { sha: this.commits.get(at.slice(13))!.tree } }];
    if (at.startsWith('/git/trees/')) return [200, { truncated: this.truncated, tree: [...this.trees.get(at.slice(11).split('?')[0]!)!].map(([file, sha]) => ({ path: file, sha, type: 'blob' })) }];
    if (at.startsWith('/git/blobs/')) return [200, { content: Buffer.from(this.blobs.get(at.slice(11))!).toString('base64') }];
    if (at === '/git/trees') {
      const files = new Map(this.trees.get(body.base_tree)!);
      for (const one of body.tree) if (one.sha === null) { if (!files.delete(one.path)) return [422, { message: 'GitRPC::BadObjectState' }]; } else files.set(one.path, this.blob(one.content));
      return [201, { sha: this.tree(files) }];
    }
    if (at === '/git/commits') { const sha = sha256(JSON.stringify(body) + this.commits.size); this.commits.set(sha, body); return [201, { sha }]; }
    if (at === '/git/refs/heads/feature/x') {
      this.beforeRef?.(); this.beforeRef = null;
      if (this.commits.get(body.sha)!.parents[0] !== this.head) return [422, { message: 'Update is not a fast forward' }];
      this.head = body.sha; return [200, {}];
    }
    return [404, { message: 'Not Found' }];
  }

  async start() {
    this.server = createServer(async (request, response) => {
      const parts: Buffer[] = [];
      for await (const part of request) parts.push(part as Buffer);
      const [status, body] = this.answer(request.method!, request.url!, (request.headers.authorization ?? '').slice(7), parts.length ? JSON.parse(Buffer.concat(parts).toString()) : null);
      response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    });
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
}

describe('a repository on GitHub', () => {
  let hub: FakeGitHub;
  let workspace: Workspace;
  let tokens: string[];
  const run = (name: string, args: unknown = {}): Promise<Any> => runNotesTool(workspace, name, args);
  beforeEach(async () => {
    hub = new FakeGitHub();
    const api = await hub.start();
    tokens = ['new'];
    workspace = new Workspace(new GitHubFiles(async () => ({ token: tokens.length > 1 ? tokens.shift()! : tokens[0]!, repoFullName: 'me/notes', defaultBranch: 'feature/x', workspaceId: 'user-1', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }), api));
  });
  afterEach(() => new Promise((resolve) => hub.server.close(resolve)));

  it('starts in an empty repository and makes one commit for each change', async () => {
    expect((await run('list_notes')).total).toBe(0);
    const note = await run('create_note', { title: 'First', markdown: 'x' });
    expect(hub.commits.get(hub.head!)!.message).toBe('Claude: create "First"');
    expect(hub.files().size).toBe(4);
    expect([...hub.files().keys()]).toEqual(expect.arrayContaining(['README.md', 'undone/manifest.json', `undone/notes/${note.id}.json`, expect.stringMatching(/^undone\/notebooks\/nb-/)]));
  });

  it('loses nothing when somebody else saves at the same moment', async () => {
    const note = await run('create_note', { title: 'First', markdown: 'x' });
    hub.beforeRef = () => hub.write('photo.txt', 'theirs');
    await run('edit_note', { noteId: note.id, addMarkdown: 'y' });
    expect(hub.text('photo.txt')).toBe('theirs');
    expect(hub.text(`undone/notes/${note.id}.json`)).toContain('"y"');
  });

  it('reads many files with few questions, also big ones, and asks for none twice', async () => {
    for (let n = 0; n < 7; n += 1) await run('create_note', { title: `N${n}`, markdown: `${n} ${'long '.repeat(n === 3 ? 3000 : 1)}` });
    const fresh = new Workspace(new GitHubFiles(async () => ({ token: 'new', repoFullName: 'me/notes', defaultBranch: 'feature/x', workspaceId: 'user-1', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }), `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`));
    expect(((await runNotesTool(fresh, 'list_notes', {})) as Any).total).toBe(7);
    hub.asked = [];
    await runNotesTool(fresh, 'list_notes', {});
    expect(hub.asked).toHaveLength(3);
  });

  it('asks for new leave once when the old one ended, and says plainly what is wrong otherwise', async () => {
    tokens = ['old', 'new'];
    expect((await run('list_notes')).total).toBe(0);
    await run('create_note', { title: 'First', markdown: 'x' });
    hub.refuse = { status: 403, message: 'API rate limit exceeded' };
    await expect(run('list_notes')).rejects.toThrow('slow down');
    hub.truncated = true;
    await expect(run('create_note', { title: 'Second' })).rejects.toThrow('too many files');
  });
});

describe('a folder', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'undone-notes-')); });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('keeps notes there and leaves nothing half written', async () => {
    const workspace = new Workspace(new LocalFiles(dir));
    const note = (await runNotesTool(workspace, 'create_note', { title: 'First', markdown: 'x' })) as Any;
    await runNotesTool(workspace, 'edit_tasks', { steps: [{ do: 'add', title: 'T', date: '2027-01-01' }] });
    expect((await readdir(dir, { recursive: true })).filter((file) => file.endsWith('.tmp'))).toEqual([]);
    expect(JSON.parse(await readFile(path.join(dir, 'undone/manifest.json'), 'utf8'))).toMatchObject({ workspaceId: 'local-user', notes: [{ id: note.id }], schedules: [{ id: 'tasks' }] });
  });

  it('notices what another program wrote in between', async () => {
    const files = new LocalFiles(dir);
    const workspace = new Workspace(files);
    await runNotesTool(workspace, 'create_note', { title: 'First', markdown: 'x' });
    const version = await files.open();
    await writeFile(path.join(dir, 'undone/manifest.json'), '{}');
    expect(await files.commit(version, new Map([['undone/manifest.json', '{}']]))).toBe(false);
  });
});
