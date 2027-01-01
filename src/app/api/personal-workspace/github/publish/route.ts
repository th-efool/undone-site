import { NextRequest, NextResponse } from 'next/server';
import { bytesOf } from '@/src/app/api/notes/shared/respond';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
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
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import {
  GitHubCredentialsUnavailableError,
  githubUnavailableResponse,
  resolveAuthUser,
  resolveCredentials,
  isOwnWorkspace,
  OTHER_ACCOUNT_MESSAGE,
  PUBLIC_REPO_MESSAGE,
} from '../vault';
import { buildPublishCommitMessage } from './commit-message';

/** An asset already uploaded as a Git blob via `POST /assets` (S6). */
interface PublishAssetRef {
  id: string;
  hash: string;
  mimeType: AssetRecord['mimeType'];
  gitSha: string;
}

interface PublishRequestBody {
  expectedRemoteCommitSha?: string | null;
  mutations?: OutboxMutation[];
  assetRefs?: PublishAssetRef[];
  state?: {
    notebooks?: NotebookRecord[];
    notes?: NoteRecord[];
    assets?: AssetRecord[];
    schedules?: ScheduleTaskRecord[];
  };
}

export const maxDuration = 60;

export async function POST(req: NextRequest): Promise<NextResponse> {
  const originCheck = validateMutationOrigin(req);
  if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse as NextResponse;

  const user = await resolveAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const ent = await resolveEntitlementsForUserId(user.id);
  if (!ent.limits.githubSyncAllowed) {
    return NextResponse.json(
      { ok: false, error: 'Sign in with a personal account to sync notes to GitHub.', code: 'GUEST_RESTRICTED' },
      { status: 403 },
    );
  }
  if (!(await countTry('tier-github-publish', user.id, ent.limits.githubPublishesPerHour, 60))) {
    return NextResponse.json(
      { ok: false, error: `GitHub publish rate limit (${ent.limits.githubPublishesPerHour}/hr) reached.`, code: 'TIER_QUOTA_EXCEEDED' },
      { status: 429, headers: { 'Retry-After': '300' } },
    );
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

  if (!credentials.isPrivate) return NextResponse.json({ ok: false, error: PUBLIC_REPO_MESSAGE }, { status: 403 });

  let body: PublishRequestBody;
  try {
    const rawBytes = await bytesOf(req, MAX_PUBLICATION_GROUP_BYTES);
    body = JSON.parse(rawBytes.toString('utf8')) as PublishRequestBody;
  } catch (err) {
    if (err instanceof Error && err.message.includes('too large')) {
      return NextResponse.json({ error: 'Publish request body is too large' }, { status: 413 });
    }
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

  const SAFE_RECORD_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
  const ALLOWED_MIME_TYPES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/apng',
    'image/svg+xml',
    'application/pdf',
    'audio/mpeg',
    'audio/mp3',
    'audio/ogg',
    'audio/wav',
    'audio/webm',
    'audio/mp4',
    'video/mp4',
    'video/webm',
  ]);
  const notebooks = body.state.notebooks || [];
  const notes = body.state.notes || [];
  const assets = body.state.assets || [];
  for (const nb of notebooks) {
    if (!nb || typeof nb.id !== 'string' || !SAFE_RECORD_ID_RE.test(nb.id)) {
      return NextResponse.json({ error: 'Invalid notebook identifier' }, { status: 400 });
    }
  }
  for (const note of notes) {
    if (!note || typeof note.id !== 'string' || !SAFE_RECORD_ID_RE.test(note.id)) {
      return NextResponse.json({ error: 'Invalid note identifier' }, { status: 400 });
    }
  }
  const assetRefs = (body.assetRefs || []).filter(
    (ref) =>
      ref &&
      typeof ref.id === 'string' &&
      SAFE_RECORD_ID_RE.test(ref.id) &&
      typeof ref.mimeType === 'string' &&
      ALLOWED_MIME_TYPES.has(ref.mimeType) &&
      /^[0-9a-f]{64}$/.test(ref.hash) &&
      /^[0-9a-f]{40}$/.test(ref.gitSha),
  );
  try {
    let assetBytes = 0;
    for (const asset of assets) {
      validateAssetRecord(asset, { isChunked: true });
      assetBytes += asset.byteLength;
    }
    const maxPublishBytes = Math.min(MAX_PUBLICATION_GROUP_BYTES, ent.limits.maxGithubPublishBytes);
    if (assetBytes > maxPublishBytes) {
      return NextResponse.json(
        {
          ok: false,
          error: `Workspace assets exceed your ${ent.limits.label} plan limit (${Math.round(maxPublishBytes / 1024)} KB); local edits remain saved.`,
          code: 'TIER_QUOTA_EXCEEDED',
          upgradeUrl: '/settings?tab=billing',
        },
        { status: 413 },
      );
    }
    // With no previous commit every referenced asset must be in this request.
    if (!body.expectedRemoteCommitSha) {
      validateWorkspaceAssetDependencies(notes, [
        ...assets,
        ...assetRefs.map((ref) => ({ id: ref.id, hash: ref.hash }) as AssetRecord),
      ]);
    }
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

    // The client sends only changed records (S5); unchanged ones come from the previous manifest.
    const previous = baseTreeSha ? await readPreviousManifest(client, baseTreeSha) : null;
    if (previous && !isOwnWorkspace(previous.workspaceId, user.id)) {
      return NextResponse.json({ ok: false, error: OTHER_ACCOUNT_MESSAGE }, { status: 409 });
    }
    try {
      const available = [
        ...assets,
        ...assetRefs.map((ref) => ({ id: ref.id, hash: ref.hash })),
        ...(previous?.assets ?? []).map((entry) => ({ id: entry.id, hash: entry.sha256 })),
      ] as AssetRecord[];
      validateWorkspaceAssetDependencies(notes, available);
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : 'Workspace assets failed validation' },
        { status: 400 },
      );
    }
    const previousAssetPaths = new Set((previous?.assets ?? []).map((entry) => entry.path));
    const previousNotebookHash = new Map((previous?.notebooks ?? []).map((entry) => [entry.id, entry]));
    const previousNoteHash = new Map((previous?.notes ?? []).map((entry) => [entry.id, entry]));
    // Bootstrapping an empty repository must happen once, so blobs are created serially until a head exists.
    const blobConcurrency = effectiveExpectedHead ? 4 : 1;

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

    // 1. Assets are content-addressed: skip any already in the previous manifest; reuse
    //    blobs uploaded through `POST /assets`; upload the rest inline.
    const assetPath = (hash: string, mimeType: AssetRecord['mimeType']) =>
      `undone/assets/${hash}.${getExtensionForMimeType(mimeType)}`;
    for (const ref of assetRefs) {
      const path = assetPath(ref.hash, ref.mimeType);
      if (previousAssetPaths.has(path)) continue;
      treeEntries.push({ path, mode: '100644', type: 'blob', sha: ref.gitSha });
      manifestAssets.push({ id: ref.id, path, sha256: ref.hash, gitSha: ref.gitSha, mimeType: ref.mimeType });
    }
    const inlineAssets = assets.filter((asset) => !previousAssetPaths.has(assetPath(asset.hash, asset.mimeType)));
    await mapWithConcurrency(inlineAssets, blobConcurrency, async (asset) => {
      const path = assetPath(asset.hash, asset.mimeType);
      const sha = await createBlobSafe(asset.base64Data);
      treeEntries.push({ path, mode: '100644', type: 'blob', sha });
      manifestAssets.push({ id: asset.id, path, sha256: asset.hash, gitSha: sha, mimeType: asset.mimeType });
    });

    // 2. Notebook JSON files; unchanged ones keep their existing blob in the base tree.
    await mapWithConcurrency(notebooks, blobConcurrency, async (nb) => {
      const content = canonicalJsonStringify(nb);
      const hash = computeSha256(content);
      const path = `undone/notebooks/${nb.id}.json`;
      const prior = previousNotebookHash.get(nb.id);
      if (!prior || prior.hash !== hash || prior.path !== path) {
        const sha = await createBlobSafe(Buffer.from(content, 'utf-8').toString('base64'));
        treeEntries.push({ path, mode: '100644', type: 'blob', sha });
      }
      manifestNotebooks.push({ id: nb.id, path, hash });
    });

    // 3. Note JSON files; unchanged ones keep their existing blob in the base tree.
    await mapWithConcurrency(notes, blobConcurrency, async (note) => {
      const content = canonicalJsonStringify(note);
      const hash = computeSha256(content);
      const path = `undone/notes/${note.id}.json`;
      const prior = previousNoteHash.get(note.id);
      if (!prior || prior.hash !== hash || prior.path !== path) {
        const sha = await createBlobSafe(Buffer.from(content, 'utf-8').toString('base64'));
        treeEntries.push({ path, mode: '100644', type: 'blob', sha });
      }
      manifestNotes.push({ id: note.id, path, hash, contentType: note.contentType });
      if (note.contentType === 'canvas') manifestCanvases.push({ noteId: note.id, path, hash });
    });
    // Parallel creation finishes out of order; keep manifests deterministic.
    manifestNotebooks.sort((a, b) => a.id.localeCompare(b.id));
    manifestNotes.sort((a, b) => a.id.localeCompare(b.id));
    manifestCanvases.sort((a, b) => a.noteId.localeCompare(b.noteId));
    manifestAssets.sort((a, b) => a.path.localeCompare(b.path));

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
    {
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
        perHour: ent.limits.githubPublishesPerHour,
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

    return NextResponse.json({ ok: true, newCommitSha, treeSha, perHour: ent.limits.githubPublishesPerHour });
  } catch (err) {
    console.error('[github/publish] Failed to publish workspace:', err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: 'Failed to publish workspace to GitHub' },
      { status: 500 }
    );
  }
}

async function mapWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const item = items[next++];
      await worker(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

type ExplicitDeletes =Record<'notebook' | 'note' | 'asset' | 'schedule', Set<string>>;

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
