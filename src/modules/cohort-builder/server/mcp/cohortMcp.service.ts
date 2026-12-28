import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { postgresInteractionRepo } from '@/src/server/infrastructure/db/postgres/repositories/interaction.repo';
import { acceptCohortIntake } from '@/src/server/infrastructure/db/postgres/cohort-intake';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import type { ResolvedEntitlements } from '@/src/server/infrastructure/entitlements/resolver';
import { cohortDomain } from '@/src/modules/cohort-builder/server/cohort-builder/domain';
import {
  cohortLessonMetricsSchema,
  cohortWorkspaceSchema,
  pedagogicalPartialVectorSchema,
  publicSourceUrlSchema,
  type CohortAction,
  type CohortWorkspace,
} from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { deriveCohortDescription, deriveCohortTitle } from '@/src/modules/cohort-builder/shared/cohort-builder/cohort-metadata';
import { getCohortSeasonGroups } from '@/src/modules/cohort-builder/shared/cohort-builder/delivery';
import { validateCohortReadiness } from '@/src/modules/cohort-builder/shared/cohort-builder/readiness';
import { buildCohortSeo } from '@/src/modules/cohort-builder/shared/cohort-builder/seo';
import { canRunDeterministicPipeline } from '@/src/modules/cohort-builder/shared/cohort-builder/client-pipeline';
import {
  CHANNEL_BASE_VECTORS,
  PEDAGOGICAL_DIMENSIONS,
  TIME_OF_DAY_VECTORS,
  calculateChannelMatchScore,
  computeDeterministicChunkVector,
  type ChannelId,
  type PedagogicalVector12D,
} from '@/src/modules/cohort-builder/shared/curriculum/pedagogicalVector.engine';

export class CohortMcpError extends Error {
  constructor(message: string, readonly status = 400, readonly code = 'COHORT_MCP_ERROR') {
    super(message);
    this.name = 'CohortMcpError';
  }
}

export const COHORT_MCP_CONSTRAINTS = {
  dimensions12D: PEDAGOGICAL_DIMENSIONS,
  dimensionRange: { min: 0, max: 1 },
  ratingRange: { min: 0, max: 5 },
  importanceWeightRange: { min: 0, max: 1 },
  estimatedMinutesRange: { min: 1, max: 240 },
  dailyMinutesRange: { min: 1, max: 1440 },
  maxSourcesPerWorkspace: 100,
  maxChunksPerBatchScore: 100,
  maxLessonsPerBatchUpdate: 50,
  maxCategories: 12,
  maxOutcomes: 20,
  maxRequirements: 20,
  maxTitleChars: 300,
  maxDescriptionChars: 4000,
  maxLessonTitleOrObjectiveChars: 4000,
  invariants: [
    'Raw chunk text, byte offsets, and checksums are immutable; score overrides live in workspace.chunkMetrics and lesson.metrics.',
    'Every sourceChunkId attached to a lesson must exist in workspace.chunks.',
    'Pinned lessons cannot be removed without unpinning first.',
    'commit_release (Go live) is human-only in the web UI; MCP can validate readiness and run prepare_release.',
  ],
} as const;

export const COHORT_MCP_READ_TOOLS = new Set([
  'list_cohort_workspaces',
  'get_cohort_workspace',
  'inspect_cohort_chunks_and_metrics',
  'validate_cohort_readiness',
]);

export function isCohortMcpWriteTool(toolName: string, args: unknown): boolean {
  if (toolName === 'validate_cohort_readiness') {
    return Boolean(args && typeof args === 'object' && (args as { prepareIfReady?: unknown }).prepareIfReady === true);
  }
  return !COHORT_MCP_READ_TOOLS.has(toolName);
}

const FEED_CHANNELS: readonly ChannelId[] = ['spark', 'explore', 'build', 'listen', 'deep_dive', 'quick'];
const TIME_SLOTS = ['morning', 'afternoon', 'evening', 'night'] as const;

