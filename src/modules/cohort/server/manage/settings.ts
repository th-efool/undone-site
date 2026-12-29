import 'server-only';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { CohortDraft, CohortHistory, CohortRequest, type CohortRequestRow } from '@/src/server/database/mongo/models/CohortManage';
import { invalidateCohortMember } from '@/src/server/infrastructure/auth/permissionsCache';
import { appendMessage } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import { hasRestrictedSources } from '@/src/modules/cohort-builder/shared/studio';
import { tell } from '@/src/modules/social/shared/tell';
import { DOORS, managePath, type Door, type SettingsPage } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { refuse, seat, statusOf, type Actor, type Seat, type Settings } from './access';
import { change, markOf, refreshCohort, settle, type Tx } from './history';

const DAY = 86_400_000;

const doorOf = (visibility: string, link: boolean, invites: number): Door => (visibility === 'PUBLIC' ? 'everybody' : link || invites ? 'invited' : 'nobody');
const openLink = (row: { inviteCode: string | null; inviteExpiresAt: Date | null }) => !!row.inviteCode && !(row.inviteExpiresAt && row.inviteExpiresAt <= new Date());
const waiting = () => ({ acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } });

export async function readSettings(actor: Actor, cohortId: string): Promise<SettingsPage> {
  const mine = await seat(actor, cohortId, 'look');
  await connectToMongoDB();
  const [row, lessons, events, heirs, offer] = await Promise.all([
    prisma.cohort.findUniqueOrThrow({ where: { id: cohortId }, select: { visibility: true, inviteCode: true, inviteExpiresAt: true, community: { select: { chatEnabled: true } }, _count: { select: { members: true, invitations: { where: waiting() } } } } }),
    prisma.lesson.count({ where: { season: { cohortId }, isPublished: true } }),
    prisma.studyRoom.count({ where: { cohortId, status: 'OPEN', endsAt: { gt: new Date() } } }),
    mine.role === 'owner' ? prisma.cohortMember.findMany({ where: { cohortId, role: 'CREATOR', userId: { not: actor.userId } }, select: { user: { select: { id: true, name: true, image: true } } } }) : [],
    CohortRequest.findOne({ cohortId, kind: 'own', state: 'open', until: { $gt: new Date() } }).lean<CohortRequestRow>().exec(),
  ]);
  const to = offer && await prisma.user.findUnique({ where: { id: offer.forUser! }, select: { name: true } });
  return {
    door: doorOf(row.visibility, openLink(row), row._count.invitations), status: statusOf(mine.cohort), chat: row.community?.chatEnabled ?? null, title: mine.cohort.title,
    counts: { learners: row._count.members, lessons, events }, heirs: heirs.map(({ user }) => ({ ...user, name: user.name ?? 'Somebody' })),
    offer: offer && { id: offer._id, to: to?.name ?? 'Somebody', until: offer.until.toISOString() },
  };
}

// ---- Who gets in, online or not -------------------------------------------------------------------------------------

type Saved = { visibility: 'PUBLIC' | 'PRIVATE' | 'INVITE_ONLY'; inviteCode: string | null; inviteExpiresAt: string | null; isPublished: boolean; archivedAt: string | null };
const doorSelect = { visibility: true, inviteCode: true, inviteExpiresAt: true, isPublished: true } satisfies Prisma.CohortSelect;
const remember = async (tx: Tx, mine: Seat): Promise<Saved> => {
  const row = await tx.cohort.findUniqueOrThrow({ where: { id: mine.cohort.id }, select: doorSelect });
  return { ...row, inviteExpiresAt: row.inviteExpiresAt?.toISOString() ?? null, archivedAt: mine.cohort.settings.archivedAt ?? null };
};
const save = (tx: Tx, mine: Seat, data: Prisma.CohortUpdateInput, settings: Partial<Settings> = {}) =>
  tx.cohort.update({ where: { id: mine.cohort.id }, data: { ...data, creationSettings: { ...mine.cohort.settings, managedAt: new Date().toISOString(), ...settings } as Prisma.InputJsonValue } });

