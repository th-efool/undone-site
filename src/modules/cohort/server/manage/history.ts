import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { CohortHistory, CohortRequest, type CohortHistoryRow } from '@/src/server/database/mongo/models/CohortManage';
import { invalidateFeedCatalogCache } from '@/src/server/infrastructure/cache/feedServerCache';
import { invalidateHomeServerCache } from '@/src/server/infrastructure/cache/homeServerCache';
import { EXPLORE_CATALOG_TAG } from '@/src/modules/feed-home/shared/explore/contracts';
import { refreshLearners } from '@/src/modules/cohort/server/cohort/enrolment.service';
import { may, type Area, type HistoryLine, type HistoryPage, type KeyCan, type RequestKind, type Right } from '@/src/modules/cohort/shared/manage';
import { refuse, seat, type Actor, type Seat } from './access';

export type Tx = Prisma.TransactionClient;
/** What a change says about itself. `null` when nothing changed, which writes nothing. */
export interface Entry { area: Area; what: string; items?: HistoryLine['items']; undo?: ({ kind: UndoKind } & Record<string, unknown>) | null }

/** Same words, same mark, whatever order the database gives the keys in. */
const steady = (value: unknown): unknown => (Array.isArray(value) ? value.map(steady)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => [key, steady(item)])) : value);
export const markOf = (value: unknown, length = 16) => createHash('sha256').update(JSON.stringify(steady(value)) ?? 'null').digest('hex').slice(0, length);

class DryRun extends Error {
  constructor(readonly result: unknown) { super('dry run'); }
}
const clip = (text: string | null) => (text && text.length > 600 ? `${text.slice(0, 599)}…` : text);

/**
 * Every change to a live cohort. The cohort is locked first, so two managers never write over each other, and the right to do it is
 * asked for under that lock. The history line is written last, inside the transaction: without it there is no change.
 * A dry run does everything and then takes it back, so what it shows is what would happen.
 */
