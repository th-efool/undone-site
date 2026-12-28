import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const state = vi.hoisted(() => {
  const wsId = '11111111-1111-4111-8111-111111111111';
  const baseSnapshot = {
    schemaVersion: 1 as const,
    title: 'Rust Systems Mastery',
    intent: 'Learn Rust ownership and systems programming',
    audience: 'Intermediate devs',
    dailyMinutes: 30,
    sources: [
      {
        id: 'src_1',
        version: 1,
        label: 'Ownership Guide',
        text: 'Ownership and borrowing rules prevent data races at compile time in Rust.',
        checksum: 'a'.repeat(64),
        state: 'ready' as const,
      },
    ],
    chunks: [
      {
        id: 'chunk_1',
        sourceId: 'src_1',
        sourceVersion: 1,
        start: 0,
        end: 74,
        text: 'Ownership and borrowing rules prevent data races at compile time in Rust.',
        checksum: 'b'.repeat(64),
      },
    ],
    lessons: [
      {
        id: 'lesson_1',
        version: 1,
        title: 'Ownership Basics',
        objective: 'Understand move semantics.',
        sourceChunkIds: ['chunk_1'],
        pinned: true,
      },
      {
        id: 'lesson_2',
        version: 1,
        title: 'Borrow Checker',
        objective: 'Use shared and mutable references.',
        sourceChunkIds: ['chunk_1'],
        pinned: false,
      },
    ],
    understanding: [],
    analyses: [],
    processing: {
      status: 'ready' as const,
      stage: 'done' as const,
      generation: 1,
      sourceFingerprint: 'fp',
      error: null,
    },
    journey: {
      version: 1 as const,
      step: 'review' as const,
      branch: 'have_material' as const,
      processingStarted: true,
      intentVersion: 0,
    },
  };
  return {
    wsId,
    baseSnapshot,
    currentSnapshot: structuredClone(baseSnapshot) as Record<string, unknown>,
    revision: 3,
    acceptIntake: vi.fn(),
    countTry: vi.fn().mockResolvedValue(true),
  };
});

vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    interactionWorkspace: {
      findMany: vi.fn(async () => [
        {
          id: state.wsId,
          revision: state.revision,
          lifecycle: 'active',
          snapshot: state.currentSnapshot,
          updatedAt: new Date('2026-12-28T10:00:00.000Z'),
        },
      ]),
      findFirst: vi.fn(async () => ({
        id: state.wsId,
        revision: state.revision,
        lifecycle: 'active',
        snapshot: state.currentSnapshot,
        updatedAt: new Date('2026-12-28T10:00:00.000Z'),
      })),
    },
  },
}));

vi.mock('@/src/server/infrastructure/db/postgres/repositories/interaction.repo', () => ({
  postgresInteractionRepo: {
    commitAction: vi.fn(
      async (input: {
        expectedRevision: number;
        envelope: { action: unknown };
        plan: (
          state: unknown,
          action: unknown,
          ctx: unknown,
        ) => { nextState: Record<string, unknown>; summary: string; changed: unknown[] };
      }) => {
        const plan = input.plan(state.currentSnapshot, input.envelope.action, {
          actionId: 'act_1',
          workspaceId: state.wsId,
          expectedRevision: input.expectedRevision,
          currentRevision: state.revision,
          entityVersions: new Map(),
        });
        state.revision += 1;
        state.currentSnapshot = plan.nextState;
        return {
          revision: state.revision,
          state: plan.nextState,
          receipt: { summary: plan.summary, changed: plan.changed },
        };
      },
    ),
  },
}));

vi.mock('@/src/server/infrastructure/db/postgres/cohort-intake', () => ({
  acceptCohortIntake: state.acceptIntake,
}));

vi.mock('@/src/server/infrastructure/rateLimit', () => ({
  countTry: (...args: unknown[]) => state.countTry(...args),
}));