/** Something to learn, and nothing in it that was meant for a few people only. */
async function fitForAll(tx: Tx, mine: Seat) {
  const [{ lessons, closed }] = await tx.$queryRaw<{ lessons: number; closed: boolean }[]>`
    SELECT count(*) FILTER (WHERE l."isPublished" AND jsonb_typeof(l.chunks) = 'array')::int AS lessons,
      COALESCE(bool_or(l."isPublished" AND jsonb_typeof(l.chunks) = 'array' AND l.chunks @> '[{"restricted": true}]'), false) AS closed
    FROM lessons l JOIN seasons s ON s.id = l."seasonId" WHERE s."cohortId" = ${mine.cohort.id}`;
  if (!lessons) refuse('invalid', 'Add a lesson first. There is nothing to learn here yet.');
  return closed;
}

export function setDoor(actor: Actor, cohortId: string, door: Door, { dryRun }: { dryRun?: boolean } = {}) {
  if (!Object.hasOwn(DOORS, door)) return refuse('invalid', 'Pick who can join.');
  return change(actor, cohortId, { right: 'run' }, async (tx, mine) => {
    const before = await remember(tx, mine);
    const invites = await tx.cohortInvitation.count({ where: { cohortId, email: { not: null }, ...waiting() } });
    const link = openLink({ inviteCode: before.inviteCode, inviteExpiresAt: before.inviteExpiresAt ? new Date(before.inviteExpiresAt) : null });
    const now = doorOf(before.visibility, link, invites);
    if (now === door) return { entry: null, result: { door } };
    if (mine.cohort.settings.archivedAt) return refuse('invalid', 'Take this cohort out of the archive first.');
    if (door === 'everybody') {
      if (await fitForAll(tx, mine) || await hasRestrictedSources(mine.cohort.settings)) return refuse('invalid', 'Some lessons come from private sources, so this cohort can’t be open to everybody. Hide or replace those lessons first.');
      await save(tx, mine, { visibility: 'PUBLIC' });
      const chat = await tx.channel.findFirst({ where: { community: { cohort: { id: cohortId, members: { some: { userId: { not: actor.userId } } } } } }, orderBy: { createdAt: 'asc' }, select: { id: true } });
      if (chat) await appendMessage(tx, chat.id, { authorId: actor.userId, kind: 'SERVICE', content: '', data: { what: 'public' } });
    } else if (door === 'invited') {
      await save(tx, mine, { visibility: 'INVITE_ONLY', ...(link ? {} : { inviteCode: randomBytes(12).toString('base64url'), inviteExpiresAt: new Date(Date.now() + 30 * DAY) }) });
    } else {
      await save(tx, mine, { visibility: 'PRIVATE', inviteCode: null, inviteExpiresAt: null });
      await tx.cohortInvitation.updateMany({ where: { cohortId, ...waiting() }, data: { revokedAt: new Date() } });
    }
    return { entry: { area: 'settings', what: 'changed who can join', items: [{ label: 'Who can join', before: DOORS[now], after: DOORS[door] }], undo: { kind: 'doors', before, after: await rememberAfter(tx, cohortId) } }, result: { door } };
  }, { dryRun }).then(async (done) => { if (!dryRun && door === 'everybody') await settle(cohortId, 'open-to-everybody'); return done; });
}
const rememberAfter = async (tx: Tx, cohortId: string): Promise<Saved> => {
  const row = await tx.cohort.findUniqueOrThrow({ where: { id: cohortId }, select: { ...doorSelect, creationSettings: true } });
  return { visibility: row.visibility, inviteCode: row.inviteCode, isPublished: row.isPublished, inviteExpiresAt: row.inviteExpiresAt?.toISOString() ?? null, archivedAt: (row.creationSettings as Settings | null)?.archivedAt ?? null };
};

