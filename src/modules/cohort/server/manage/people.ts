import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { invalidateHomeServerCache } from '@/src/server/infrastructure/cache/homeServerCache';
import { invalidateFeedCatalogCache } from '@/src/server/infrastructure/cache/feedServerCache';
import { invalidateCohortMember } from '@/src/server/infrastructure/auth/permissionsCache';
import { sendTransactionalEmail } from '@/src/server/infrastructure/email/mailer';
import { syncEnrollmentMongoPreferences } from '@/src/modules/messaging/server/messaging/enrollment-effects.service';
import { readPrivacy } from '@/src/modules/social/shared/people';
import { tell } from '@/src/modules/social/shared/tell';
import { LIMITS, managePath, may, ROLE_NAMES, STATE_NAMES, type InviteLine, type PeoplePage, type PersonLine, type RemovedPerson, type Role, type State } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { refuse, seat, type Actor, type Seat } from './access';
import { change, type Tx } from './history';
import { stateOf, waysOf } from './overview';

const RANK: Record<Role, number> = { learner: 0, moderator: 1, 'co-manager': 2, owner: 3 };
const roleOf = (creatorId: string, userId: string, role: 'EXPLORER' | 'MODERATOR' | 'CREATOR'): Role =>
  (creatorId === userId ? 'owner' : role === 'CREATOR' ? 'co-manager' : role === 'MODERATOR' ? 'moderator' : 'learner');
const STORED = { learner: 'EXPLORER', moderator: 'MODERATOR', 'co-manager': 'CREATOR' } as const;
/** Nobody touches themselves, their equals or anybody above. */
const over = (mine: Pick<Seat, 'role' | 'userId'>, userId: string, role: Role) => mine.userId !== userId && RANK[mine.role] > RANK[role];

// ---- Who is in ------------------------------------------------------------------------------------------------------

export interface PeopleFilter { q?: string; group?: 'learners' | 'team'; state?: State; cursor?: string; limit?: number }
const personSelect = { id: true, name: true, username: true, image: true, socialProfile: { select: { privacy: true } } } satisfies Prisma.UserSelect;

/** What a manager may know about somebody: who they are, since when, how much of this cohort they finished. Never an address, minutes or times. */
export async function listPeople(actor: Actor, cohortId: string, { q, group, state, cursor, limit = LIMITS.pageSize }: PeopleFilter = {}): Promise<PeoplePage> {
  const mine = await seat(actor, cohortId, 'look');
  const { creatorId } = mine.cohort;
  const { people: ways } = await waysOf(cohortId);
  const and: Prisma.CohortMemberWhereInput[] = [];
  const words = q?.trim().slice(0, 80);
  if (words) and.push({ user: { OR: [{ name: { contains: words, mode: 'insensitive' } }, { username: { contains: words.replace(/^@/, ''), mode: 'insensitive' } }] } });
  if (group === 'team') and.push({ OR: [{ role: { not: 'EXPLORER' } }, { userId: creatorId }] });
  if (group === 'learners') and.push({ role: 'EXPLORER', userId: { not: creatorId } });
  if (state) {
    const now = Date.now();
    if (state === 'new') and.push({ userId: { notIn: [...ways.keys()] } });
    else {
      const hidden = state === 'finished' ? [] : (await prisma.cohortMember.findMany({ where: { cohortId, user: { socialProfile: { privacy: { path: ['days'], equals: 'me' } } } }, select: { userId: true } })).map((row) => row.userId);
      const keep = new Set(hidden);
      and.push({ userId: { in: [...ways].filter(([id, way]) => !keep.has(id) && stateOf(way, now) === state).map(([id]) => id) } });
    }
  }
  const where: Prisma.CohortMemberWhereInput = { cohortId, ...(and.length ? { AND: and } : {}) };
  const [at, id] = cursor?.split('_', 2) ?? [];
  const from = at && id && Number.isFinite(Number(at)) ? { joinedAt: new Date(Number(at)), userId: id } : null;
  const take = Math.min(Math.max(limit, 1), 200);
  const [rows, total, matching] = await Promise.all([
    prisma.cohortMember.findMany({
      where: from ? { AND: [where, { OR: [{ joinedAt: { lt: from.joinedAt } }, { joinedAt: from.joinedAt, userId: { gt: from.userId } }] }] } : where,
      orderBy: [{ joinedAt: 'desc' }, { userId: 'asc' }], take: take + 1, select: { role: true, joinedAt: true, user: { select: personSelect } },
    }),
    prisma.cohortMember.count({ where: { cohortId } }), prisma.cohortMember.count({ where }),
  ]);
  const shown = rows.slice(0, take);
  const last = shown[shown.length - 1];
  const people = shown.map(({ role: stored, joinedAt, user }): PersonLine => {
    const role = roleOf(creatorId, user.id, stored);
    const way = ways.get(user.id);
    const now = stateOf(way);
    const quiet = readPrivacy(user.socialProfile?.privacy).days === 'me';
    return {
      id: user.id, name: user.name ?? 'Somebody', username: user.username, image: user.image, role, me: user.id === actor.userId, joinedAt: joinedAt.toISOString(), done: way?.share ?? 0,
      state: quiet && (now === 'learning' || now === 'quiet') ? null : now, mine: over(mine, user.id, role),
    };
  });
  if (group === 'team') people.sort((a, b) => RANK[b.role] - RANK[a.role]);
  return { people, total, matching, next: rows.length > take && last ? `${last.joinedAt.getTime()}_${last.user.id}` : null };
}