function mapErrorStatus(err: unknown): never {
  if (err instanceof CohortMcpError) throw err;
  if (err instanceof z.ZodError) {
    const issue = err.issues[0];
    throw new CohortMcpError(
      `Validation failed at ${issue?.path.join('.') || 'input'}: ${issue?.message ?? 'invalid payload'}`,
      400,
      'INVALID_INPUT',
    );
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('WORKSPACE_NOT_FOUND')) throw new CohortMcpError('Cohort workspace not found.', 404, 'WORKSPACE_NOT_FOUND');
  if (msg.includes('STALE_WORKSPACE') || msg.includes('STALE_ENTITY')) throw new CohortMcpError(msg, 409, 'STALE_WORKSPACE');
  if (msg.includes('UNKNOWN_LESSON') || msg.includes('UNKNOWN_SOURCE') || msg.includes('UNKNOWN_CHUNK')) {
    throw new CohortMcpError(msg, 404, msg.split(':')[0] || 'NOT_FOUND');
  }
  if (msg.includes('PINNED_LESSON_LOCKED')) throw new CohortMcpError('Pinned lesson cannot be removed. Unpin it first.', 409, 'PINNED_LESSON_LOCKED');
  if (msg.includes('TOO_MANY_SOURCES') || msg.includes('SOURCE_TOO_LARGE') || msg.includes('NO_LESSONS') || msg.includes('INCOMPLETE_LESSONS')) {
    throw new CohortMcpError(msg, 400, msg.split(':')[0] || 'CONSTRAINT_VIOLATION');
  }
  throw new CohortMcpError(msg, 400, 'COHORT_MCP_ERROR');
}

async function loadOwnedWorkspace(workspaceId: string, ownerId: string) {
  const row = await prisma.interactionWorkspace.findFirst({
    where: { id: workspaceId, ownerId, domainId: 'cohort' },
    select: { id: true, revision: true, lifecycle: true, snapshot: true, updatedAt: true },
  });
  if (!row) throw new CohortMcpError('Cohort workspace not found or not owned by this account.', 404, 'WORKSPACE_NOT_FOUND');
  const snapshot = cohortWorkspaceSchema.parse(row.snapshot);
  return { row, snapshot };
}

async function commitCohortAction(
  workspaceId: string,
  ownerId: string,
  action: CohortAction,
  expectedRevision?: number,
) {
  const attempt = async (rev: number, snapshot: CohortWorkspace) => {
    const entityVersions: Array<{ kind: 'lesson' | 'source'; id: string; version: number }> = [];
    if ('lessonId' in action && typeof action.lessonId === 'string') {
      const l = snapshot.lessons.find((x) => x.id === action.lessonId);
      if (l) entityVersions.push({ kind: 'lesson', id: l.id, version: l.version });
    }
    if ('sourceId' in action && typeof action.sourceId === 'string') {
      const s = snapshot.sources.find((x) => x.id === action.sourceId);
      if (s) entityVersions.push({ kind: 'source', id: s.id, version: s.version });
    }
    return postgresInteractionRepo.commitAction({
      workspaceId,
      ownerId,
      expectedRevision: rev,
      envelope: {
        actionId: randomUUID(),
        workspaceId,
        expectedRevision: rev,
        entityVersions,
        action,
      },
      plan: cohortDomain.plan,
    });
  };

  const first = await loadOwnedWorkspace(workspaceId, ownerId);
  if (first.row.lifecycle !== 'active') {
    throw new CohortMcpError('Archived cohort workspaces cannot be edited.', 409, 'WORKSPACE_ARCHIVED');
  }
  const initialRev = expectedRevision ?? first.row.revision;
  try {
    return await attempt(initialRev, first.snapshot);
  } catch (err) {
    if (expectedRevision !== undefined || !(err instanceof Error) || err.message !== 'STALE_WORKSPACE') {
      throw err;
    }
    const reloaded = await loadOwnedWorkspace(workspaceId, ownerId);
    return await attempt(reloaded.row.revision, reloaded.snapshot);
  }
}

