import { NextRequest, NextResponse } from 'next/server';
import { bytesOf } from '@/src/app/api/notes/shared/respond';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { GitHubApiError, GitHubGitDataClient } from '@/src/server/infrastructure/github/personal-workspace';
import { validateAssetRecord } from '@/src/modules/notes/shared/personal-workspace/serialization';
import {
  GitHubCredentialsUnavailableError,
  githubUnavailableResponse,
  resolveAuthUser,
  resolveCredentials,
  PUBLIC_REPO_MESSAGE,
} from '../vault';

export const maxDuration = 30;

/**
 * S6: uploads one asset as a Git blob so publish requests stay small.
 * The returned blob SHA is passed to `publish` as an `assetRefs` entry.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const originCheck = validateMutationOrigin(req);
  if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse as NextResponse;

  const user = await resolveAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const ent = await resolveEntitlementsForUserId(user.id);
  if (!ent.limits.githubSyncAllowed) {
    return NextResponse.json(
      { ok: false, error: 'Sign in with a personal account to sync notes to GitHub.', code: 'GUEST_RESTRICTED' },
      { status: 403 },
    );
  }
  if (!(await countTry('tier-github-assets', user.id, Math.max(30, ent.limits.githubPublishesPerHour * 10), 60))) {
    return NextResponse.json(
      { ok: false, error: 'GitHub asset upload rate limit reached.', code: 'TIER_QUOTA_EXCEEDED' },
      { status: 429 },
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
    return NextResponse.json({ error: 'Not connected to GitHub personal workspace' }, { status: 400 });
  }

  if (!credentials.isPrivate) return NextResponse.json({ ok: false, error: PUBLIC_REPO_MESSAGE }, { status: 403 });

  let asset;
  try {
    const rawBytes = await bytesOf(req, 10 * 1024 * 1024);
    const body = JSON.parse(rawBytes.toString('utf8')) as { asset?: unknown };
    asset = validateAssetRecord(body?.asset, { isChunked: true });
  } catch (err) {
    if (err instanceof Error && err.message.includes('too large')) {
      return NextResponse.json({ ok: false, error: 'Asset payload too large' }, { status: 413 });
    }
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Invalid asset' },
      { status: 400 },
    );
  }

  try {
    const client = new GitHubGitDataClient({ token: credentials.token, repoFullName: credentials.repoFullName });
    let gitSha: string;
    try {
      gitSha = await client.createBlob(asset.base64Data);
    } catch (err) {
      // An empty repository rejects blob creation until it has a first commit.
      if (!(err instanceof GitHubApiError) || err.status !== 409) throw err;
      await client.bootstrapEmptyRepo();
      gitSha = await client.createBlob(asset.base64Data);
    }
    return NextResponse.json({ ok: true, id: asset.id, hash: asset.hash, gitSha });
  } catch (err) {
    console.error('[github/assets] Failed to upload asset:', err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { ok: false, error: 'Failed to upload asset' },
      { status: 502 },
    );
  }
}