/** Names as they stand, without addresses. A name that starts like a formula is kept from becoming one. */
export async function exportPeople(actor: Actor, cohortId: string): Promise<string> {
  await seat(actor, cohortId, 'run');
  const cell = (value: string | number) => { const words = String(value); return `"${(/^[=+\-@\t\r]/.test(words) ? `'${words}` : words).replaceAll('"', '""')}"`; };
  const lines = [['Name', 'Username', 'Role', 'Joined', 'Finished %', 'Now'].map(cell).join(',')];
  let cursor: string | undefined;
  do {
    const page = await listPeople(actor, cohortId, { cursor, limit: 200 });
    for (const person of page.people) lines.push([person.name, person.username ?? '', ROLE_NAMES[person.role], person.joinedAt.slice(0, 10), person.done, person.state ? STATE_NAMES[person.state] : 'Kept private'].map(cell).join(','));
    cursor = page.next ?? undefined;
  } while (cursor && lines.length < 50_000);
  return `\uFEFF${lines.join('\r\n')}`;
}

export async function listRemoved(actor: Actor, cohortId: string): Promise<RemovedPerson[]> {
  await seat(actor, cohortId, 'people');
  const rows = await prisma.cohortRemoval.findMany({ where: { cohortId }, orderBy: { createdAt: 'desc' }, take: 200, select: { createdAt: true, user: { select: { id: true, name: true, image: true } } } });
  return rows.map(({ user, createdAt }) => ({ id: user.id, name: user.name ?? 'Somebody', image: user.image, at: createdAt.toISOString() }));
}

// ---- Roles, out, back -----------------------------------------------------------------------------------------------

const ids = z.array(z.string().min(1).max(200)).min(1).max(LIMITS.peoplePerCall).transform((list) => [...new Set(list)]);
const pickIds = (input: unknown) => { const parsed = ids.safeParse(input); return parsed.success ? parsed.data : refuse('invalid', `Pick between 1 and ${LIMITS.peoplePerCall} people.`); };
const names = (list: { name: string | null }[]) => (list.length === 1 ? list[0].name ?? 'somebody' : plural(list.length, 'person').replace('persons', 'people'));

async function membersOf(tx: Tx, mine: Seat, userIds: string[]) {
  const rows = await tx.cohortMember.findMany({ where: { cohortId: mine.cohort.id, userId: { in: userIds } }, select: { role: true, joinedAt: true, user: { select: { id: true, name: true } } } });
  if (rows.length !== userIds.length) return refuse('not_found', userIds.length === 1 ? 'That person is not in this cohort.' : 'Some of these people are not in this cohort any more.');
  return rows.map((row) => ({ id: row.user.id, name: row.user.name, stored: row.role, joinedAt: row.joinedAt, role: roleOf(mine.cohort.creatorId, row.user.id, row.role) }));
}
/** Seats, chats, feed and Home all follow at once. */
async function moved(cohortId: string, userIds: string[], action?: 'enroll' | 'hide') {
  for (const userId of userIds) {
    invalidateCohortMember(cohortId, userId);
    invalidateHomeServerCache(userId);
    invalidateFeedCatalogCache(userId);
    if (action) await syncEnrollmentMongoPreferences({ userId, cohortId, action });
  }
}

/** Learner, moderator or co-manager. Only the owner decides about co-managers, and never through Claude: they can edit everything. */
export async function setRole(actor: Actor, cohortId: string, userIds: unknown, to: 'learner' | 'moderator' | 'co-manager', { dryRun }: { dryRun?: boolean } = {}) {
  if (!Object.hasOwn(STORED, to)) return refuse('invalid', 'Pick learner, moderator or co-manager.');
  const picked = pickIds(userIds);
  const top = to === 'co-manager';
  const answer = await change(actor, cohortId, top ? { right: 'own', key: null } : { right: 'run', key: 'people' }, async (tx, mine) => {
    const people = await membersOf(tx, mine, picked);
    for (const person of people) {
      if (!over(mine, person.id, person.role)) return refuse('not_allowed', person.id === actor.userId ? 'You can’t change your own role.' : `You can’t change the role of ${person.name ?? 'this person'}.`);
      if (person.role === 'co-manager' && actor.via === 'claude') return refuse('not_allowed', 'A person decides about co-managers, in Undone under People.');
    }
    const changed = people.filter((person) => person.role !== to);
    if (!changed.length) return { entry: null, result: { changed: [] as { id: string; name: string; from: Role }[] } };
    await tx.cohortMember.updateMany({ where: { cohortId, userId: { in: changed.map((person) => person.id) } }, data: { role: STORED[to] } });
    return {
      entry: {
        area: 'people', what: `made ${names(changed)} ${to === 'learner' ? (changed.length === 1 ? 'a learner' : 'learners') : changed.length === 1 ? `a ${to}` : `${to}s`}`,
        items: changed.map((person) => ({ label: person.name ?? 'Somebody', before: ROLE_NAMES[person.role], after: ROLE_NAMES[to] })), undo: { kind: 'role', to: STORED[to], people: changed.map((person) => ({ id: person.id, from: person.stored })) },
      },
      result: { changed: changed.map((person) => ({ id: person.id, name: person.name ?? 'Somebody', from: person.role })) },
    };
  }, { dryRun });
  if (answer.changeId) {
    await moved(cohortId, answer.result.changed.map((person) => person.id));
    const { title } = await prisma.cohort.findUniqueOrThrow({ where: { id: cohortId }, select: { title: true } });
    // Good news is told. Losing a role is seen by whoever looks, and is theirs to talk about.
    for (const person of answer.result.changed) if (RANK[to] > RANK[person.from]) await tell(person.id, { type: 'cohort_role', actorId: actor.userId, title: `You are a ${to} now`, body: title, ref: managePath(cohortId) });
  }
  return answer;
}

/** Out, and not back in until allowed. Their progress and what they wrote stay. */
export async function removePeople(actor: Actor, cohortId: string, userIds: unknown, { dryRun }: { dryRun?: boolean } = {}) {
  const picked = pickIds(userIds);
  if (actor.via === 'claude' && !dryRun) {
    await seat(actor, cohortId, 'people');
    // Counted by person, so five calls for one each end at the same place as one call for five.
    let fine = picked.length <= LIMITS.claudeRemoves;
    for (let left = picked.length; fine && left > 0; left--) fine = await countTry('claude_removes', `${actor.userId}:${cohortId}`, LIMITS.claudeRemoves);
    if (!fine) {
      return refuse('not_allowed', `More than ${LIMITS.claudeRemoves} people in an hour is for a person to decide. Use ask_owner_to_confirm to prepare it.`);
    }
  }
  const answer = await change(actor, cohortId, { right: 'people' }, async (tx, mine) => {
    const people = await membersOf(tx, mine, picked);
    const kept = people.find((person) => !over(mine, person.id, person.role));
    if (kept) return refuse('not_allowed', kept.id === actor.userId ? 'You can’t remove yourself.' : `You can’t remove ${kept.name ?? 'this person'}: ${kept.role === 'owner' ? 'this is their cohort' : `they are a ${kept.role}`}.`);
    if (actor.via === 'claude' && people.some((person) => person.role === 'co-manager')) return refuse('not_allowed', 'A person decides about co-managers, in Undone under People.');
    // The time says which removal this was, so taking it back never undoes a later one.
    const at = new Date();
    await tx.cohortRemoval.deleteMany({ where: { cohortId, userId: { in: people.map((person) => person.id) } } });
    await tx.cohortRemoval.createMany({ data: people.map((person) => ({ cohortId, userId: person.id, createdAt: at })) });
    await tx.cohortMember.deleteMany({ where: { cohortId, userId: { in: people.map((person) => person.id) } } });
    return {
      entry: {
        area: 'people', what: `removed ${names(people)}`, items: people.length > 1 ? people.map((person) => ({ label: person.name ?? 'Somebody', before: ROLE_NAMES[person.role], after: 'Out' })) : [],
        undo: { kind: 'removed', at: at.toISOString(), people: people.map((person) => ({ id: person.id, role: person.stored, joinedAt: person.joinedAt.toISOString() })) },
      },
      result: { removed: people.map((person) => ({ id: person.id, name: person.name ?? 'Somebody' })) },
    };
  }, { dryRun });
  if (answer.changeId) await moved(cohortId, picked, 'hide');
  return answer;
}

/** They may join again; they are not put back in by themselves. */
export function allowBack(actor: Actor, cohortId: string, userIds: unknown, { dryRun }: { dryRun?: boolean } = {}) {
  const picked = pickIds(userIds);
  return change(actor, cohortId, { right: 'people' }, async (tx) => {
    const rows = await tx.cohortRemoval.findMany({ where: { cohortId, userId: { in: picked } }, select: { user: { select: { id: true, name: true } } } });
    if (!rows.length) return refuse('not_found', 'Nobody by that id was removed from this cohort.');
    await tx.cohortRemoval.deleteMany({ where: { cohortId, userId: { in: rows.map((row) => row.user.id) } } });
    return { entry: { area: 'people', what: `let ${names(rows.map((row) => row.user))} come back` }, result: { allowed: rows.map((row) => ({ id: row.user.id, name: row.user.name ?? 'Somebody' })) } };
  }, { dryRun });
}

export async function undoRemoved(tx: Tx, mine: Seat, undo: Record<string, unknown>) {
  const cohortId = mine.cohort.id;
  const saved = undo.people as { id: string; role: 'EXPLORER' | 'MODERATOR' | 'CREATOR'; joinedAt: string }[];
  if (saved.some((person) => !over(mine, person.id, roleOf(mine.cohort.creatorId, person.id, person.role)))) return refuse('not_allowed', 'Somebody above you has to take this one back.');
  if (mine.actor.via === 'claude' && saved.some((person) => person.role === 'CREATOR')) return refuse('not_allowed', 'A person decides about co-managers, in Undone under People.');
  // Whoever deleted their account, was let back or was removed again meanwhile stays as they are.
  const out = await tx.cohortRemoval.findMany({ where: { cohortId, userId: { in: saved.map((person) => person.id) }, createdAt: new Date(undo.at as string) }, select: { user: { select: { id: true, name: true } } } });
  if (!out.length) return refuse('stale', 'That was changed again since.');
  const alive = new Map(out.map(({ user }) => [user.id, user.name]));
  const people = saved.filter((person) => alive.has(person.id));
  await tx.cohortRemoval.deleteMany({ where: { cohortId, userId: { in: people.map((person) => person.id) } } });
  await tx.cohortMember.createMany({ data: people.map((person) => ({ cohortId, userId: person.id, role: person.role, joinedAt: new Date(person.joinedAt) })), skipDuplicates: true });
  return { items: people.map((person) => ({ label: alive.get(person.id) ?? 'Somebody', before: null, after: 'Back in' })), after: () => moved(cohortId, people.map((person) => person.id), 'enroll') };
}
export async function undoRole(tx: Tx, mine: Seat, undo: Record<string, unknown>) {
  const cohortId = mine.cohort.id;
  const { to, people } = undo as { to: 'EXPLORER' | 'MODERATOR' | 'CREATOR'; people: { id: string; from: 'EXPLORER' | 'MODERATOR' | 'CREATOR' }[] };
  const now = await tx.cohortMember.findMany({ where: { cohortId, userId: { in: people.map((person) => person.id) }, role: to }, select: { userId: true, user: { select: { name: true } } } });
  const back = people.filter((person) => now.some((row) => row.userId === person.id));
  if (!back.length) return refuse('stale', 'Their role was changed again since.');
  const owns = may(mine.role, 'own') && mine.actor.via === 'web';
  if (back.some((person) => person.id === mine.userId || ((to === 'CREATOR' || person.from === 'CREATOR') && !owns))) return refuse('not_allowed', 'Only the owner decides about co-managers.');
  for (const person of back) await tx.cohortMember.update({ where: { cohortId_userId: { cohortId, userId: person.id } }, data: { role: person.from } });
  return { items: back.map((person) => ({ label: now.find((row) => row.userId === person.id)?.user.name ?? 'Somebody', before: ROLE_NAMES[roleOf('', person.id, to)], after: ROLE_NAMES[roleOf('', person.id, person.from)] })), after: () => moved(cohortId, back.map((person) => person.id)) };
}

// ---- Invites by email -----------------------------------------------------------------------------------------------

const INVITE_DAYS = 30;
/** Tells an email invite from the cohort's own link at first sight. */
const MARK = 'e_';
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const makeToken = () => `${MARK}${randomBytes(24).toString('base64url')}`;
const until = () => new Date(Date.now() + INVITE_DAYS * 86_400_000);
const html = (words: string) => words.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const oneLine = (words: string) => words.replace(/[\r\n]+/g, ' ').slice(0, 120);

export async function listInvites(actor: Actor, cohortId: string): Promise<InviteLine[]> {
  await seat(actor, cohortId, 'run', 'people');
  const rows = await prisma.cohortInvitation.findMany({
    where: { cohortId, email: { not: null }, revokedAt: null }, orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, email: true, createdAt: true, expiresAt: true, acceptedAt: true, inviter: { select: { name: true } } },
  });
  // Claude needs to tell them apart, not to know the whole address.
  const show = (email: string) => (actor.via === 'claude' ? email.replace(/^(.).*(@.*)$/, '$1…$2') : email);
  return rows.map((row) => ({ id: row.id, email: show(row.email!), by: row.inviter.name ?? 'Somebody', sentAt: row.createdAt.toISOString(), until: row.expiresAt.toISOString(), state: row.acceptedAt ? 'joined' : row.expiresAt <= new Date() ? 'ended' : 'waiting' }));
}

const mail = (to: string, token: string, origin: string, by: string, title: string) => {
  const url = `${origin}/invite/${token}`;
  return sendTransactionalEmail({
    to, subject: `${oneLine(by)} invites you to “${oneLine(title)}”`,
    text: `${by} saved you a seat in “${title}” on Undone.\n\nTake your seat: ${url}\n\nThe link is for you alone and works for ${INVITE_DAYS} days. If you don’t know ${by}, ignore this email.`,
    html: `<p>${html(by)} saved you a seat in “${html(title)}” on Undone.</p><p><a href="${html(url)}">Take your seat</a></p><p>The link is for you alone and works for ${INVITE_DAYS} days. If you don’t know ${html(by)}, ignore this email.</p>`,
  });
};
export interface SentInvite { email: string; id: string; sent: boolean; /** To hand over by yourself. Never given to Claude. */ link: string | null }

/** One link per address, for one person. Asking again renews the invite instead of adding a second. */
export async function inviteByEmail(actor: Actor, cohortId: string, input: unknown, origin: string, { dryRun }: { dryRun?: boolean } = {}) {
  const parsed = z.array(z.string().trim().toLowerCase().pipe(z.email())).min(1).max(LIMITS.emailsPerCall).safeParse(input);
  if (!parsed.success) return refuse('invalid', parsed.error.issues[0]?.code === 'invalid_format' ? 'One of these is not an email address.' : `Up to ${LIMITS.emailsPerCall} addresses at once.`);
  const emails = [...new Set(parsed.data)];
  await seat(actor, cohortId, 'run', 'people');
  if (!dryRun) for (let left = emails.length; left > 0; left--) if (!(await countTry('cohort_email', actor.userId, 100, 24 * 60))) return refuse('too_many', 'That’s 100 invites today. Use the invite link, or go on tomorrow.');
  const tokens = new Map(emails.map((email) => [email, makeToken()]));
  const answer = await change(actor, cohortId, { right: 'run', key: 'people' }, async (tx, mine) => {
    if (!mine.cohort.isPublished) return refuse('invalid', 'This cohort is offline. Put it back online before inviting people.');
    const inside = await tx.cohortMember.findMany({ where: { cohortId, user: { email: { in: emails, mode: 'insensitive' } } }, select: { user: { select: { email: true } } } });
    const already = new Set(inside.map((row) => row.user.email!.toLowerCase()));
    const fresh = emails.filter((email) => !already.has(email));
    if (!fresh.length) return refuse('invalid', emails.length === 1 ? 'They are in already.' : 'All of them are in already.');
    await tx.cohortInvitation.updateMany({ where: { cohortId, email: { in: fresh }, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    const rows = await tx.cohortInvitation.createManyAndReturn({ data: fresh.map((email) => ({ cohortId, inviterId: actor.userId, email, tokenHash: hash(tokens.get(email)!), expiresAt: until() })), select: { id: true, email: true } });
    return {
      entry: { area: 'people', what: `invited ${plural(fresh.length, 'person').replace('persons', 'people')} by email`, undo: { kind: 'invited', ids: rows.map((row) => row.id) } },
      result: { title: mine.cohort.title, rows: rows.map((row) => ({ id: row.id, email: row.email! })), already: emails.length - fresh.length },
    };
  }, { dryRun });
  if (!answer.changeId) return { changeId: null, already: answer.result.already, invites: answer.result.rows.map((row): SentInvite => ({ ...row, sent: false, link: null })) };
  return { changeId: answer.changeId, canUndo: answer.canUndo, already: answer.result.already, invites: await deliver(actor, answer.result.rows.map((row) => ({ ...row, token: tokens.get(row.email)! })), origin, answer.result.title) };
}
async function deliver(actor: Actor, rows: { id: string; email: string; token: string }[], origin: string, title: string): Promise<SentInvite[]> {
  const by = (await prisma.user.findUnique({ where: { id: actor.userId }, select: { name: true } }))?.name ?? 'Somebody';
  return Promise.all(rows.map(async ({ token, ...row }) => {
    const { sent, error } = await mail(row.email, token, origin, by, title);
    if (error) console.error('An invite could not be sent', error);
    return { ...row, sent, link: actor.via === 'web' ? `${origin}/invite/${token}` : null };
  }));
}

/** A new link for the same person, good for another month. The old one stops. */
export async function resendInvite(actor: Actor, cohortId: string, inviteId: unknown, origin: string): Promise<SentInvite> {
  const mine = await seat(actor, cohortId, 'run', 'people');
  if (typeof inviteId !== 'string' || !(await prisma.cohortInvitation.count({ where: { id: inviteId, cohortId, email: { not: null }, acceptedAt: null, revokedAt: null } }))) return refuse('not_found', 'That invite is gone.');
  if (!mine.cohort.isPublished) return refuse('invalid', 'This cohort is offline. Put it back online before inviting people.');
  if (!(await countTry('cohort_resend', inviteId, 3, 24 * 60)) || !(await countTry('cohort_email', actor.userId, 100, 24 * 60))) return refuse('too_many', 'You sent this one three times today. Try again tomorrow.');
  const token = makeToken();
  const row = await prisma.cohortInvitation.update({ where: { id: inviteId }, data: { tokenHash: hash(token), expiresAt: until() }, select: { id: true, email: true } });
  return (await deliver(actor, [{ id: row.id, email: row.email!, token }], origin, mine.cohort.title))[0];
}
export function revokeInvite(actor: Actor, cohortId: string, inviteId: unknown) {
  return change(actor, cohortId, { right: 'run', key: 'people' }, async (tx) => {
    const { count } = await tx.cohortInvitation.updateMany({ where: { id: String(inviteId), cohortId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!count) return refuse('not_found', 'That invite is gone.');
    return { entry: { area: 'people', what: 'took back an email invite' }, result: { ok: true } };
  });
}
export async function undoInvited(tx: Tx, mine: Seat, undo: Record<string, unknown>) {
  const { count } = await tx.cohortInvitation.updateMany({ where: { id: { in: undo.ids as string[] }, cohortId: mine.cohort.id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!count) return refuse('stale', 'They joined already, or the invites ended.');
  return { items: [{ label: `${plural(count, 'invite')} taken back`, before: null, after: null }] };
}

const openInvite = (token: string) => ({ tokenHash: hash(token), acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() }, cohort: { isPublished: true } });
/** The cohort an email invite still opens. */
export async function cohortOfInvite(token: string): Promise<string | null> {
  if (!token.startsWith(MARK) || token.length > 100) return null;
  return (await prisma.cohortInvitation.findFirst({ where: openInvite(token), select: { cohortId: true } }))?.cohortId ?? null;
}
/** Uses it up. Two people with the same link: one of them gets in. */
export async function useInvite(token: string, cohortId: string, userId: string): Promise<{ inviterId: string } | null> {
  if (!token.startsWith(MARK) || token.length > 100) return null;
  const [row] = await prisma.cohortInvitation.updateManyAndReturn({ where: { ...openInvite(token), cohortId }, data: { acceptedAt: new Date(), acceptedById: userId }, select: { inviterId: true } });
  return row ?? null;
}
/** Joining failed after all. */
export const giveBack = (token: string) => prisma.cohortInvitation.updateMany({ where: { tokenHash: hash(token) }, data: { acceptedAt: null, acceptedById: null } });