function effectiveChunkProfile(
  chunk: CohortWorkspace['chunks'][number],
  workspace: CohortWorkspace,
  sourceIndex: number,
  totalSourceChunks: number,
) {
  const source = workspace.sources.find((s) => s.id === chunk.sourceId);
  const lesson = workspace.lessons.find((l) => l.sourceChunkIds.includes(chunk.id));
  const scored = computeDeterministicChunkVector(chunk.text, {
    title: `${source?.label ?? ''} ${lesson?.title ?? ''}`.trim(),
    chunkIndex: sourceIndex,
    totalChunks: totalSourceChunks,
  });
  const override = workspace.chunkMetrics?.[chunk.id];
  const effectiveDimensions: PedagogicalVector12D = {
    ...scored.vectorMap,
    ...(lesson?.metrics?.dimensions ?? {}),
    ...(override?.dimensions ?? {}),
  };

  const channelMatchScores = Object.fromEntries(
    FEED_CHANNELS.map((ch) => [
      ch,
      Math.round(calculateChannelMatchScore(CHANNEL_BASE_VECTORS[ch], effectiveDimensions, ch) * 1000) / 1000,
    ]),
  ) as Record<ChannelId, number>;

  const timeOfDayScores = Object.fromEntries(
    TIME_SLOTS.map((slot) => [
      slot,
      Math.round(calculateChannelMatchScore(TIME_OF_DAY_VECTORS[slot], effectiveDimensions, 'default') * 1000) / 1000,
    ]),
  ) as Record<(typeof TIME_SLOTS)[number], number>;

  const analysis = workspace.analyses.find((a) => a.chunkId === chunk.id) ?? null;

  return {
    chunkId: chunk.id,
    sourceId: chunk.sourceId,
    sourceLabel: source?.label ?? null,
    lessonIds: workspace.lessons.filter((l) => l.sourceChunkIds.includes(chunk.id)).map((l) => l.id),
    charRange: { start: chunk.start, end: chunk.end },
    hasOverride: Boolean(override || lesson?.metrics?.dimensions),
    dimensions: effectiveDimensions,
    baselineDimensions: scored.vectorMap,
    rating: override?.rating ?? null,
    importanceWeight: override?.importanceWeight ?? null,
    isStrictlyLinear: override?.isStrictlyLinear ?? scored.isStrictlyLinear,
    isKeyConcept: override?.isKeyConcept ?? scored.isKeyConcept,
    customTitle: override?.customTitle ?? null,
    note: override?.note ?? null,
    analysis,
    channelMatchScores,
    timeOfDayScores,
  };
}