/** Offline: nobody but those who run it can open it. Everybody stays a member and keeps their progress. */
export function setOnline(actor: Actor, cohortId: string, online: boolean, { dryRun }: { dryRun?: boolean } = {}) {
  return change(actor, cohortId, { right: 'run' }, async (tx, mine) => {
    if (mine.cohort.settings.archivedAt) return refuse('invalid', 'Take this cohort out of the archive first.');
    if (mine.cohort.isPublished === online) return { entry: null, result: { online } };
    const before = await remember(tx, mine);
    if (online && await fitForAll(tx, mine) && mine.cohort.visibility === 'PUBLIC') return refuse('invalid', 'Some lessons come from private sources. Hide them, or let people in by invite only.');
    await save(tx, mine, { isPublished: online });
    return { entry: { area: 'settings', what: online ? 'put the cohort back online' : 'took the cohort offline', undo: { kind: 'doors', before, after: await rememberAfter(tx, cohortId) } }, result: { online } };
  }, { dryRun }).then(async (done) => { if (!dryRun) await settle(cohortId, online ? 'go-online' : 'go-offline'); return done; });
}

/** Offline and out of the way. Taking it back out returns it to how it was. */
export function setArchived(actor: Actor, cohortId: string, archived: boolean, { dryRun }: { dryRun?: boolean } = {}) {
  return change(actor, cohortId, { right: 'own' }, async (tx, mine) => {
    if (!!mine.cohort.settings.archivedAt === archived) return { entry: null, result: { archived } };
    await save(tx, mine, { isPublished: archived ? false : mine.cohort.settings.archivedOnline === true }, archived ? { archivedAt: new Date().toISOString(), archivedOnline: mine.cohort.isPublished } : { archivedAt: null, archivedOnline: undefined });
    return { entry: { area: 'settings', what: archived ? 'archived the cohort' : 'took the cohort out of the archive' }, result: { archived } };
  }, { dryRun }).then(async (done) => { if (!dryRun) await settle(cohortId, ...(archived ? ['archive', 'go-offline', 'go-online', 'open-to-everybody'] as const : ['delete'] as const)); return done; });
}

export async function undoDoors(tx: Tx, mine: Seat, undo: Record<string, unknown>) {
  const { before, after } = undo as { before: Saved; after: Saved };
  const now = await remember(tx, mine);
  if (markOf(now) !== markOf(after)) return refuse('stale', 'This was changed again since. Change it under Settings.');
  if (before.isPublished && before.visibility === 'PUBLIC' && (await fitForAll(tx, mine) || await hasRestrictedSources(mine.cohort.settings))) return refuse('invalid', 'Some lessons come from private sources, so this cohort can’t be open to everybody.');
  const { archivedAt: _kept, inviteExpiresAt, ...row } = before;
  await save(tx, mine, { ...row, inviteExpiresAt: inviteExpiresAt ? new Date(inviteExpiresAt) : null });
  return { items: [{ label: 'Who can join, and whether it is online', before: null, after: 'Back to how it was' }] };
}

// ---- Gone for good --------------------------------------------------------------------------------------------------

