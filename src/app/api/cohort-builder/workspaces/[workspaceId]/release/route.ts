import { z } from 'zod';
import { revalidateTag, revalidatePath } from 'next/cache';
import { getCreationOwner } from '@/src/server/infrastructure/auth/getCreationOwner';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { cohortWorkspaceSchema } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { validateCohortReadiness, CohortReadinessError } from '@/src/modules/cohort-builder/shared/cohort-builder/readiness';
import { releaseWorkspace } from '@/src/modules/cohort-builder/server/cohort-builder/release-service';
import { cohortTag } from '@/src/modules/cohort/server/cohort/public-cohort';
import { EXPLORE_CATALOG_TAG } from '@/src/modules/feed-home/shared/explore/contracts';

export const dynamic = 'force-dynamic';

const MAX_RELEASE_BODY = 64 * 1024;

/** Exact status per release-service error code (never substring matching on messages). */
const releaseErrorStatus: Record<string, number> = {
  WORKSPACE_NOT_FOUND: 404,
  UNAUTHORIZED_OWNER: 403,
  WORKSPACE_ARCHIVED: 410,
  STALE_WORKSPACE: 409,
  CANNOT_DOWNGRADE_PUBLIC_COHORT: 409,
  INVALID_WORKSPACE_DATA: 409,
  EFFECT_HASH_MISMATCH: 409,
};

function releaseErrorCode(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const coded = (error as Error & { code?: unknown }).code;
  if (typeof coded === 'string' && coded) return coded;
  // Domain errors are thrown as `CODE: detail`; take the exact leading code only.
  return /^([A-Z][A-Z_]*)(?::|$)/.exec(error.message)?.[1] ?? null;
}

const releaseRequestSchema = z.object({
  mode: z.enum(['private_activation', 'public_publish']).default('private_activation'),
  operationId: z.string().optional(),
  expectedRevision: z.number().int().nonnegative().optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const { workspaceId } = await params;
  const ownerId = await getCreationOwner();
  const headers = { 'Cache-Control': 'private, no-store' };

  if (!ownerId) {
    return Response.json({ code: 'UNAUTHORIZED' }, { status: 401, headers });
  }

  if (!z.string().uuid().safeParse(workspaceId).success) {
    return Response.json({ code: 'INVALID_WORKSPACE_ID' }, { status: 400, headers });
  }

  const workspaceRow = await prisma.interactionWorkspace.findFirst({
    where: { id: workspaceId, ownerId, domainId: 'cohort', lifecycle: 'active' },
    select: { id: true, snapshot: true, revision: true },
  });

  if (!workspaceRow) {
    return Response.json({ code: 'NOT_FOUND' }, { status: 404, headers });
  }

  try {
    const workspace = cohortWorkspaceSchema.parse(workspaceRow.snapshot);
    const privateReadiness = validateCohortReadiness(workspace, 'private_activation');
    const publicReadiness = validateCohortReadiness(workspace, 'public_publish');

    return Response.json(
      {
        released: workspace.release?.status === 'released',
        release: workspace.release ?? null,
        readiness: {
          private: privateReadiness,
          public: publicReadiness,
        },
        revision: workspaceRow.revision,
      },
      { headers }
    );
  } catch {
    // A snapshot that no longer matches the contract is a data conflict, not a server crash.
    return Response.json({ code: 'INVALID_WORKSPACE_DATA' }, { status: 409, headers });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ code: 'INVALID_ORIGIN' }, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
  }

  const headers = { 'Cache-Control': 'private, no-store' };

  let body: unknown = {};
  try {
    const text = await request.text();
    if (text.length > MAX_RELEASE_BODY) {
      return Response.json({ code: 'INPUT_TOO_LARGE' }, { status: 413, headers });
    }
    if (text.trim()) {
      body = JSON.parse(text);
    }
  } catch {
    return Response.json({ code: 'INVALID_JSON' }, { status: 400, headers });
  }

  const { workspaceId } = await params;
  const ownerId = await getCreationOwner();

  if (!ownerId) {
    return Response.json({ code: 'UNAUTHORIZED' }, { status: 401, headers });
  }

  if (!z.string().uuid().safeParse(workspaceId).success) {
    return Response.json({ code: 'INVALID_WORKSPACE_ID' }, { status: 400, headers });
  }

  const parseResult = releaseRequestSchema.safeParse(body);
  if (!parseResult.success) {
    return Response.json(
      { code: 'INVALID_REQUEST', issues: parseResult.error.issues },
      { status: 400, headers }
    );
  }

  const { mode, operationId, expectedRevision } = parseResult.data;

  try {
    const result = await releaseWorkspace(prisma, {
      workspaceId,
      ownerId,
      mode,
      operationId,
      expectedRevision,
    });

    if (result.receipt.mode === 'public_publish') {
      try {
        revalidateTag(cohortTag(result.receipt.cohortId), 'max');
        revalidatePath(`/cohort/${result.receipt.cohortId}`);
        revalidatePath(`/cohort/${result.receipt.cohortId}/overview`);
        revalidatePath(`/cohort/${result.receipt.cohortId}/questline`);
        revalidatePath(`/cohort/${result.receipt.cohortId}/archives`);
        revalidatePath(`/cohort/${result.receipt.cohortId}/events`);
        revalidatePath(`/cohort/${result.receipt.cohortId}/hall-of-fame`);
        // Expire now, not stale-while-revalidate: a new cohort should be on the next Explore train.
        revalidateTag(EXPLORE_CATALOG_TAG, { expire: 0 });
        revalidatePath('/explore');
        revalidatePath('/sitemap.xml');
      } catch (cacheError) {
        console.error('Failed to revalidate cache after public publish:', cacheError);
      }
    }

    return Response.json(
      {
        success: true,
        receipt: result.receipt,
        revision: result.revision,
      },
      { status: 200, headers }
    );
  } catch (error) {
    if (error instanceof CohortReadinessError) {
      return Response.json(
        {
          code: 'COHORT_NOT_READY',
          message: error.message,
          report: error.report,
        },
        { status: 422, headers }
      );
    }

    const message = (error as Error).message || String(error);
    const code = releaseErrorCode(error);
    const status = code ? releaseErrorStatus[code] : undefined;
    if (code && status) {
      return Response.json({ code, message }, { status, headers });
    }
    if (error instanceof Error && error.name === 'ZodError') {
      return Response.json({ code: 'INVALID_WORKSPACE_DATA' }, { status: 409, headers });
    }

    console.error('Cohort release failed:', error);
    return Response.json(
      { code: 'RELEASE_FAILED', message },
      { status: 500, headers }
    );
  }
}