export async function executeCohortMcpOperation(
  ownerId: string,
  entitlements: ResolvedEntitlements,
  toolName: string,
  rawArgs: unknown,
): Promise<unknown> {
  const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as Record<string, unknown>;

  try {
    if (toolName === 'list_cohort_workspaces') {
      const parsed = z
        .object({
          status: z.enum(['active', 'all']).default('active'),
          limit: z.number().int().min(1).max(50).default(20),
        })
        .parse(args);

      const rows = await prisma.interactionWorkspace.findMany({
        where: {
          ownerId,
          domainId: 'cohort',
          ...(parsed.status === 'active' ? { lifecycle: 'active' } : {}),
        },
        orderBy: { updatedAt: 'desc' },
        take: parsed.limit,
        select: { id: true, revision: true, lifecycle: true, snapshot: true, updatedAt: true },
      });

      return {
        workspaces: rows.map((r) => {
          const snap = cohortWorkspaceSchema.safeParse(r.snapshot);
          const ws = snap.success ? snap.data : null;
          return {
            workspaceId: r.id,
            revision: r.revision,
            lifecycle: r.lifecycle,
            title: ws ? deriveCohortTitle(ws) : 'Cohort Workspace',
            intent: ws?.intent ?? '',
            step: ws?.journey?.step ?? 'unknown',
            processingStatus: ws?.processing?.status ?? 'idle',
            releaseStatus: ws?.release?.status ?? 'draft',
            sourceCount: ws?.sources.length ?? 0,
            chunkCount: ws?.chunks.length ?? 0,
            lessonCount: ws?.lessons.length ?? 0,
            updatedAt: r.updatedAt.toISOString(),
          };
        }),
      };
    }

    if (toolName === 'create_cohort_workspace') {
      const parsed = z
        .object({
          intent: z.string().trim().min(1).max(4000),
          title: z.string().trim().min(1).max(300).optional(),
          description: z.string().trim().max(4000).optional(),
          audience: z.string().trim().max(500).optional(),
          dailyMinutes: z.number().int().min(1).max(1440).optional(),
          textSources: z
            .array(z.object({ label: z.string().trim().min(1).max(300), text: z.string().trim().min(1).max(200_000) }))
            .max(10)
            .optional(),
        })
        .parse(args);

      if (entitlements.limits.cohortIntakesPer30Days <= 0) {
        throw new CohortMcpError('Sign in with a personal account to create cohorts.', 403, 'GUEST_RESTRICTED');
      }
      const allowed = await countTry('cohort-intake-30d', ownerId, entitlements.limits.cohortIntakesPer30Days, 43_200);
      if (!allowed) {
        throw new CohortMcpError(
          `Your ${entitlements.limits.label} plan allows ${entitlements.limits.cohortIntakesPer30Days} new cohorts per 30 days.`,
          403,
          'UPGRADE_REQUIRED',
        );
      }

      const intakeRes = await acceptCohortIntake(ownerId, {
        requestId: randomUUID(),
        prompt: parsed.intent,
        expectedOwnerId: ownerId,
      });
      const workspaceId = intakeRes.workspaceId;

      if (parsed.title !== undefined || parsed.description !== undefined) {
        await commitCohortAction(workspaceId, ownerId, {
          type: 'edit_presentation',
          ...(parsed.title !== undefined ? { title: parsed.title } : {}),
          ...(parsed.description !== undefined ? { description: parsed.description } : {}),
        });
      }
      if (parsed.audience !== undefined || parsed.dailyMinutes !== undefined) {
        await commitCohortAction(workspaceId, ownerId, {
          type: 'update_cohort_metadata',
          ...(parsed.audience !== undefined ? { audience: parsed.audience } : {}),
          ...(parsed.dailyMinutes !== undefined ? { dailyMinutes: parsed.dailyMinutes } : {}),
        });
      }
      for (const src of parsed.textSources ?? []) {
        await commitCohortAction(workspaceId, ownerId, {
          type: 'add_text_source',
          label: src.label,
          text: src.text,
        });
      }
      if ((parsed.textSources?.length ?? 0) > 0) {
        await commitCohortAction(workspaceId, ownerId, { type: 'begin_material_processing' });
      }

      const finalState = await loadOwnedWorkspace(workspaceId, ownerId);
      return {
        ok: true,
        workspaceId,
        revision: finalState.row.revision,
        url: `/quest/${workspaceId}`,
        step: finalState.snapshot.journey?.step ?? 'recommendations',
        lessonCount: finalState.snapshot.lessons.length,
        chunkCount: finalState.snapshot.chunks.length,
      };
    }

    if (toolName === 'get_cohort_workspace') {
      const { workspaceId } = z.object({ workspaceId: z.string().uuid() }).parse(args);
      const { row, snapshot } = await loadOwnedWorkspace(workspaceId, ownerId);

      const profiles = snapshot.chunks.map((c) => {
        const siblings = snapshot.chunks.filter((x) => x.sourceId === c.sourceId);
        return effectiveChunkProfile(c, snapshot, siblings.indexOf(c), siblings.length);
      });

      const aggregateChannelScores = profiles.length > 0
        ? Object.fromEntries(
            FEED_CHANNELS.map((ch) => [
              ch,
              Math.round((profiles.reduce((s, p) => s + p.channelMatchScores[ch], 0) / profiles.length) * 1000) / 1000,
            ]),
          )
        : null;

      return {
        workspaceId: row.id,
        revision: row.revision,
        lifecycle: row.lifecycle,
        updatedAt: row.updatedAt.toISOString(),
        journey: snapshot.journey ?? null,
        processing: {
          status: snapshot.processing.status,
          stage: snapshot.processing.stage,
          error: snapshot.processing.error,
          canRunDeterministicBuild: canRunDeterministicPipeline(snapshot),
        },
        release: snapshot.release ?? { status: 'draft' },
        settings: {
          title: deriveCohortTitle(snapshot),
          rawTitle: snapshot.title,
          description: deriveCohortDescription(snapshot),
          rawDescription: snapshot.description ?? null,
          intent: snapshot.intent,
          audience: snapshot.audience,
          dailyMinutes: snapshot.dailyMinutes,
          presentation: snapshot.presentation ?? {},
          seo: snapshot.seo ?? buildCohortSeo(snapshot),
        },
        seasons: getCohortSeasonGroups(snapshot).map((g) => ({
          key: g.key,
          title: snapshot.presentation?.seasonTitles?.[g.key] ?? g.title,
          lessonIds: g.lessons.map((l) => l.id),
        })),
        sources: snapshot.sources.map((s) => ({
          id: s.id,
          version: s.version,
          label: s.label,
          kind: s.input?.kind ?? 'text',
          state: s.state,
          textLength: s.text.length,
          chunkCount: snapshot.chunks.filter((c) => c.sourceId === s.id).length,
          isRestricted: Boolean(s.isRestricted),
        })),
        lessons: snapshot.lessons,
        chunkMetricsCount: Object.keys(snapshot.chunkMetrics ?? {}).length,
        aggregateChannelScores,
        readiness: {
          private: validateCohortReadiness(snapshot, 'private_activation'),
          public: validateCohortReadiness(snapshot, 'public_publish'),
        },
        constraints: COHORT_MCP_CONSTRAINTS,
      };
    }

    if (toolName === 'inspect_cohort_chunks_and_metrics') {
      const parsed = z
        .object({
          workspaceId: z.string().uuid(),
          lessonId: z.string().min(1).optional(),
          sourceId: z.string().min(1).optional(),
          offset: z.number().int().min(0).default(0),
          limit: z.number().int().min(1).max(50).default(20),
          includeText: z.boolean().default(true),
        })
        .parse(args);

      const { row, snapshot } = await loadOwnedWorkspace(parsed.workspaceId, ownerId);
      let filtered = snapshot.chunks;
      if (parsed.sourceId) filtered = filtered.filter((c) => c.sourceId === parsed.sourceId);
      if (parsed.lessonId) {
        const lesson = snapshot.lessons.find((l) => l.id === parsed.lessonId);
        if (!lesson) throw new CohortMcpError(`Lesson not found: ${parsed.lessonId}`, 404, 'UNKNOWN_LESSON');
        const allowedIds = new Set(lesson.sourceChunkIds);
        filtered = filtered.filter((c) => allowedIds.has(c.id));
      }

      const slice = filtered.slice(parsed.offset, parsed.offset + parsed.limit);
      return {
        workspaceId: row.id,
        revision: row.revision,
        totalMatchingChunks: filtered.length,
        offset: parsed.offset,
        chunks: slice.map((c) => {
          const siblings = snapshot.chunks.filter((x) => x.sourceId === c.sourceId);
          const profile = effectiveChunkProfile(c, snapshot, siblings.indexOf(c), siblings.length);
          return {
            ...profile,
            textPreview: parsed.includeText ? c.text : undefined,
          };
        }),
      };
    }

    if (toolName === 'update_cohort_settings') {
      const parsed = z
        .object({
          workspaceId: z.string().uuid(),
          expectedRevision: z.number().int().nonnegative().optional(),
          title: z.string().trim().min(1).max(4000).optional(),
          description: z.string().trim().max(4000).optional(),
          subtitle: z.string().trim().max(500).optional(),
          coverImage: publicSourceUrlSchema.nullable().optional(),
          difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).nullable().optional(),
          primaryTopic: z.string().trim().min(1).max(200).nullable().optional(),
          language: z.string().trim().min(2).max(16).nullable().optional(),
          categories: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
          learningOutcomes: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
          requirements: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
          seasonTitles: z.record(z.string().min(1).max(200), z.string().trim().min(1).max(300)).optional(),
          intent: z.string().trim().min(1).max(4000).optional(),
          audience: z.string().trim().max(500).optional(),
          dailyMinutes: z.number().int().min(1).max(1440).optional(),
          rebuildCurriculum: z.boolean().optional(),
          seo: z
            .object({
              metaTitle: z.string().trim().min(1).max(70).optional(),
              metaDescription: z.string().trim().min(1).max(170).optional(),
              primaryKeyword: z.string().trim().min(1).max(80).optional(),
              keywords: z.array(z.string().trim().min(1).max(60)).max(16).optional(),
              concepts: z.array(z.string().trim().min(1).max(80)).max(24).optional(),
              teaches: z.array(z.string().trim().min(1).max(120)).max(12).optional(),
              faq: z.array(z.object({ q: z.string().trim().min(1).max(200), a: z.string().trim().min(1).max(500) })).max(6).optional(),
              ogAlt: z.string().trim().min(1).max(200).optional(),
              reset: z.boolean().optional(),
            })
            .optional(),
        })
        .parse(args);

      let lastRev = parsed.expectedRevision;
      const summaries: string[] = [];

      const hasPres =
        parsed.title !== undefined ||
        parsed.description !== undefined ||
        parsed.subtitle !== undefined ||
        parsed.coverImage !== undefined ||
        parsed.difficulty !== undefined ||
        parsed.primaryTopic !== undefined ||
        parsed.language !== undefined ||
        parsed.categories !== undefined ||
        parsed.learningOutcomes !== undefined ||
        parsed.requirements !== undefined;

      if (hasPres) {
        const res = await commitCohortAction(
          parsed.workspaceId,
          ownerId,
          {
            type: 'edit_presentation',
            ...(parsed.title !== undefined ? { title: parsed.title } : {}),
            ...(parsed.description !== undefined ? { description: parsed.description } : {}),
            ...(parsed.subtitle !== undefined ? { subtitle: parsed.subtitle } : {}),
            ...(parsed.coverImage !== undefined ? { coverImage: parsed.coverImage } : {}),
            ...(parsed.difficulty !== undefined ? { difficulty: parsed.difficulty } : {}),
            ...(parsed.primaryTopic !== undefined ? { primaryTopic: parsed.primaryTopic } : {}),
            ...(parsed.language !== undefined ? { language: parsed.language } : {}),
            ...(parsed.categories !== undefined ? { categories: parsed.categories } : {}),
            ...(parsed.learningOutcomes !== undefined ? { learningOutcomes: parsed.learningOutcomes } : {}),
            ...(parsed.requirements !== undefined ? { requirements: parsed.requirements } : {}),
          },
          lastRev,
        );
        lastRev = res.revision;
        summaries.push(res.receipt.summary);
      }

      if (parsed.seasonTitles) {
        for (const [seasonKey, title] of Object.entries(parsed.seasonTitles)) {
          const res = await commitCohortAction(
            parsed.workspaceId,
            ownerId,
            { type: 'set_season_title', seasonKey, title },
            lastRev,
          );
          lastRev = res.revision;
          summaries.push(res.receipt.summary);
        }
      }

      if (parsed.intent !== undefined || parsed.audience !== undefined || parsed.dailyMinutes !== undefined) {
        const res = await commitCohortAction(
          parsed.workspaceId,
          ownerId,
          {
            type: 'update_cohort_metadata',
            ...(parsed.intent !== undefined ? { intent: parsed.intent } : {}),
            ...(parsed.audience !== undefined ? { audience: parsed.audience } : {}),
            ...(parsed.dailyMinutes !== undefined ? { dailyMinutes: parsed.dailyMinutes } : {}),
            ...(parsed.rebuildCurriculum !== undefined ? { rebuildCurriculum: parsed.rebuildCurriculum } : {}),
          },
          lastRev,
        );
        lastRev = res.revision;
        summaries.push(res.receipt.summary);
      }

      if (parsed.seo) {
        const res = await commitCohortAction(
          parsed.workspaceId,
          ownerId,
          { type: 'edit_seo', ...parsed.seo },
          lastRev,
        );
        lastRev = res.revision;
        summaries.push(res.receipt.summary);
      }

      if (summaries.length === 0) {
        throw new CohortMcpError('Provide at least one settings field to update.', 400, 'INVALID_INPUT');
      }

      const updated = await loadOwnedWorkspace(parsed.workspaceId, ownerId);
      return {
        ok: true,
        workspaceId: parsed.workspaceId,
        revision: updated.row.revision,
        summaries,
      };
    }

    if (toolName === 'manage_cohort_sources') {
      const parsed = z
        .object({
          workspaceId: z.string().uuid(),
          expectedRevision: z.number().int().nonnegative().optional(),
          action: z.enum(['add_text', 'edit_text', 'add_web', 'add_youtube', 'add_github', 'remove', 'run_deterministic_build']),
          sourceId: z.string().min(1).optional(),
          label: z.string().trim().min(1).max(300).optional(),
          text: z.string().trim().min(1).max(200_000).optional(),
          url: z.string().trim().min(1).optional(),
          repoUrl: z.string().trim().min(1).optional(),
          ref: z.string().trim().min(1).max(100).optional(),
          paths: z.array(z.string().min(1)).max(25).optional(),
        })
        .parse(args);

      let cohortAction: CohortAction;
      if (parsed.action === 'add_text') {
        cohortAction = {
          type: 'add_text_source',
          ...(parsed.sourceId ? { sourceId: parsed.sourceId } : {}),
          label: z.string().min(1).parse(parsed.label),
          text: z.string().min(1).parse(parsed.text),
        };
      } else if (parsed.action === 'edit_text') {
        cohortAction = {
          type: 'edit_text_source',
          sourceId: z.string().min(1).parse(parsed.sourceId),
          label: z.string().min(1).parse(parsed.label),
          text: z.string().min(1).parse(parsed.text),
        };
      } else if (parsed.action === 'add_web') {
        cohortAction = {
          type: 'add_web_source',
          ...(parsed.sourceId ? { sourceId: parsed.sourceId } : {}),
          label: z.string().min(1).parse(parsed.label),
          url: publicSourceUrlSchema.parse(parsed.url),
        };
      } else if (parsed.action === 'add_youtube') {
        cohortAction = {
          type: 'add_youtube_source',
          ...(parsed.sourceId ? { sourceId: parsed.sourceId } : {}),
          label: z.string().min(1).parse(parsed.label),
          url: z.string().min(1).parse(parsed.url),
          mode: 'transcript',
          track: { id: 'en', language: 'en', kind: 'manual', translated: false },
        };
      } else if (parsed.action === 'add_github') {
        cohortAction = {
          type: 'add_github_source',
          ...(parsed.sourceId ? { sourceId: parsed.sourceId } : {}),
          label: z.string().min(1).parse(parsed.label),
          repoUrl: z.string().min(1).parse(parsed.repoUrl),
          ref: parsed.ref ?? 'main',
          ...(parsed.paths ? { paths: parsed.paths } : {}),
        };
      } else if (parsed.action === 'remove') {
        cohortAction = { type: 'remove_source', sourceId: z.string().min(1).parse(parsed.sourceId) };
      } else {
        cohortAction = { type: 'begin_material_processing' };
      }

      const res = await commitCohortAction(parsed.workspaceId, ownerId, cohortAction, parsed.expectedRevision);
      return {
        ok: true,
        workspaceId: parsed.workspaceId,
        revision: res.revision,
        summary: res.receipt.summary,
        snapshotStep: res.state.journey?.step ?? null,
        lessonCount: res.state.lessons.length,
        chunkCount: res.state.chunks.length,
      };
    }

    if (toolName === 'curate_cohort_lessons') {
      const parsed = z
        .object({
          workspaceId: z.string().uuid(),
          expectedRevision: z.number().int().nonnegative().optional(),
          action: z.enum(['add', 'update', 'batch_update', 'remove', 'reorder', 'pin']),
          lessonId: z.string().min(1).optional(),
          title: z.string().trim().min(1).max(4000).optional(),
          objective: z.string().trim().min(1).max(4000).optional(),
          sourceChunkIds: z.array(z.string().min(1)).max(200).optional(),
          metrics: cohortLessonMetricsSchema.nullable().optional(),
          pinned: z.boolean().optional(),
          lessonIds: z.array(z.string().min(1)).min(1).max(200).optional(),
          updates: z
            .array(
              z.object({
                lessonId: z.string().min(1),
                title: z.string().trim().min(1).max(4000).optional(),
                objective: z.string().trim().min(1).max(4000).optional(),
                pinned: z.boolean().optional(),
                sourceChunkIds: z.array(z.string().min(1)).max(200).optional(),
                metrics: cohortLessonMetricsSchema.nullable().optional(),
              }),
            )
            .min(1)
            .max(50)
            .optional(),
        })
        .parse(args);

      let cohortAction: CohortAction;
      if (parsed.action === 'add') {
        cohortAction = {
          type: 'add_lesson',
          ...(parsed.lessonId ? { lessonId: parsed.lessonId } : {}),
          title: z.string().trim().min(1).parse(parsed.title),
          objective: z.string().trim().min(1).parse(parsed.objective),
        };
      } else if (parsed.action === 'update') {
        cohortAction = {
          type: 'edit_lesson',
          lessonId: z.string().min(1).parse(parsed.lessonId),
          ...(parsed.title !== undefined ? { title: parsed.title } : {}),
          ...(parsed.objective !== undefined ? { objective: parsed.objective } : {}),
          ...(parsed.sourceChunkIds !== undefined ? { sourceChunkIds: parsed.sourceChunkIds } : {}),
          ...(parsed.metrics !== undefined ? { metrics: parsed.metrics } : {}),
        };
      } else if (parsed.action === 'batch_update') {
        cohortAction = {
          type: 'batch_edit_lessons',
          updates: z.array(z.any()).min(1).max(50).parse(parsed.updates),
        };
      } else if (parsed.action === 'remove') {
        cohortAction = { type: 'remove_lesson', lessonId: z.string().min(1).parse(parsed.lessonId) };
      } else if (parsed.action === 'reorder') {
        cohortAction = { type: 'reorder_lessons', lessonIds: z.array(z.string().min(1)).min(1).parse(parsed.lessonIds) };
      } else {
        cohortAction = {
          type: 'set_lesson_pin',
          lessonId: z.string().min(1).parse(parsed.lessonId),
          pinned: z.boolean().parse(parsed.pinned),
        };
      }

      const res = await commitCohortAction(parsed.workspaceId, ownerId, cohortAction, parsed.expectedRevision);
      return {
        ok: true,
        workspaceId: parsed.workspaceId,
        revision: res.revision,
        summary: res.receipt.summary,
        lessonCount: res.state.lessons.length,
      };
    }

    if (toolName === 'score_cohort_chunks') {
      const parsed = z
        .object({
          workspaceId: z.string().uuid(),
          expectedRevision: z.number().int().nonnegative().optional(),
          updates: z
            .array(
              z.object({
                chunkId: z.string().min(1),
                dimensions: pedagogicalPartialVectorSchema.optional(),
                rating: z.number().min(0).max(5).nullable().optional(),
                importanceWeight: z.number().min(0).max(1).nullable().optional(),
                isStrictlyLinear: z.boolean().nullable().optional(),
                isKeyConcept: z.boolean().nullable().optional(),
                customTitle: z.string().trim().min(1).max(200).nullable().optional(),
                note: z.string().trim().max(500).nullable().optional(),
                summary: z.string().trim().max(500).optional(),
                question: z.string().trim().max(500).optional(),
                reset: z.boolean().optional(),
              }),
            )
            .min(1)
            .max(100),
        })
        .parse(args);

      const res = await commitCohortAction(
        parsed.workspaceId,
        ownerId,
        { type: 'edit_chunk_metrics', updates: parsed.updates },
        parsed.expectedRevision,
      );

      const updatedIds = new Set(parsed.updates.map((u) => u.chunkId));
      const updatedProfiles = res.state.chunks
        .filter((c) => updatedIds.has(c.id))
        .map((c) => {
          const siblings = res.state.chunks.filter((x) => x.sourceId === c.sourceId);
          return effectiveChunkProfile(c, res.state, siblings.indexOf(c), siblings.length);
        });

      return {
        ok: true,
        workspaceId: parsed.workspaceId,
        revision: res.revision,
        summary: res.receipt.summary,
        updatedChunks: updatedProfiles,
      };
    }

    if (toolName === 'validate_cohort_readiness') {
      const parsed = z
        .object({
          workspaceId: z.string().uuid(),
          mode: z.enum(['private_activation', 'public_publish']).default('private_activation'),
          prepareIfReady: z.boolean().default(false),
        })
        .parse(args);

      const { row, snapshot } = await loadOwnedWorkspace(parsed.workspaceId, ownerId);
      const report = validateCohortReadiness(snapshot, parsed.mode);

      let prepared = false;
      let revision = row.revision;
      if (parsed.prepareIfReady && report.ready) {
        const res = await commitCohortAction(parsed.workspaceId, ownerId, {
          type: 'prepare_release',
          mode: parsed.mode,
        });
        prepared = true;
        revision = res.revision;
      }

      return {
        workspaceId: row.id,
        revision,
        ...report,
        prepared,
        humanReleaseNotice:
          'Final Go live / public publish confirmation stays human-initiated in the Undone Studio UI (/quest/' +
          row.id +
          ').',
      };
    }

    throw new CohortMcpError(`Unknown Cohort MCP tool: ${toolName}`, 400, 'UNKNOWN_TOOL');
  } catch (err) {
    return mapErrorStatus(err);
  }
}
