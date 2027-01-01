import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import {
  SHARE_LIMITS, picturesOf, sharedApi, sharedPath, titleOf,
  type ArchivePage, type Audience, type MySharing, type NoteKind, type SentContent, type SharedBody, type SharedHead, type SharedNoteView, type SharedOwner, type SharedState, type contentSchema,
} from '@/src/modules/notes/shared/sharing';
import type { z } from 'zod';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { tell } from '@/src/modules/social/shared/tell';
import { contents } from './contents';
import { marksAfter, readMarks } from './marks';
import { toParts } from '@/src/modules/notes/shared/live';

type Tx = Prisma.TransactionClient;
export type Reader = { id: string; guest: boolean };

export class SharingError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'SharingError';
  }
}
export const GONE = 'This note isn’t shared any more.';
const DAY = 86_400_000;
/** MongoDB is written while the Postgres row is held, so it gets longer than Prisma's 5 seconds. */
export const HELD = { maxWait: 10_000, timeout: 30_000 };

const ownerSelect = { id: true, name: true, username: true, image: true } as const;
const toOwner = ({ id, name, username, image }: { id: string; name: string | null; username: string | null; image: string | null }): SharedOwner =>
  ({ id, name: name?.trim().split(/\s+/)[0] || username || 'Somebody', username, image });
/** Whoever is in a cohort: its creator too, even without a membership of their own. */
const isIn = (userId: string) => ({ OR: [{ creatorId: userId }, { members: { some: { userId } } }] });
/** For LIKE, where `_` and `%` mean "anything". */
const likeText = (value: string) => value.replace(/[\\%_]/g, '\\$&');

/** What the first bytes say a picture is. Everything else, SVG and pages above all, is refused. */
export function pictureType(bytes: Buffer): string | null {
  const at = (from: number, text: string) => bytes.subarray(from, from + text.length).toString('latin1') === text;
  if (bytes[0] === 0x89 && at(1, 'PNG\r\n\u001a\n')) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (at(0, 'GIF87a') || at(0, 'GIF89a')) return 'image/gif';
  return at(0, 'RIFF') && at(8, 'WEBP') ? 'image/webp' : null;
}

/** The note, if this person may read it right now, and whether they may change it. */
export async function readable(me: Reader | null, id: string) {
  const found = await prisma.sharedNote.findUnique({
    where: { id }, include: { owner: { select: ownerSelect }, cohorts: { where: { hiddenAt: null }, select: { cohortId: true } }, members: { where: { userId: me?.id ?? '' }, select: { canEdit: true } } },
  });
  if (!found) return null;
  const { members: [member], ...note } = found;
  if (note.ownerId === me?.id) return { ...note, canEdit: true };
  if (!me) return note.open ? { ...note, canEdit: false } : null;
  const blocked = (await prisma.userBlock.findFirst({ where: { OR: [{ blockerId: me.id, blockedId: note.ownerId }, { blockerId: note.ownerId, blockedId: me.id }] }, select: { blockerId: true } })) !== null;
  if (note.open) return { ...note, canEdit: !blocked && !me.guest && (note.linkEdit || Boolean(member?.canEdit)) };
  if (blocked) return null;
  if (member) return { ...note, canEdit: member.canEdit && !me.guest };
  const together = note.cohorts.length && (await prisma.cohort.findFirst({ where: { id: { in: note.cohorts.map(({ cohortId }) => cohortId) }, ...isIn(me.id) }, select: { id: true } }));
  return together ? { ...note, canEdit: false } : null;
}
const toHead = (me: Reader | null, note: NonNullable<Awaited<ReturnType<typeof readable>>>): SharedHead => {
  const mine = note.ownerId === me?.id;
  return { id: note.id, title: note.title, kind: note.kind as NoteKind, mine, owner: toOwner(note.owner), canEdit: note.canEdit, ...(mine && { noteId: note.noteId }) };
};

export async function sharedHead(me: Reader | null, id: string): Promise<(SharedHead & { open: boolean }) | null> {
  const note = await readable(me, id);
  return note && (await contents.about([id])).size ? { ...toHead(me, note), open: note.open } : null;
}

export async function readShared(me: Reader | null, id: string): Promise<SharedNoteView | null> {
  const note = await readable(me, id);
  if (!note) return null;
  const [content, pictures] = await Promise.all([contents.get(id), contents.pictures(id)]);
  return content && { ...toHead(me, note), version: content.version, body: JSON.parse(content.body) as SharedBody, pictures: Object.fromEntries(pictures.map(({ hash, type }) => [hash, type])) };
}
export const readPicture = async (me: Reader | null, id: string, hash: string) => ((await readable(me, id)) ? contents.picture(id, hash) : null);
export const readPreview = async (me: Reader | null, id: string) => ((await readable(me, id)) ? contents.preview(id) : null);

