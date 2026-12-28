import { getCreationOwner, resolveCreationOwner } from '@/src/server/infrastructure/auth/getCreationOwner';
import { acceptCohortIntake } from '@/src/server/infrastructure/db/postgres/cohort-intake';
import { cohortIntakeEnabled } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import { dispatchInteractionExecution } from '@/src/server/interaction-dispatch.runtime';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { devLogger } from '@/src/shared/lib/dev-logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET() {
  const logger = devLogger.scoped('CohortIntakeRoute:GET');
  const ownerId = await getCreationOwner();
  const enabled = ownerId ? cohortIntakeEnabled(ownerId, process.env) : process.env.INTERACTION_COHORT_V2_ENABLED === '1';
  logger.debug(`Intake check: ownerId=${ownerId ?? 'anonymous'}, enabled=${enabled}`);
  return reply({ ownerId, enabled });
}

export async function POST(request: Request) {
  const logger = devLogger.scoped('CohortIntakeRoute:POST');
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    logger.warn(`Rejected intake POST: INVALID_ORIGIN (${request.headers.get('origin')})`);
    return reply({ code: 'INVALID_ORIGIN' }, 403);
  }
  const owner = await resolveCreationOwner();
  if (owner.status === 'unavailable') {
    logger.warn('Rejected intake POST: account lookup unavailable');
    return reply({ code: 'INTAKE_UNAVAILABLE' }, 503);
  }
  const ownerId = owner.status === 'ok' ? owner.ownerId : null;
  if (!ownerId) {
    logger.warn('Rejected intake POST: UNAUTHORIZED (missing creation owner)');
    devLogger.recordIssue({
      severity: 'WARN',
      component: 'CohortIntakeRoute',
      title: 'Unauthorized cohort intake request',
      details: 'Guest or user session not found on intake POST',
    });
    return reply({ code: 'UNAUTHORIZED' }, 401);
  }
  if (!cohortIntakeEnabled(ownerId, process.env)) {
    logger.warn(`Rejected intake POST: INTAKE_DISABLED for ownerId=${ownerId}`);
    return reply({ code: 'INTAKE_DISABLED' }, 403);
  }
  const ent = await resolveEntitlementsForUserId(ownerId);
  const intakeLimit = ent.limits.cohortIntakesPer30Days;
  if (intakeLimit <= 0) {
    return reply(
      {
        code: ent.guest ? 'GUEST_RESTRICTED' : 'UPGRADE_REQUIRED',
        error: 'Sign in with a personal account to create cohorts.',
        upgradeUrl: '/settings/plans?tab=billing',
      },
      403,
    );
  }
  if (!(await countTry('tier-cohort-intake-30d', ownerId, intakeLimit, 30 * 24 * 60))) {
    return reply(
      {
        code: 'TIER_QUOTA_EXCEEDED',
        error: `Your ${ent.limits.label} plan includes ${intakeLimit} cohort builds per 30 days. Upgrade for more.`,
        upgradeUrl: '/settings/plans?tab=billing',
      },
      429,
    );
  }
  // Per-owner creation budget (idempotent retries count too). Fails open if the limiter store is down.
  try {
    const { rateLimiterService } = await import('@/src/modules/messaging/server/messaging/rate-limiter.service');
    const limit = await rateLimiterService.checkRateLimit(`ratelimit:cohort-intake:${ownerId}`, 12, 600);
    if (!limit.allowed) {
      return Response.json(
        { code: 'RATE_LIMITED', error: 'You’re creating cohorts quickly. Try again in a minute.' },
        { status: 429, headers: { 'Cache-Control': 'private, no-store', ...rateLimiterService.createHeaders(limit) } },
      );
    }
  } catch (error) {
    logger.warn('Intake rate limiter unavailable; allowing request', error);
  }
  const reader = request.body?.getReader();
  if (!reader) return reply({ code: 'INVALID_INPUT' }, 400);
  const decoder = new TextDecoder(); let text = ''; let size = 0;
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.byteLength;
      if (size > 3_500_000) { await reader.cancel(); return reply({ code: 'INPUT_TOO_LARGE' }, 413); }
      text += decoder.decode(part.value, { stream: true });
    }
    text += decoder.decode();
    const parsed = JSON.parse(text);
    if (parsed?.expectedOwnerId !== ownerId) {
      logger.warn(`Session changed on intake: expected=${parsed?.expectedOwnerId}, actual=${ownerId}`);
      return reply({ code: 'SESSION_CHANGED' }, 409);
    }
    const { expectedOwnerId: _expectedOwnerId, ...body } = parsed;
    logger.info(`Accepting cohort intake for owner ${ownerId}`, { intent: body.intent });
    logger.time(`acceptIntake:${ownerId}`);
    const accepted = await acceptCohortIntake(ownerId, body);
    logger.timeEnd(`acceptIntake:${ownerId}`, 1500);
    logger.info(`Intake accepted successfully! Workspace ID: ${accepted.workspaceId}`);
    // The intake is committed; a wake-up failure must not turn it into an error (recovery picks it up).
    await dispatchInteractionExecution().catch(dispatchError =>
      logger.error('Dispatch failed after intake commit', dispatchError));
    return reply(accepted, 202);
  }
  catch (error: unknown) {
    const code = error instanceof Error ? error.message : '';
    logger.error('Failed to process cohort intake:', error);
    devLogger.recordIssue({
      severity: 'FATAL',
      component: 'CohortIntakeRoute',
      title: `Cohort intake error: ${code || 'Unknown error'}`,
      details: error instanceof Error ? error.stack || error.message : String(error),
      error: String(error),
    });
    if (code === 'IDEMPOTENCY_MISMATCH') return reply({ code }, 409);
    if (['DURABLE_DRIVER_REQUIRED', 'S3_SCHEMA_NOT_INSTALLED', 'JOURNEY_STAGE_SCHEMA_NOT_INSTALLED', 'S3_HANDLER_VERSION_UNSUPPORTED'].includes(code)) return reply({ code }, 503);
    if (error instanceof Error && (error.name === 'ZodError' || error instanceof SyntaxError)) return reply({ code: 'INVALID_INPUT' }, 400);
    return reply({ code: 'INTAKE_UNAVAILABLE' }, 503);
  }
}
