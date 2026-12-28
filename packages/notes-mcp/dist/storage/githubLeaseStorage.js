import { mergeCanvasDocs } from '@undone/canvas/collab';
import { parseCanvasDoc } from '@undone/canvas/core';
import { canonicalStringify, sha256Hex, } from './types.js';
export class GitHubLeaseStorage {
    baseUrl;
    mcpKey;
    lease = null;
    blobCache = new Map();
    constructor(baseUrl, mcpKey) {
        this.baseUrl = baseUrl;
        this.mcpKey = mcpKey;
    }
    async getLease() {
        const now = Date.now();
        if (this.lease && new Date(this.lease.expiresAt).getTime() - now > 120_000) {
            return this.lease;
        }
        const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/api/notes/mcp/lease`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${this.mcpKey}`,
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) {
            const err = (await res.json().catch(() => ({})));
            throw new Error(err.error || `Failed to obtain MCP workspace lease (${res.status})`);
        }
        this.lease = (await res.json());
        return this.lease;
    }
    async gh(lease, apiPath, init = {}) {
        const res = await fetch(`https://api.github.com/repos/${lease.repoFullName}${apiPath}`, {
            ...init,
            headers: {
                Authorization: `Bearer ${lease.token}`,
                Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
                'Content-Type': 'application/json',
                ...(init.headers ?? {}),
            },
        });
        if (!res.ok) {
            const text = await res.text().catch(() => '');
            const err = new Error(`GitHub API ${res.status}: ${text}`);
            err.status = res.status;
            throw err;
        }
        return (await res.json());
    }
    async readBlobText(lease, sha) {
        const cached = this.blobCache.get(sha);
        if (cached !== undefined)
            return cached;
        const blob = await this.gh(lease, `/git/blobs/${sha}`);
        const decoded = blob.encoding === 'base64'
            ? Buffer.from(blob.content.replaceAll('\n', ''), 'base64').toString('utf8')
            : blob.content;
        if (this.blobCache.size > 1000)
            this.blobCache.clear();
        this.blobCache.set(sha, decoded);
        return decoded;
    }
    async loadSnapshot() {
        const lease = await this.getLease();
        let headSha = null;
        try {
            const ref = await this.gh(lease, `/git/ref/heads/${encodeURIComponent(lease.defaultBranch)}`);
            headSha = ref.object.sha;
        }
        catch (err) {
            if (err.status === 404 || err.status === 409) {
                headSha = null;
            }
            else {
                throw err;
            }
        }
        if (!headSha) {
            return {
                workspaceId: lease.workspaceId,
                commitSha: null,
                manifest: { manifestVersion: 1, workspaceId: lease.workspaceId, notebooks: [], notes: [], assets: [], schedules: [] },
                notebooks: [],
                notes: [],
                schedules: [],
            };
        }
        const commit = await this.gh(lease, `/git/commits/${headSha}`);
        const tree = await this.gh(lease, `/git/trees/${commit.tree.sha}?recursive=1`);
        const byPath = new Map(tree.tree.filter((t) => t.type === 'blob').map((t) => [t.path, t.sha]));
        const manifestSha = byPath.get('undone/manifest.json');
        const manifest = manifestSha
            ? JSON.parse(await this.readBlobText(lease, manifestSha))
            : { manifestVersion: 1, workspaceId: lease.workspaceId, notebooks: [], notes: [], assets: [], schedules: [] };
        const notebooks = (await Promise.all(manifest.notebooks.map(async (e) => {
            const sha = byPath.get(e.path);
            return sha ? JSON.parse(await this.readBlobText(lease, sha)) : null;
        }))).filter((x) => Boolean(x));
        const notes = (await Promise.all(manifest.notes.map(async (e) => {
            const sha = byPath.get(e.path);
            return sha ? JSON.parse(await this.readBlobText(lease, sha)) : null;
        }))).filter((x) => Boolean(x));
        const schedules = (await Promise.all((manifest.schedules ?? []).map(async (e) => {
            const sha = byPath.get(e.path);
            return sha ? JSON.parse(await this.readBlobText(lease, sha)) : null;
        }))).filter((x) => Boolean(x));
        return { workspaceId: manifest.workspaceId, commitSha: headSha, manifest, notebooks, notes, schedules };
    }
    async commitBatch(batch) {
        const lease = await this.getLease();
        for (let attempt = 0; attempt < 3; attempt++) {
            const current = await this.loadSnapshot();
            const nbMap = new Map(current.notebooks.map((n) => [n.id, n]));
            const noteMap = new Map(current.notes.map((n) => [n.id, n]));
            const schedMap = new Map(current.schedules.map((s) => [s.id, s]));
            const treeEntries = [];
            for (const id of batch.deleteNotebookIds ?? []) {
                nbMap.delete(id);
                treeEntries.push({ path: `undone/notebooks/${id}.json`, mode: '100644', type: 'blob', sha: null });
            }
            for (const id of batch.deleteNoteIds ?? []) {
                noteMap.delete(id);
                treeEntries.push({ path: `undone/notes/${id}.json`, mode: '100644', type: 'blob', sha: null });
            }
            for (const id of batch.deleteScheduleIds ?? []) {
                schedMap.delete(id);
                treeEntries.push({ path: `undone/schedules/${id}.json`, mode: '100644', type: 'blob', sha: null });
            }
            for (const nb of batch.upsertNotebooks ?? []) {
                nbMap.set(nb.id, nb);
                treeEntries.push({ path: `undone/notebooks/${nb.id}.json`, mode: '100644', type: 'blob', content: JSON.stringify(nb, null, 2) });
            }
            for (const note of batch.upsertNotes ?? []) {
                const existing = noteMap.get(note.id);
                let finalNote = note;
                if (attempt > 0 &&
                    existing?.contentType === 'canvas' &&
                    note.contentType === 'canvas' &&
                    existing.canvasData?.doc &&
                    note.canvasData?.doc) {
                    const rParsed = parseCanvasDoc(existing.canvasData.doc);
                    const lParsed = parseCanvasDoc(note.canvasData.doc);
                    if (rParsed.ok && lParsed.ok) {
                        const merged = mergeCanvasDocs(rParsed.doc, lParsed.doc, rParsed.doc);
                        finalNote = { ...note, canvasData: { ...note.canvasData, doc: merged.doc, schemaVersion: 2 } };
                    }
                }
                noteMap.set(finalNote.id, finalNote);
                treeEntries.push({
                    path: `undone/notes/${finalNote.id}.json`,
                    mode: '100644',
                    type: 'blob',
                    content: JSON.stringify(finalNote, null, 2),
                });
            }
            for (const sched of batch.upsertSchedules ?? []) {
                schedMap.set(sched.id, sched);
                treeEntries.push({ path: `undone/schedules/${sched.id}.json`, mode: '100644', type: 'blob', content: JSON.stringify(sched, null, 2) });
            }
            const nextManifest = {
                manifestVersion: 1,
                workspaceId: current.workspaceId,
                notebooks: [...nbMap.values()]
                    .sort((a, b) => a.id.localeCompare(b.id))
                    .map((n) => ({ id: n.id, path: `undone/notebooks/${n.id}.json`, hash: sha256Hex(canonicalStringify(n)) })),
                notes: [...noteMap.values()]
                    .sort((a, b) => a.id.localeCompare(b.id))
                    .map((n) => ({
                    id: n.id,
                    path: `undone/notes/${n.id}.json`,
                    hash: sha256Hex(canonicalStringify(n)),
                    contentType: n.contentType,
                })),
                assets: current.manifest.assets,
                schedules: [...schedMap.values()]
                    .sort((a, b) => a.id.localeCompare(b.id))
                    .map((s) => ({ id: s.id, path: `undone/schedules/${s.id}.json`, hash: sha256Hex(canonicalStringify(s)) })),
            };
            treeEntries.push({
                path: 'undone/manifest.json',
                mode: '100644',
                type: 'blob',
                content: JSON.stringify(nextManifest, null, 2),
            });
            const baseCommit = current.commitSha
                ? await this.gh(lease, `/git/commits/${current.commitSha}`)
                : null;
            const createdTree = await this.gh(lease, '/git/trees', {
                method: 'POST',
                body: JSON.stringify({
                    ...(baseCommit ? { base_tree: baseCommit.tree.sha } : {}),
                    tree: treeEntries,
                }),
            });
            const createdCommit = await this.gh(lease, '/git/commits', {
                method: 'POST',
                body: JSON.stringify({
                    message: batch.commitMessage,
                    tree: createdTree.sha,
                    parents: current.commitSha ? [current.commitSha] : [],
                }),
            });
            try {
                if (current.commitSha) {
                    await this.gh(lease, `/git/refs/heads/${encodeURIComponent(lease.defaultBranch)}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ sha: createdCommit.sha, force: false }),
                    });
                }
                else {
                    await this.gh(lease, '/git/refs', {
                        method: 'POST',
                        body: JSON.stringify({ ref: `refs/heads/${lease.defaultBranch}`, sha: createdCommit.sha }),
                    });
                }
                return {
                    commitSha: createdCommit.sha,
                    snapshot: {
                        workspaceId: nextManifest.workspaceId,
                        commitSha: createdCommit.sha,
                        manifest: nextManifest,
                        notebooks: [...nbMap.values()],
                        notes: [...noteMap.values()],
                        schedules: [...schedMap.values()],
                    },
                };
            }
            catch (err) {
                if (err.status === 422 && attempt < 2) {
                    continue;
                }
                throw err;
            }
        }
        throw new Error('Failed to commit MCP changes after 3 optimistic CAS retries.');
    }
}
