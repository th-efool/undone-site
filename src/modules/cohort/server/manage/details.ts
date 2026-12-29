import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { DETAIL_NAMES, detailsPatch, LEVEL_NAMES, type Details, type DetailsPage, type DetailsPatch } from '@/src/modules/cohort/shared/manage';
import { listOf } from '@/src/modules/cohort/shared/page';
import { describeCohort } from '@/src/modules/cohort/server/cohort/cohort-seo-text';
import { loadCohortPage } from '@/src/modules/cohort/server/cohort/public-cohort';
import { refuse, seat, settingsOf, type Actor } from './access';
import { change, markOf, type Tx } from './history';

const select = { title: true, subtitle: true, description: true, coverImage: true, difficulty: true, language: true, primaryTopic: true, tags: true, requirements: true, learningOutcomes: true } satisfies Prisma.CohortSelect;
const KEYS = Object.keys(select) as (keyof Details)[];
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const words = (key: keyof Details, value: unknown): string | null => (value === null || value === undefined || value === '' ? null
  : Array.isArray(value) ? value.join(' · ') || null : key === 'difficulty' ? LEVEL_NAMES[value as Details['difficulty']] : String(value));

export async function readDetails(actor: Actor, cohortId: string): Promise<DetailsPage> {
  const { cohort } = await seat(actor, cohortId, 'look');
  const [row, shown] = await Promise.all([prisma.cohort.findUniqueOrThrow({ where: { id: cohortId }, select }), loadCohortPage({ id: cohortId })]);
  if (!shown) return refuse('not_found', 'This cohort is gone.');
  const search = describeCohort(shown.page, row);
  return {
    details: row, seen: markOf(row), pictures: shown.page.pictures, painted: shown.page.painted, learners: shown.page.learners, lessons: search.lessonNames.length, minutes: search.minutes,
    search: { title: search.title, description: search.description, url: `/cohort/${cohortId}/overview`, listed: search.indexable && cohort.isPublished && cohort.visibility === 'PUBLIC' },
  };
}

/** Writes the values and remembers that a person chose them, so a later release from the studio leaves them alone. */
async function write(tx: Tx, cohortId: string, settings: object, patch: DetailsPatch) {
  const now = new Date().toISOString();
  await tx.cohort.update({
    where: { id: cohortId },
    data: { ...patch, creationSettings: { ...settings, managedAt: now, ...(patch.difficulty ? { levelSet: true } : {}) } as Prisma.InputJsonValue },
  });
}

export function editDetails(actor: Actor, cohortId: string, input: unknown, { seen, dryRun }: { seen?: string; dryRun?: boolean } = {}) {
  const parsed = detailsPatch.safeParse(input);
  if (!parsed.success) return refuse('invalid', parsed.error.issues[0]?.message ?? 'Something in there doesn’t fit.');
  return change(actor, cohortId, { right: 'edit' }, async (tx, mine) => {
    const now = await tx.cohort.findUniqueOrThrow({ where: { id: cohortId }, select });
    if (seen && seen !== markOf(now)) return refuse('stale', 'Somebody changed the details while you were editing. Load them again to see the latest.');
    const keys = KEYS.filter((key) => key in parsed.data && parsed.data[key] !== undefined && !same(parsed.data[key] || null, now[key] || null));
    if (!keys.length) return { entry: null, result: { changed: [] as string[], seen: markOf(now), before: {} as DetailsPatch, after: {} as DetailsPatch } };
    const pick = (from: Details | DetailsPatch) => Object.fromEntries(keys.map((key) => [key, from[key] === '' ? null : from[key]])) as DetailsPatch;
    const [before, after] = [pick(now), pick(parsed.data)];
    await write(tx, cohortId, mine.cohort.settings, after);
    return {
      entry: {
        area: 'details', what: `changed ${keys.length > 3 ? `${DETAIL_NAMES[keys[0]]} and ${keys.length - 1} more details` : listOf(keys.map((key) => DETAIL_NAMES[key]))}`,
        items: keys.map((key) => ({ label: DETAIL_NAMES[key], before: words(key, before[key]), after: words(key, after[key]) })), undo: { kind: 'details', before, after },
      },
      result: { changed: keys as string[], seen: markOf({ ...now, ...after }), before, after },
    };
  }, { dryRun });
}

/** Puts back what a change replaced, unless somebody changed the same thing again since. */
export async function undoDetails(tx: Tx, cohortId: string, undo: Record<string, unknown>) {
  const { before, after } = undo as { before: DetailsPatch; after: DetailsPatch };
  const now = await tx.cohort.findUniqueOrThrow({ where: { id: cohortId }, select: { ...select, creationSettings: true } });
  const keys = KEYS.filter((key) => key in before);
  if (keys.some((key) => !same(now[key], after[key]))) return refuse('stale', 'It was changed again since. Take back the newer change first.');
  await write(tx, cohortId, settingsOf(now.creationSettings), before);
  return keys.map((key) => ({ label: DETAIL_NAMES[key], before: words(key, after[key]), after: words(key, before[key]) }));
}
