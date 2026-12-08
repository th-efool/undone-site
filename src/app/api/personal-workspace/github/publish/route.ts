import { NextRequest, NextResponse } from 'next/server';
import {
  GitHubGitDataClient,
  GitHubApiError,
  TreeEntryInput,
} from '@/src/server/infrastructure/github/personal-workspace';
import {
  NotebookRecord,
  NoteRecord,
  AssetRecord,
  ScheduleTaskRecord,
  OutboxMutation,
  WorkspaceManifest,
  ManifestNotebookEntry,
  ManifestNoteEntry,
  ManifestCanvasEntry,
  ManifestAssetEntry,
  ManifestScheduleEntry,
  workspaceManifestSchema,
} from '@/src/modules/notes/shared/personal-workspace/contracts';
import {
  canonicalJsonStringify,
  computeSha256,
  MAX_PUBLICATION_GROUP_BYTES,
  validateAssetRecord,
  validateWorkspaceAssetDependencies,
} from '@/src/modules/notes/shared/personal-workspace/serialization';
import { getExtensionForMimeType } from '@/src/modules/notes/shared/personal-workspace/media';
import {
  GitHubCredentialsUnavailableError,
  githubUnavailableResponse,
  resolveAuthUser,
  resolveCredentials,
} from '../vault';
import { buildPublishCommitMessage } from './commit-message';

interface PublishRequestBody {
  expectedRemoteCommitSha?: string | null;
  mutations?: OutboxMutation[];
  state?: {
    notebooks?: NotebookRecord[];
    notes?: NoteRecord[];
    assets?: AssetRecord[];
    schedules?: ScheduleTaskRecord[];
  };
}

export const maxDuration = 60;