/* ── Its owner ── */

const stateInclude = { cohorts: { select: { cohortId: true, hiddenAt: true } }, members: { select: { canEdit: true, user: { select: ownerSelect } }, orderBy: { createdAt: 'asc' } } } as const;
const toState = (note: Prisma.SharedNoteGetPayload<{ include: typeof stateInclude }>, editedAt?: Date): SharedState => ({
  id: note.id, noteId: note.noteId, open: note.open, linkEdit: note.linkEdit, version: note.version,
  people: note.members.map(({ canEdit, user }) => ({ ...toOwner(user), canEdit })), editedAt: editedAt?.toISOString() ?? null,
  cohorts: note.cohorts.filter(({ hiddenAt }) => !hiddenAt).map(({ cohortId }) => cohortId),
  hidden: note.cohorts.filter(({ hiddenAt }) => hiddenAt).map(({ cohortId }) => cohortId),
});

/** Everything I share, and the cohorts I can share with. */
export async function mySharing(me: Reader): Promise<MySharing> {
  const notes = await prisma.sharedNote.findMany({ where: { ownerId: me.id }, include: stateInclude });
  // One I left still has my notes: it stays on the list so I can take them back.
  const still = notes.flatMap((note) => toState(note).cohorts);
  const cohorts = await prisma.cohort.findMany({ where: { OR: [{ creatorId: me.id, isPublished: true }, { members: { some: { userId: me.id } } }, { id: { in: still } }] }, select: { id: true, title: true, visibility: true }, orderBy: { title: 'asc' } });
  const [about, ent, withMe, friendships, blocks] = await Promise.all([
    contents.about(notes.map(({ id }) => id)),
    resolveEntitlementsForUserId(me.id),
    prisma.sharedNoteMember.findMany({ where: { userId: me.id }, include: { note: { include: { owner: { select: ownerSelect } } } }, orderBy: { note: { updatedAt: 'desc' } }, take: 200 }),
    prisma.friendship.findMany({ where: { acceptedAt: { not: null }, OR: [{ lowId: me.id }, { highId: me.id }] }, select: { low: { select: ownerSelect }, high: { select: ownerSelect } }, take: 200 }),
    blockedWith(me.id),
  ]);
  return {
    withMe: withMe.filter(({ note }) => !blocks.has(note.ownerId)).map(({ canEdit, note }) => ({ id: note.id, title: note.title, kind: note.kind as NoteKind, owner: toOwner(note.owner), canEdit, updatedAt: note.updatedAt.toISOString() })),
    friends: friendships.map(({ low, high }) => toOwner(low.id === me.id ? high : low)).filter(({ id }) => !blocks.has(id)),
    plan: { editors: ent.limits.maxNoteEditors, linkEdit: ent.limits.noteLinkEditing },
    notes: notes.map((note) => toState(note, about.get(note.id)?.editedAt)), cohorts: cohorts.map(({ id, title, visibility }) => ({ id, title, public: visibility === 'PUBLIC' })),
  };
}

/** Everybody either of us blocked. */
async function blockedWith(userId: string): Promise<Set<string>> {
  const blocks = await prisma.userBlock.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true } });
  return new Set(blocks.map(({ blockerId, blockedId }) => (blockerId === userId ? blockedId : blockerId)));
}

/** Gives a note its address. Nobody else can read it before `setAudience`. */
export async function startSharing(me: Reader, { noteId, kind }: { noteId: string; kind: NoteKind }): Promise<SharedState> {
  await sweep(me);
  const ent = await resolveEntitlementsForUserId(me.id);
  const maxShared = Math.min(SHARE_LIMITS.notes, ent.limits.maxSharedNotes);
  const mine = { ownerId_noteId: { ownerId: me.id, noteId } };
  if (!(await prisma.sharedNote.findUnique({ where: mine, select: { id: true } })) && (await prisma.sharedNote.count({ where: { ownerId: me.id } })) >= maxShared) {
    throw new SharingError(`Your ${ent.limits.label} plan lets you share up to ${maxShared} notes. Upgrade for more.`, 409);
  }
  return toState(await prisma.sharedNote.upsert({ where: mine, create: { ownerId: me.id, noteId, kind, title: '' }, update: {}, include: stateInclude }));
}

