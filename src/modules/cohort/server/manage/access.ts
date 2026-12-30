import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { may, RIGHTS, type KeyCan, type ManagerRole, type ProblemCode, type Right, type StatusName } from '@/src/modules/cohort/shared/manage';

/**
 * Who may do what in a live cohort. Every page, route and Claude tool comes through `seat`, which asks the database each time:
 * the 30 s role cache would let somebody go on managing after they were removed.
 */

/** Whoever acts: a person in the app, or their AI tool (`claude`, whichever it is: the name is stored in the history) with a key that opens less than they may do themselves. */
export type Actor =
  | { userId: string; via: 'web' }
  | { userId: string; via: 'claude'; keyName: string; can: readonly KeyCan[]; /** Null: every cohort they run. */ cohorts: readonly string[] | null };

const STATUS: Record<ProblemCode, number> = { not_found: 404, not_allowed: 403, stale: 409, invalid: 422, too_many: 429, failed: 500 };
export class ManageError extends Error {
  readonly status: number;
  constructor(readonly code: ProblemCode, message: string) {
    super(message);
    this.name = 'ManageError';
    this.status = STATUS[code];
  }
}
export const refuse = (code: ProblemCode, message: string): never => { throw new ManageError(code, message); };

export type Settings = Record<string, unknown> & { archivedAt?: string | null; managedAt?: string; levelSet?: boolean; workspaceId?: string };
export interface Seat {
  actor: Actor;
  userId: string;
  role: ManagerRole;
  cohort: { id: string; title: string; creatorId: string; isPublished: boolean; visibility: 'PUBLIC' | 'PRIVATE' | 'INVITE_ONLY'; settings: Settings };
}
type Db = Pick<Prisma.TransactionClient, 'cohort' | 'user'>;

/** What a key has to open. `null`: nothing Claude does by itself, a person decides it in the app. */
const KEY_FOR: Record<Right, KeyCan | null> = { look: 'look', people: 'people', edit: 'edit', run: null, own: null };

export const settingsOf = (value: unknown): Settings => (value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as Settings) } : {});
export const statusOf = (cohort: Pick<Seat['cohort'], 'isPublished' | 'visibility' | 'settings'>): StatusName =>
  (cohort.settings.archivedAt ? 'archived' : !cohort.isPublished ? 'offline' : cohort.visibility === 'PUBLIC' ? 'live' : 'private');

/** Every way in is refused with the same words, so a guessed id tells nothing about whether it exists. */
const missing = () => refuse('not_found', 'You don’t run a cohort with this address.');

export async function seat(actor: Actor, cohortId: string, right: Right = 'look', key: KeyCan | null = KEY_FOR[right], db: Db = prisma): Promise<Seat> {
  if (!actor.userId || typeof cohortId !== 'string' || !cohortId || cohortId.length > 200) return missing();
  if (actor.via === 'claude' && actor.cohorts && !actor.cohorts.includes(cohortId)) return missing();
  const [cohort, user] = await Promise.all([
    db.cohort.findUnique({
      where: { id: cohortId },
      select: { id: true, title: true, creatorId: true, isPublished: true, visibility: true, creationSettings: true, members: { where: { userId: actor.userId }, select: { role: true } } },
    }),
    db.user.findUnique({ where: { id: actor.userId }, select: { email: true } }),
  ]);
  // Everybody shares the guest account: it runs nothing.
  if (!cohort || !user || isSharedGuestAccount(user)) return missing();
  const member = cohort.members[0]?.role;
  const role: ManagerRole | null = cohort.creatorId === actor.userId ? 'owner' : member === 'CREATOR' ? 'co-manager' : member === 'MODERATOR' ? 'moderator' : null;
  if (!role) return missing();
  if (!may(role, right)) return refuse('not_allowed', `As a ${role} you can’t ${RIGHTS[right]}.`);
  if (actor.via === 'claude') {
    if (!key) return refuse('not_allowed', 'A person decides this in Undone. Use ask_owner_to_confirm to prepare it for them.');
    if (!actor.can.includes(key)) return refuse('not_allowed', `This key may not do that. It needs “${key}” access: make a new key under Your AI.`);
  }
  return {
    actor, userId: actor.userId, role,
    cohort: { id: cohort.id, title: cohort.title, creatorId: cohort.creatorId, isPublished: cohort.isPublished, visibility: cohort.visibility, settings: settingsOf(cohort.creationSettings) },
  };
}

/** The cohorts somebody runs, as a filter. The guest account is kept out by `managesNothing`. */
export const runBy = (userId: string): Prisma.CohortWhereInput => ({ OR: [{ creatorId: userId }, { members: { some: { userId, role: { in: ['CREATOR', 'MODERATOR'] } } } }] });
export async function managesNothing(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  return !user || isSharedGuestAccount(user);
}