export async function POST(req: NextRequest): Promise<NextResponse> {
  const user = await resolveAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let credentials: Awaited<ReturnType<typeof resolveCredentials>>;
  try {
    credentials = await resolveCredentials(req, user.id);
  } catch (err) {
    if (err instanceof GitHubCredentialsUnavailableError) return githubUnavailableResponse(err);
    throw err;
  }
  if (!credentials) {
    return NextResponse.json(
      { error: 'Not connected to GitHub personal workspace' },
      { status: 400 }
    );
  }

  let body: PublishRequestBody;
  try {
    body = (await req.json()) as PublishRequestBody;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400 }
    );
  }

  if (!body || !body.state) {
    return NextResponse.json(
      { error: 'Invalid publish request: missing state' },
      { status: 400 }
    );
  }

  if (!Object.prototype.hasOwnProperty.call(body, 'expectedRemoteCommitSha')) {
    return NextResponse.json(
      { error: 'expectedRemoteCommitSha is required for safe publication' },
      { status: 400 },
    );
  }

  const notebooks = body.state.notebooks || [];
  const notes = body.state.notes || [];
  const assets = body.state.assets || [];
  try {
    let assetBytes = 0;
    for (const asset of assets) {
      validateAssetRecord(asset, { isChunked: true });
      assetBytes += asset.byteLength;
    }
    if (assetBytes > MAX_PUBLICATION_GROUP_BYTES) {
      return NextResponse.json({ ok: false, error: 'Workspace assets exceed the supported publication size; local edits remain available.' }, { status: 413 });
    }
    validateWorkspaceAssetDependencies(notes, assets);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Workspace assets failed validation' },
      { status: 400 },
    );
  }

  try {
    const client = new GitHubGitDataClient({
      token: credentials.token,
      repoFullName: credentials.repoFullName,
    });
    const refName = `refs/heads/${credentials.defaultBranch}`;
    const expectedHead = body.expectedRemoteCommitSha ?? null;
    const currentHead = await client.getRef(refName);
    if (currentHead !== expectedHead) {
      return NextResponse.json(
        { ok: false, conflict: true, currentRemoteCommitSha: currentHead, error: 'Remote ref has moved' },
        { status: 422 },
      );
    }
    let effectiveExpectedHead = expectedHead;
    let baseTreeSha: string | null = null;
    if (effectiveExpectedHead) {
      const parentCommit = await client.getCommit(effectiveExpectedHead);
      if (!parentCommit?.treeSha) {
        return NextResponse.json(
          { ok: false, conflict: true, currentRemoteCommitSha: currentHead, error: 'Expected remote commit is unavailable' },
          { status: 422 },
        );
      }
      baseTreeSha = parentCommit.treeSha;
    }

    const createBlobSafe = async (contentBase64: string): Promise<string> => {
      try {
        return await client.createBlob(contentBase64);
      } catch (err) {
        if (err instanceof GitHubApiError && err.status === 409 && !effectiveExpectedHead) {
          const bootstrappedSha = await client.bootstrapEmptyRepo();
          effectiveExpectedHead = bootstrappedSha;
          const bootstrappedCommit = await client.getCommit(bootstrappedSha);
          baseTreeSha = bootstrappedCommit?.treeSha ?? null;
          return await client.createBlob(contentBase64);
        }
        throw err;
      }
    };

    const treeEntries: TreeEntryInput[] = [];
    const manifestNotebooks: ManifestNotebookEntry[] = [];
    const manifestNotes: ManifestNoteEntry[] = [];
    const manifestCanvases: ManifestCanvasEntry[] = [];
    const manifestAssets: ManifestAssetEntry[] = [];
    const manifestSchedules: ManifestScheduleEntry[] = [];

    // 1. Upload new asset blobs
    for (const asset of assets) {
      const ext = getExtensionForMimeType(asset.mimeType);
      const path = `undone/assets/${asset.hash}.${ext}`;
      const sha = await createBlobSafe(asset.base64Data);

      treeEntries.push({
        path,
        mode: '100644',
        type: 'blob',
        sha,
      });

      manifestAssets.push({
        id: asset.id,
        path,
        sha256: asset.hash,
        gitSha: sha,
        mimeType: asset.mimeType,
      });
    }

    // 2. Build notebook JSON files & blobs
    for (const nb of notebooks) {
      const content = canonicalJsonStringify(nb);
      const base64Data = Buffer.from(content, 'utf-8').toString('base64');
      const sha = await createBlobSafe(base64Data);
      const path = `undone/notebooks/${nb.id}.json`;

      treeEntries.push({
        path,
        mode: '100644',
        type: 'blob',
        sha,
      });

      manifestNotebooks.push({
        id: nb.id,
        path,
        hash: computeSha256(content),
      });
    }

    // 3. Build note JSON files & blobs
    for (const note of notes) {
      const content = canonicalJsonStringify(note);
      const base64Data = Buffer.from(content, 'utf-8').toString('base64');
      const sha = await createBlobSafe(base64Data);
      const path = `undone/notes/${note.id}.json`;

      treeEntries.push({
        path,
        mode: '100644',
        type: 'blob',
        sha,
      });

      const hash = computeSha256(content);
      manifestNotes.push({
        id: note.id,
        path,
        hash,
        contentType: note.contentType,
      });

      if (note.contentType === 'canvas') {
        manifestCanvases.push({
          noteId: note.id,
          path,
          hash,
        });
      }
    }

    // 4. Build schedule tasks JSON blob
    const schedules = body.state.schedules || [];
    if (schedules.length > 0) {
      const schedContent = canonicalJsonStringify(schedules);
      const base64Data = Buffer.from(schedContent, 'utf-8').toString('base64');
      const sha = await createBlobSafe(base64Data);
      const path = 'undone/schedules/tasks.json';

      treeEntries.push({
        path,
        mode: '100644',
        type: 'blob',
        sha,
      });

      manifestSchedules.push({
        id: 'tasks',
        path,
        hash: computeSha256(schedContent),
      });
    }

    // 5. Merge with the previous manifest. A publishing client may hold a stale view
    //    (another tab or device created records it has not loaded yet), so records absent
    //    from the payload are preserved. Only explicit delete mutations remove records.
    const deletedIds = collectExplicitDeletes(body.mutations);
    const removedPaths: string[] = [];
    if (baseTreeSha) {
      const previous = await readPreviousManifest(client, baseTreeSha);
      if (previous) {
        const keepNotebookIds = new Set(manifestNotebooks.map((entry) => entry.id));
        for (const entry of previous.notebooks) {
          if (keepNotebookIds.has(entry.id)) continue;
          if (deletedIds.notebook.has(entry.id)) removedPaths.push(entry.path);
          else manifestNotebooks.push(entry);
        }
        const keepNoteIds = new Set(manifestNotes.map((entry) => entry.id));
        for (const entry of previous.notes) {
          if (keepNoteIds.has(entry.id)) continue;
          if (deletedIds.note.has(entry.id)) {
            removedPaths.push(entry.path);
          } else {
            manifestNotes.push(entry);
            const canvas = previous.canvases?.find((item) => item.noteId === entry.id);
            if (canvas) manifestCanvases.push(canvas);
          }
        }
        // Assets are content-addressed and may be shared; keep previous entries. Orphaned
        // asset blobs are harmless and can be garbage-collected in a later phase.
        const keepAssetPaths = new Set(manifestAssets.map((entry) => entry.path));
        for (const entry of previous.assets) {
          if (!keepAssetPaths.has(entry.path)) manifestAssets.push(entry);
        }
        if (manifestSchedules.length === 0 && previous.schedules?.length) {
          if (deletedIds.schedule.size > 0) {
            removedPaths.push(...previous.schedules.map((entry) => entry.path));
          } else {
            manifestSchedules.push(...previous.schedules);
          }
        }
      }
    }

    const manifest: WorkspaceManifest = {
      manifestVersion: 1,
      workspaceId: user.id,
      notebooks: manifestNotebooks,
      notes: manifestNotes,
      canvases: manifestCanvases.length > 0 ? manifestCanvases : undefined,
      assets: manifestAssets,
      schedules: manifestSchedules.length > 0 ? manifestSchedules : undefined,
    };
    const manifestContent = canonicalJsonStringify(manifest);
    const manifestSha = await createBlobSafe(
      Buffer.from(manifestContent, 'utf-8').toString('base64')
    );

    treeEntries.push({
      path: 'undone/manifest.json',
      mode: '100644',
      type: 'blob',
      sha: manifestSha,
    });

    // 6. Remove only the files of explicitly deleted records from the base tree.
    const writtenPaths = new Set(treeEntries.map((entry) => entry.path));
    for (const path of new Set(removedPaths)) {
      if (writtenPaths.has(path)) continue;
      treeEntries.push({ path, mode: '100644', type: 'blob', sha: null });
    }

    // 7. Create tree
    const treeSha = await client.createTree(
      baseTreeSha,
      treeEntries
    );

    // Guard against no-op commits when the resulting Git tree is identical to the parent commit's tree
    if (effectiveExpectedHead && baseTreeSha && treeSha === baseTreeSha) {
      return NextResponse.json({
        ok: true,
        newCommitSha: effectiveExpectedHead,
        treeSha,
        noOp: true,
      });
    }

    // 7. Create commit with descriptive message when mutations are present
    const parentShas = effectiveExpectedHead ? [effectiveExpectedHead] : [];
    const commitMessage = buildPublishCommitMessage(body.mutations, {
      notebooks,
      notes,
      assets,
      schedules,
    });
    const newCommitSha = await client.createCommit(
      commitMessage,
      treeSha,
      parentShas
    );

    // 8. Update ref
    const refUpdate = await client.updateRef(refName, newCommitSha, { expectedSha: effectiveExpectedHead });

    if (!refUpdate.ok) {
      if (refUpdate.status === 422) {
        const currentSha = await client.getRef(`refs/heads/${credentials.defaultBranch}`);
        return NextResponse.json(
          {
            ok: false,
            conflict: true,
            currentRemoteCommitSha: currentSha,
            error: 'Remote ref has moved',
          },
          { status: 422 }
        );
      }

      return NextResponse.json(
        { ok: false, error: refUpdate.error || 'Failed to update remote ref' },
        { status: refUpdate.status || 500 }
      );
    }

    return NextResponse.json({ ok: true, newCommitSha, treeSha });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to publish workspace to GitHub' },
      { status: 500 }
    );
  }
}

