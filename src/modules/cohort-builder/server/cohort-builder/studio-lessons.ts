import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { cohortWorkspaceSchema } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { deriveCohortTitle } from '@/src/modules/cohort-builder/shared/cohort-builder/cohort-metadata';
import { projectCohortToLearnerDelivery, type DeliveryLesson } from '@/src/modules/cohort-builder/shared/cohort-builder/delivery';

export interface StudioDraft { workspaceId: string; title: string; updatedAt: string; lessons: { id: string; title: string; minutes: number; video: boolean }[] }

/** Lessons somebody made in the studio, ready to be put into a cohort that is already live. Newest drafts first. */
export async function studioDrafts(ownerId: string): Promise<StudioDraft[]> {
  const rows = await prisma.interactionWorkspace.findMany({
    where: { ownerId, domainId: 'cohort', lifecycle: 'active' }, orderBy: { updatedAt: 'desc' }, take: 20, select: { id: true, snapshot: true, updatedAt: true },
  });
  return rows.flatMap((row) => {
    const workspace = cohortWorkspaceSchema.safeParse(row.snapshot);
    if (!workspace.success || !workspace.data.lessons.length) return [];
    const lessons = projectCohortToLearnerDelivery(workspace.data, { workspaceId: row.id, workspaceRevision: 0, cohortId: 'x', contentHash: '0'.repeat(64), mode: 'private_activation' })
      .seasons.flatMap((season) => season.lessons);
    return [{ workspaceId: row.id, title: deriveCohortTitle(workspace.data), updatedAt: row.updatedAt.toISOString(),
      lessons: lessons.filter((lesson) => lesson.chunks.length).map((lesson) => ({ id: lesson.lessonId, title: lesson.title, minutes: Math.max(1, Math.round(lesson.durationSeconds / 60)), video: lesson.lessonType === 'VIDEO' })) }];
  });
}

/** Those lessons as a learner gets them. `restricted`: made from something that may not be shown to everybody. Null: not this person's draft. */
export async function studioLessons(ownerId: string, workspaceId: string, lessonIds: string[]): Promise<{ lesson: DeliveryLesson; restricted: boolean }[] | null> {
  const row = await prisma.interactionWorkspace.findFirst({ where: { id: workspaceId, ownerId, domainId: 'cohort' }, select: { snapshot: true, revision: true } });
  const workspace = row && cohortWorkspaceSchema.safeParse(row.snapshot);
  if (!workspace?.success) return null;
  const delivery = projectCohortToLearnerDelivery(workspace.data, { workspaceId, workspaceRevision: row!.revision, cohortId: 'x', contentHash: '0'.repeat(64), mode: 'private_activation' });
  const closed = new Set(delivery.sources.filter((source) => source.isRestricted).map((source) => source.sourceId));
  const all = new Map(delivery.seasons.flatMap((season) => season.lessons).map((lesson) => [lesson.lessonId, lesson]));
  return lessonIds.flatMap((id) => {
    const lesson = all.get(id);
    return lesson?.chunks.length ? [{ lesson, restricted: lesson.evidenceStatus === 'orphaned' || lesson.chunks.some((chunk) => closed.has(chunk.sourceId)) }] : [];
  });
}

/** Whether the draft a cohort was released from holds sources that were kept for a few people. A private cohort whose draft is gone can't be checked, and counts as one. */
export async function hasRestrictedSources(settings: { workspaceId?: unknown; mode?: unknown }): Promise<boolean> {
  if (typeof settings.workspaceId !== 'string' || settings.mode === 'public_publish') return false;
  const row = await prisma.interactionWorkspace.findUnique({ where: { id: settings.workspaceId }, select: { snapshot: true } });
  const workspace = row && cohortWorkspaceSchema.safeParse(row.snapshot);
  return !workspace?.success || workspace.data.sources.some((source) => source.isRestricted);
}