/** Notes nobody can read any more: a start that was never finished, or a cohort that was deleted. */
async function sweep(me: Reader) {
  const old = await prisma.sharedNote.findMany({ where: { ownerId: me.id, open: false, cohorts: { none: { hiddenAt: null } }, members: { none: {} }, updatedAt: { lt: new Date(Date.now() - DAY) } }, select: { id: true }, take: 20 });
  for (const { id } of old) await prisma.$transaction(async (tx) => { await hold(tx, id); await settle(tx, id); }, HELD);
}

/** Holds the note until the transaction ends, so saving, sharing and stopping take turns. */
export async function hold(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM shared_notes WHERE id = ${id} FOR UPDATE`;
  return tx.sharedNote.findUnique({ where: { id }, include: stateInclude });
}

const isRead = (state: SharedState) => state.open || state.cohorts.length > 0 || state.people.length > 0;

/** Whoever can still read it. With nobody left, the note and its pictures leave the server before the change counts. */
async function settle(tx: Tx, id: string): Promise<SharedState | null> {
  const note = await tx.sharedNote.findUnique({ where: { id }, include: stateInclude });
  if (!note) return null;
  const state = toState(note);
  if (isRead(state)) return state;
  await contents.drop(id);
  // A note that was taken down somewhere keeps its row: its owner cannot put it back there.
  if (!state.hidden.length) await tx.sharedNote.delete({ where: { id } });
  return state.hidden.length ? state : null;
}

/** Gives the note another address. Its cohorts and saves follow it in the database. */
async function readdress(tx: Tx, id: string): Promise<string> {
  const next = randomUUID().replaceAll('-', '');
  await tx.sharedNote.update({ where: { id }, data: { id: next } });
  await contents.move(id, next);
  return next;
}

/** The note as it is now. Only a copy made from the newest version is taken. */
export async function saveContent(me: Reader, id: string, { version, editedAt, title, preview, body }: z.output<typeof contentSchema>): Promise<SentContent> {
  const mine = { id, ownerId: me.id };
  if (!(await prisma.sharedNote.findFirst({ where: mine, select: { id: true } }))) throw new SharingError(GONE, 404);
  const needed = picturesOf(body);
  if (needed.length > SHARE_LIMITS.pictures) throw new SharingError(`A shared note can have up to ${SHARE_LIMITS.pictures} pictures.`, 413);
  const have = new Set(needed.length ? (await contents.pictures(id)).map(({ hash }) => hash) : []);
  const missing = needed.filter((hash) => !have.has(hash));
  if (missing.length) return { missing };

  const picture = preview ? Buffer.from(preview, 'base64') : null;
  const previewType = picture && pictureType(picture);
  const sent = await prisma.$transaction(async (tx): Promise<SentContent> => {
    const { count } = await tx.sharedNote.updateMany({ where: { ...mine, version }, data: { title: titleOf(title, body), kind: body.kind, version: { increment: 1 } } });
    if (count) {
      const before = await contents.newer(id, 0);
      const marks = before ? marksAfter(readMarks(before), toParts(JSON.parse(before.body) as SharedBody), toParts(body), version + 1) : undefined;
      await contents.put(id, { version: version + 1, editedAt: new Date(editedAt), body: JSON.stringify(body), ...(marks && { marks: JSON.stringify(marks) }), preview: previewType ? picture : null, previewType });
      return { version: version + 1 };
    }
    const now = await tx.sharedNote.findFirst({ where: mine, select: { version: true } });
    if (!now) throw new SharingError(GONE, 404);
    return { stale: { version: now.version, editedAt: (await contents.about([id])).get(id)?.editedAt.toISOString() ?? null } };
  }, HELD);
  if ('version' in sent) await contents.keepPictures(id, needed).catch((error) => console.error('[notes] old pictures stayed', error));
  return sent;
}

export async function addPicture(me: Reader, id: string, hash: string, bytes: Buffer): Promise<{ ok: true }> {
  if (!(await readable(me, id))?.canEdit) throw new SharingError(GONE, 404);
  if (bytes.length > SHARE_LIMITS.pictureBytes) throw new SharingError('A picture in this note is too large to share.', 413);
  const type = pictureType(bytes);
  if (!type) throw new SharingError('A picture in this note can’t be shared.', 415);
  const have = await contents.pictures(id);
  if (have.some((picture) => picture.hash === hash)) return { ok: true };
  if (have.length >= SHARE_LIMITS.pictures * 2 || have.reduce((sum, picture) => sum + picture.bytes, bytes.length) > SHARE_LIMITS.noteBytes) throw new SharingError('The pictures in this note are too large to share.', 413);
  await contents.putPicture(id, hash, type, bytes);
  return { ok: true };
}

/** Who may read and change it. Each is left alone when it is not named. */
export async function setAudience(me: Reader, id: string, { open, linkEdit, cohorts, person }: Audience): Promise<{ note: SharedState | null }> {
  const { limits } = linkEdit || person?.canEdit ? await resolveEntitlementsForUserId(me.id) : { limits: null };
  if (linkEdit && !limits!.noteLinkEditing) throw new SharingError('Letting everybody with the link edit is part of Pro. You can still add friends by name.', 409);
  let invited = false;
  const note = await prisma.$transaction(async (tx) => {
    const note = await hold(tx, id);
    if (note?.ownerId !== me.id) throw new SharingError(GONE, 404);
    // A link that is turned off and on again begins by only being read.
    if (open !== undefined || linkEdit !== undefined) await tx.sharedNote.update({ where: { id }, data: { open, linkEdit: open === false ? false : linkEdit } });
    if (person) {
      const there = note.members.find(({ user }) => user.id === person.id);
      const key = { sharedNoteId_userId: { sharedNoteId: id, userId: person.id } };
      if (person.canEdit === null) await tx.sharedNoteMember.deleteMany({ where: { sharedNoteId: id, userId: person.id } });
      else {
        if (!there && !(await mayInvite(tx, me.id, person.id))) throw new SharingError('You can add friends. Send others the link.', 400);
        if (!there && note.members.length >= 50) throw new SharingError('A note can have up to 50 people.', 400);
        if (person.canEdit && note.members.filter(({ canEdit, user }) => canEdit && user.id !== person.id).length >= limits!.maxNoteEditors) {
          throw new SharingError(`On ${limits!.label} up to ${limits!.maxNoteEditors} people can edit a note with you. Others can still read it.`, 409);
        }
        await tx.sharedNoteMember.upsert({ where: key, create: { sharedNoteId: id, userId: person.id, canEdit: person.canEdit }, update: { canEdit: person.canEdit } });
        invited = !there;
      }
    }
    if (cohorts) {
      const known = new Set(note.cohorts.map(({ cohortId }) => cohortId));
      const added = [...new Set(cohorts)].filter((cohortId) => !known.has(cohortId));
      if (added.length && (await tx.cohort.count({ where: { id: { in: added }, ...isIn(me.id) } })) !== added.length) throw new SharingError('You’re not in that cohort.', 403);
      await tx.sharedNoteCohort.deleteMany({ where: { sharedNoteId: id, hiddenAt: null, cohortId: { notIn: cohorts } } });
      await tx.sharedNoteCohort.createMany({ data: added.map((cohortId) => ({ sharedNoteId: id, cohortId })) });
    }
    let state = await settle(tx, id);
    // The old link stops for good: turned on again, the note gets a new one.
    if (state && note.open && open === false) state = { ...state, id: await readdress(tx, id) };
    if (state && isRead(state)) {
      const about = (await contents.about([state.id])).get(state.id);
      if (!about) throw new SharingError('That didn’t work. Try again.', 409);
      return { ...state, editedAt: about.editedAt.toISOString() };
    }
    return state;
  }, HELD);
  if (invited && note) {
    const [from, about] = await Promise.all([prisma.user.findUnique({ where: { id: me.id }, select: ownerSelect }), prisma.sharedNote.findUnique({ where: { id: note.id }, select: { title: true } })]);
    await tell(person!.id, { type: 'note_shared', actorId: me.id, title: `${from ? toOwner(from).name : 'A friend'} shared a note with you`, body: `${about?.title ? `“${about.title}”` : 'Open it'}${person!.canEdit ? '. You can edit it together.' : ''}`, ref: sharedPath(note.id) });
  }
  return { note };
}

async function mayInvite(tx: Tx, me: string, other: string): Promise<boolean> {
  const [lowId, highId] = me < other ? [me, other] : [other, me];
  const [friends, block] = await Promise.all([
    tx.friendship.findUnique({ where: { lowId_highId: { lowId, highId } }, select: { acceptedAt: true } }),
    tx.userBlock.findFirst({ where: { OR: [{ blockerId: me, blockedId: other }, { blockerId: other, blockedId: me }] }, select: { blockerId: true } }),
  ]);
  return Boolean(friends?.acceptedAt) && !block;
}

/** Somebody who was let in does not want it on their list any more. */
export async function leave(me: Reader, id: string): Promise<{ ok: true }> {
  await prisma.$transaction(async (tx) => {
    await hold(tx, id);
    await tx.sharedNoteMember.deleteMany({ where: { sharedNoteId: id, userId: me.id } });
    await settle(tx, id);
  }, HELD);
  return { ok: true };
}

/* ── A cohort's Archives ── */

export async function listArchives(me: Reader, cohortId: string, { sort, q, mine, page }: { sort: 'newest' | 'saved'; q: string; mine: boolean; page: number }): Promise<ArchivePage | null> {
  if (!(await prisma.cohort.findFirst({ where: { id: cohortId, ...isIn(me.id) }, select: { id: true } }))) return null;
  const blocks = await prisma.userBlock.findMany({ where: { OR: [{ blockerId: me.id }, { blockedId: me.id }] }, select: { blockerId: true, blockedId: true } });
  const has = { contains: likeText(q), mode: 'insensitive' as const };
  const where: Prisma.SharedNoteCohortWhereInput = {
    cohortId, hiddenAt: null,
    note: {
      ownerId: mine ? me.id : { notIn: blocks.map(({ blockerId, blockedId }) => (blockerId === me.id ? blockedId : blockerId)) },
      ...(q && { OR: [{ title: has }, { owner: { name: has } }, { owner: { username: has } }] }),
    },
  };
  const newest: Prisma.SharedNoteCohortOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { sharedNoteId: 'desc' }];
  const [rows, total] = await Promise.all([
    prisma.sharedNoteCohort.findMany({
      where, orderBy: sort === 'saved' ? [{ note: { saves: { _count: 'desc' } } }, ...newest] : newest, skip: page * SHARE_LIMITS.page, take: SHARE_LIMITS.page,
      include: { note: { include: { owner: { select: ownerSelect }, _count: { select: { saves: true } } } } },
    }),
    prisma.sharedNoteCohort.count({ where }),
  ]);
  const about = await contents.about(rows.map(({ sharedNoteId }) => sharedNoteId));
  return {
    total,
    notes: rows.map(({ note, createdAt }) => ({
      id: note.id, title: note.title, kind: note.kind as NoteKind, owner: toOwner(note.owner), sharedAt: createdAt.toISOString(), saves: note._count.saves, mine: note.ownerId === me.id,
      preview: about.get(note.id)?.previewType ? `${sharedApi(note.id)}/preview?v=${note.version}` : null,
    })),
  };
}

/** Its owner takes it back; whoever runs the cohort takes it down for good. */
export async function takeOut(me: Reader, id: string, cohortId: string): Promise<{ ok: true }> {
  const down = await prisma.$transaction(async (tx) => {
    const note = await hold(tx, id);
    const mine = note?.ownerId === me.id;
    const runs = mine || (await tx.cohort.findFirst({ where: { id: cohortId, OR: [{ creatorId: me.id }, { members: { some: { userId: me.id, role: { in: ['CREATOR', 'MODERATOR'] } } } }] }, select: { id: true } }));
    if (!note || !runs) throw new SharingError(GONE, 404);
    const row = { sharedNoteId: id, cohortId, hiddenAt: null };
    if (mine) await tx.sharedNoteCohort.deleteMany({ where: row });
    const { count } = mine ? { count: 0 } : await tx.sharedNoteCohort.updateMany({ where: row, data: { hiddenAt: new Date() } });
    await settle(tx, id);
    return count ? { ownerId: note.ownerId, title: note.title } : null;
  }, HELD);
  if (down) {
    const cohort = await prisma.cohort.findUnique({ where: { id: cohortId }, select: { title: true } });
    await tell(down.ownerId, { type: 'note_taken_down', title: `Your note was taken down${cohort ? ` from ${cohort.title}` : ''}`, body: `${down.title ? `“${down.title}”` : 'It'} is still in your Notes.`, ref: '/notes' });
  }
  return { ok: true };
}

/** Somebody took a copy. A person counts once, its owner never. */
export async function countSave(me: Reader, id: string): Promise<{ saves: number }> {
  const note = await readable(me, id);
  if (!note) throw new SharingError(GONE, 404);
  if (note.ownerId !== me.id) await prisma.sharedNoteSave.createMany({ data: [{ sharedNoteId: id, userId: me.id }], skipDuplicates: true });
  return { saves: await prisma.sharedNoteSave.count({ where: { sharedNoteId: id } }) };
}