export async function change<T>(
  actor: Actor, cohortId: string, need: { right: Right; key?: KeyCan | null },
  work: (tx: Tx, seat: Seat) => Promise<{ entry: Entry | null; result: T }>,
  { dryRun = false }: { dryRun?: boolean } = {},
): Promise<{ result: T; changeId: string | null; canUndo: boolean }> {
  await seat(actor, cohortId, need.right, need.key);
  await connectToMongoDB();
  let written: string | null = null;
  let canUndo = false;
  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM cohorts WHERE id = ${cohortId} FOR UPDATE`;
      const mine = await seat(actor, cohortId, need.right, need.key, tx);
      const { entry, result: done } = await work(tx, mine);
      if (dryRun) throw new DryRun(done);
      if (entry) {
        const id = randomUUID();
        await CohortHistory.create({
          _id: id, cohortId, at: new Date(), by: actor.userId, via: actor.via, key: actor.via === 'claude' ? actor.keyName : null, area: entry.area, what: entry.what,
          items: (entry.items ?? []).slice(0, 40).map((item) => ({ label: item.label, before: clip(item.before), after: clip(item.after) })), undo: entry.undo ?? null,
        });
        written = id;
        canUndo = !!entry.undo;
      }
      return done;
    }, { maxWait: 10_000, timeout: 30_000 });
    if (written) refreshCohort(cohortId);
    return { result, changeId: written, canUndo };
  } catch (error) {
    if (error instanceof DryRun) return { result: error.result as T, changeId: null, canUndo: false };
    if (written) await CohortHistory.deleteOne({ _id: written }).catch(() => undefined);
    throw error;
  }
}

/** What Claude asked for has happened, or can’t happen any more: nobody needs to answer it. */
export const settle = (cohortId: string, ...kinds: RequestKind[]) =>
  CohortRequest.updateMany({ cohortId, kind: { $in: kinds }, state: 'open' }, { $set: { state: 'declined' } }).exec().catch((error: unknown) => console.error('[manage] could not close questions', error));

/** Everybody sees the change on their next visit. */
export function refreshCohort(cohortId: string) {
  invalidateFeedCatalogCache();
  invalidateHomeServerCache();
  refreshLearners(cohortId);
  try {
    revalidateTag(EXPLORE_CATALOG_TAG, { expire: 0 });
  } catch (error) {
    console.error('Could not refresh Explore', error);
  }
}

const PAGE = 30;
export async function listHistory(actor: Actor, cohortId: string, { area, by, before, via }: { area?: string; by?: string; before?: string; via?: 'web' | 'claude' } = {}, limit = PAGE): Promise<HistoryPage> {
  const mine = await seat(actor, cohortId, 'look');
  await connectToMongoDB();
  const [at, id] = before?.split('_') ?? [];
  const from = at && id && Number.isFinite(Number(at)) ? new Date(Number(at)) : null;
  const rows = await CohortHistory.find({
    cohortId, ...(area ? { area } : {}), ...(by ? { by } : {}), ...(via ? { via } : {}),
    ...(from ? { $or: [{ at: { $lt: from } }, { at: from, _id: { $lt: id } }] } : {}),
  }, { 'undo.kind': 1, cohortId: 1, at: 1, by: 1, via: 1, key: 1, area: 1, what: 1, items: 1, undoneAt: 1 }).sort({ at: -1, _id: -1 }).limit(limit + 1).lean<CohortHistoryRow[]>().exec();
  const shown = rows.slice(0, limit);
  const who = [...new Set([...shown.map((row) => row.by), ...(await CohortHistory.distinct('by', { cohortId }).exec())])];
  const people = new Map((await prisma.user.findMany({ where: { id: { in: who.slice(0, 200) } }, select: { id: true, name: true, image: true } })).map((user) => [user.id, user]));
  const last = shown[shown.length - 1];
  return {
    lines: shown.map((row) => ({
      id: row._id, at: row.at.toISOString(), by: { id: row.by, name: people.get(row.by)?.name ?? 'Somebody who left', image: people.get(row.by)?.image ?? null },
      via: row.via, key: row.key ?? null, area: row.area as Area, what: row.what, items: row.items ?? [],
      undo: row.undoneAt ? 'done' : row.undo && mayUndo(mine, row.undo.kind) ? 'can' : 'no',
    })),
    next: rows.length > limit && last ? `${last.at.getTime()}_${last._id}` : null,
    people: [...people.values()].map((user) => ({ id: user.id, name: user.name ?? 'Somebody' })),
  };
}

/** Taking something back needs the same right as doing it. Whose role it is gets asked again by the handler. */
export const UNDO_NEEDS = {
  details: { right: 'edit', key: 'edit' }, scores: { right: 'edit', key: 'edit' }, chat: { right: 'edit', key: 'edit' },
  // Lessons go live, and doors open, only when a person says so.
  lessons: { right: 'edit', key: null }, doors: { right: 'run', key: null },
  removed: { right: 'people', key: 'people' }, role: { right: 'run', key: 'people' }, invited: { right: 'run', key: 'people' },
} as const satisfies Record<string, { right: Right; key: KeyCan | null }>;
export type UndoKind = keyof typeof UNDO_NEEDS;
const mayUndo = (mine: Seat, kind: string) => {
  const need = UNDO_NEEDS[kind as UndoKind];
  return !!need && may(mine.role, need.right) && (mine.actor.via === 'web' || (!!need.key && mine.actor.can.includes(need.key)));
};

export async function findEntry(cohortId: string, id: string): Promise<CohortHistoryRow> {
  await connectToMongoDB();
  const row = typeof id === 'string' ? await CohortHistory.findOne({ _id: id, cohortId }).lean<CohortHistoryRow>().exec() : null;
  if (!row) return refuse('not_found', 'That change is no longer in the history.');
  if (row.undoneAt) return refuse('stale', 'That was already taken back.');
  if (!row.undo) return refuse('invalid', 'That can’t be taken back.');
  return row;
}
/** `by` null: the taking back failed, so it can be tried again. */
export const markUndone = (id: string, by: string | null) => CohortHistory.updateOne({ _id: id }, { $set: { undoneAt: by ? new Date() : null, undoneBy: by } }).exec();