type ExplicitDeletes = Record<'notebook' | 'note' | 'asset' | 'schedule', Set<string>>;

function collectExplicitDeletes(mutations: OutboxMutation[] | undefined): ExplicitDeletes {
  const result: ExplicitDeletes = {
    notebook: new Set(),
    note: new Set(),
    asset: new Set(),
    schedule: new Set(),
  };
  for (const mutation of mutations ?? []) {
    if (mutation.mutationType === 'delete') result[mutation.entityType]?.add(mutation.entityId);
  }
  return result;
}

async function readPreviousManifest(
  client: GitHubGitDataClient,
  baseTreeSha: string,
): Promise<WorkspaceManifest | null> {
  // Failures here must abort the publish: guessing would either resurrect or drop records.
  const items = await client.getTree(baseTreeSha, true);
  const manifestItem = items?.find((item) => item.path === 'undone/manifest.json');
  if (!manifestItem) return null;
  const blob = await client.getBlob(manifestItem.sha);
  if (!blob?.contentBase64) throw new Error('Previous workspace manifest blob is missing');
  const parsed = workspaceManifestSchema.safeParse(
    JSON.parse(Buffer.from(blob.contentBase64, 'base64').toString('utf-8')),
  );
  if (!parsed.success) throw new Error('Previous workspace manifest is invalid');
  return parsed.data;
}