/** Only from the archive, only by the owner, only with the title typed. There is no way back. */
export async function deleteCohort(actor: Actor, cohortId: string, typed: unknown) {
  const mine = await seat(actor, cohortId, 'own');
  if (!mine.cohort.settings.archivedAt) return refuse('invalid', 'Archive this cohort first. Deleting comes after that.');
  if (typeof typed !== 'string' || typed.trim() !== mine.cohort.title.trim()) return refuse('invalid', 'Type the title exactly to delete this cohort.');
  const people = await prisma.cohortMember.findMany({ where: { cohortId }, select: { userId: true } });
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM cohorts WHERE id = ${cohortId} FOR UPDATE`;
    const still = await seat(actor, cohortId, 'own', null, tx);
    if (!still.cohort.settings.archivedAt) refuse('stale', 'Somebody took it out of the archive meanwhile.');
    // Rooms outlive their cohort; its planned evenings should not.
    await tx.studyRoom.updateMany({ where: { cohortId, status: 'OPEN' }, data: { status: 'CLOSED', closedAt: new Date(), onlineCount: 0 } });
    await tx.cohort.delete({ where: { id: cohortId } });
  }, { maxWait: 10_000, timeout: 60_000 });
  await connectToMongoDB();
  await Promise.all([CohortDraft.deleteOne({ _id: cohortId }).exec(), CohortHistory.deleteMany({ cohortId }).exec(), CohortRequest.deleteMany({ cohortId }).exec()]);
  for (const { userId } of people) invalidateCohortMember(cohortId, userId);
  refreshCohort(cohortId);
}

// ---- Handing over ---------------------------------------------------------------------------------------------------

/** An offer, not a transfer: it needs the other person's yes, and they have to be a co-manager already. */
export async function offerCohort(actor: Actor, cohortId: string, userId: unknown) {
  const mine = await seat(actor, cohortId, 'own');
  const heir = typeof userId === 'string' && userId !== actor.userId ? await prisma.cohortMember.findFirst({ where: { cohortId, userId, role: 'CREATOR' }, select: { user: { select: { id: true, name: true } } } }) : null;
  if (!heir) return refuse('invalid', 'Make this person a co-manager first. Then you can hand the cohort over to them.');
  await connectToMongoDB();
  await CohortRequest.updateMany({ cohortId, kind: 'own', state: 'open' }, { $set: { state: 'declined' } }).exec();
  const id = randomUUID();
  await CohortRequest.create({ _id: id, cohortId, kind: 'own', data: {}, by: actor.userId, forUser: heir.user.id, at: new Date(), until: new Date(Date.now() + 7 * DAY), state: 'open' });
  await tell(heir.user.id, { type: 'cohort_offer', actorId: actor.userId, title: 'You are offered a cohort', body: mine.cohort.title, ref: managePath(cohortId) });
  return { id, to: heir.user.name ?? 'Somebody' };
}
/** The yes. The one who offered stays as a co-manager. */
export async function takeOver(actor: Actor, cohortId: string, offeredBy: string) {
  const answer = await change(actor, cohortId, { right: 'run' }, async (tx, mine) => {
    if (mine.cohort.creatorId !== offeredBy || mine.role !== 'co-manager') return refuse('stale', 'This offer no longer stands.');
    await tx.cohort.update({ where: { id: cohortId }, data: { creatorId: actor.userId } });
    await tx.cohortMember.upsert({ where: { cohortId_userId: { cohortId, userId: offeredBy } }, update: { role: 'CREATOR' }, create: { cohortId, userId: offeredBy, role: 'CREATOR' } });
    return { entry: { area: 'settings', what: 'took over the cohort' }, result: { title: mine.cohort.title } };
  });
  for (const userId of [actor.userId, offeredBy]) invalidateCohortMember(cohortId, userId);
  await tell(offeredBy, { type: 'cohort_offer', actorId: actor.userId, title: 'Your cohort was taken over', body: answer.result.title, ref: managePath(cohortId) });
  return answer;
}

// ---- Chat -----------------------------------------------------------------------------------------------------------

export function setChat(actor: Actor, cohortId: string, on: boolean, { dryRun }: { dryRun?: boolean } = {}) {
  return change(actor, cohortId, { right: 'edit' }, async (tx) => {
    const now = await tx.community.findUnique({ where: { cohortId }, select: { chatEnabled: true } });
    if (!now) return refuse('invalid', 'This cohort has no group chat.');
    if (now.chatEnabled === on) return { entry: null, result: { on } };
    await tx.community.update({ where: { cohortId }, data: { chatEnabled: on } });
    return { entry: { area: 'together', what: on ? 'turned the group chat on' : 'turned the group chat off', undo: { kind: 'chat', on: !on } }, result: { on } };
  }, { dryRun });
}
export async function undoChat(tx: Tx, mine: Seat, undo: Record<string, unknown>) {
  const { count } = await tx.community.updateMany({ where: { cohortId: mine.cohort.id, chatEnabled: !undo.on }, data: { chatEnabled: undo.on as boolean } });
  if (!count) return refuse('stale', 'It was changed again since.');
  return { items: [{ label: 'Group chat', before: null, after: undo.on ? 'On' : 'Off' }] };
}
export const people = (count: number) => plural(count, 'person').replace('persons', 'people');