import { CohortMcpError, executeCohortMcpOperation } from '../cohortMcp.service';
import { getTierLimits } from '@/src/shared/entitlements';
import { projectCohortToLearnerDelivery } from '@/src/modules/cohort-builder/shared/cohort-builder/delivery';
import type { CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';

const proEnt = {
  userId: 'u_pro',
  guest: false,
  ownTier: 'PRO' as const,
  inheritedFromFamilyTier: null,
  effectiveTier: 'PRO' as const,
  limits: getTierLimits('PRO'),
  familyId: null,
  isFamilyOwner: false,
  subscriptionStatus: 'ACTIVE',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
};

describe('cohortMcp.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.currentSnapshot = structuredClone(state.baseSnapshot);
    state.revision = 3;
    state.countTry.mockResolvedValue(true);
  });

  it('scores chunks with 12D pedagogical metrics + ratings and propagates overrides into learner delivery', async () => {
    const res = (await executeCohortMcpOperation('u_pro', proEnt, 'score_cohort_chunks', {
      workspaceId: state.wsId,
      updates: [
        {
          chunkId: 'chunk_1',
          dimensions: { cognitive_load: 0.91, practicality_actionability: 0.85 },
          rating: 4.8,
          importanceWeight: 0.9,
          isKeyConcept: true,
          customTitle: 'Core Ownership Model',
          note: 'High-value conceptual anchor',
          summary: 'Explains single-owner memory guarantees.',
        },
      ],
    })) as { ok: boolean; updatedChunks: Array<{ dimensions: Record<string, number>; rating: number }> };

    expect(res.ok).toBe(true);
    expect(res.updatedChunks[0].dimensions.cognitive_load).toBe(0.91);
    expect(res.updatedChunks[0].rating).toBe(4.8);

    const delivery = projectCohortToLearnerDelivery(state.currentSnapshot as unknown as CohortWorkspace, {
      workspaceId: state.wsId,
      workspaceRevision: state.revision,
      cohortId: 'cohort_test_1',
      contentHash: 'c'.repeat(64),
      mode: 'private_activation',
    });
    const chunk = delivery.seasons[0].lessons[0].chunks[0];
    expect(chunk.vector?.[0]).toBe(0.91); // cognitive_load is index 0
    expect(chunk.vector?.[1]).toBe(0.85); // practicality_actionability is index 1
    expect(chunk.rating).toBe(4.8);
    expect(chunk.title).toBe('Core Ownership Model');
  });

  it('rejects out-of-range chunk metrics and unknown chunkIds', async () => {
    await expect(
      executeCohortMcpOperation('u_pro', proEnt, 'score_cohort_chunks', {
        workspaceId: state.wsId,
        updates: [{ chunkId: 'chunk_1', dimensions: { cognitive_load: 1.5 } }],
      }),
    ).rejects.toThrow(CohortMcpError);

    await expect(
      executeCohortMcpOperation('u_pro', proEnt, 'score_cohort_chunks', {
        workspaceId: state.wsId,
        updates: [{ chunkId: 'nonexistent_chunk', rating: 4 }],
      }),
    ).rejects.toThrow(CohortMcpError);
  });

  it('edits presentation/descriptions/settings without triggering a rebuild and blocks removing pinned lessons', async () => {
    const upd = (await executeCohortMcpOperation('u_pro', proEnt, 'update_cohort_settings', {
      workspaceId: state.wsId,
      title: 'Rust Ownership & Borrowing',
      description: 'Deep-dive cohort on Rust memory safety.',
      difficulty: 'INTERMEDIATE',
      primaryTopic: 'Rust',
      learningOutcomes: ['Master ownership rules'],
      audience: 'Backend engineers',
      dailyMinutes: 45,
      seo: { metaTitle: 'Rust Ownership Cohort' },
    })) as { ok: boolean; revision: number };

    expect(upd.ok).toBe(true);
    expect((state.currentSnapshot as { title: string }).title).toBe('Rust Ownership & Borrowing');
    expect((state.currentSnapshot as { dailyMinutes: number }).dailyMinutes).toBe(45);

    // Pinned lesson_1 cannot be deleted
    await expect(
      executeCohortMcpOperation('u_pro', proEnt, 'curate_cohort_lessons', {
        workspaceId: state.wsId,
        action: 'remove',
        lessonId: 'lesson_1',
      }),
    ).rejects.toThrow(/Pinned lesson/i);
  });
});
