import 'server-only';
import type { z } from 'zod';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { HERE_MS, fromParts, markOf, toParts, type LiveAnswer, type Parts, type Peer, type liveSchema } from '@/src/modules/notes/shared/live';
import { SHARE_LIMITS, picturesOf, sharedBodySchema, titleOf, type NoteKind, type SharedBody } from '@/src/modules/notes/shared/sharing';
import { contents, type StoredBody } from './contents';
import { marksAfter, readMarks } from './marks';
import { GONE, HELD, SharingError, hold, pictureType, readable, type Reader } from './sharing';

/** Asking again and again costs one look a few seconds at most: who may read is remembered that long. Changing something is always checked. */
const REMEMBER_MS = 10_000;
type Known = { until: number; canEdit: boolean; name: string; image: string | null };
const known = new Map<string, Known>();

async function lookUp(me: Reader, id: string, fresh: boolean): Promise<Known> {
  const key = `${id} ${me.id}`;
  const before = known.get(key);
  if (!fresh && before && before.until > Date.now()) return before;
  const [note, user] = await Promise.all([readable(me, id), prisma.user.findUnique({ where: { id: me.id }, select: { name: true, username: true, image: true } })]);
  known.delete(key);
  if (!note) throw new SharingError(GONE, 404);
  const now = { until: Date.now() + REMEMBER_MS, canEdit: note.canEdit, name: user?.name?.trim().split(/\s+/)[0] || user?.username || 'Somebody', image: user?.image ?? null };
  if (known.size > 2_000) known.clear();
  known.set(key, now);
  return now;
}

/** What is newer than `since`, except what this page just sent itself. */
function newsFor(stored: StoredBody, since: number, own: ReadonlySet<string>): Pick<LiveAnswer, 'version' | 'puts' | 'dels' | 'all'> {
  const parts = toParts(JSON.parse(stored.body) as SharedBody);
  const marks = readMarks(stored);
  if (since < marks.start) return { version: stored.version, all: true, puts: Object.fromEntries(parts), dels: [] };
  return {
    version: stored.version,
    puts: Object.fromEntries(Object.entries(marks.changed).filter(([key, version]) => version > since && !own.has(key) && parts.has(key)).map(([key]) => [key, parts.get(key)])),
    dels: Object.entries(marks.gone).filter(([key, version]) => version > since && !own.has(key)).map(([key]) => key),
  };
}

/** One question: here is what I changed, what did the others? */
export async function live(me: Reader, id: string, input: z.output<typeof liveSchema>): Promise<LiveAnswer> {
  const changes = Object.keys(input.puts).length + input.dels.length > 0 || input.title !== undefined || input.preview !== undefined;
  const person = await lookUp(me, id, changes);
  const [written, others] = await Promise.all([
    changes ? write(me, id, input, person.canEdit) : null,
    input.here === undefined || me.guest ? [] : contents.here(id, { userId: me.id, name: person.name, image: person.image }, input.here, new Date(Date.now() - HERE_MS)),
  ]);
  const people: Peer[] = others.map(({ userId, name, image, at, writing }) => ({ id: userId, name, image, at, writing }));
  const about = { people, canEdit: person.canEdit };
  if (written && 'missing' in written) return { version: input.version, puts: {}, dels: [], missing: written.missing, ...about };
  const stored = written?.stored ?? (await contents.newer(id, input.version));
  return stored ? { ...newsFor(stored, input.version, written?.own ?? new Set()), ...about } : { version: input.version, puts: {}, dels: [], ...about };
}

async function write(me: Reader, id: string, { version: since, puts, dels, title, preview }: z.output<typeof liveSchema>, canEdit: boolean): Promise<{ missing: string[] } | { stored: StoredBody; own: Set<string> }> {
  if (!canEdit) throw new SharingError('You can read this note, not change it.', 403);
  const result = await prisma.$transaction(async (tx) => {
    const note = await hold(tx, id);
    const before = note && (await contents.newer(id, 0));
    if (!note || !before) throw new SharingError(GONE, 404);
    const mine = note.ownerId === me.id;
    const marks = readMarks(before);
    const old = toParts(JSON.parse(before.body) as SharedBody);
    const parts: Parts = new Map(old);
    const own = new Set<string>();
    /** Somebody else was quicker: they get that first, put both together and send again. */
    const overtaken = (key: string) => since < marks.start ? old.has(key) : (marks.changed[key] ?? marks.gone[key] ?? 0) > since;
    for (const [key, value] of Object.entries(puts)) {
      if (key !== 'page' && !key.startsWith('f/') && (value as { id?: unknown } | null)?.id !== key.slice(2)) throw new SharingError('That didn’t work. Try again.');
      if (overtaken(key) && markOf(old.get(key)) !== markOf(value)) continue;
      parts.set(key, value);
      own.add(key);
    }
    for (const key of dels) if (key !== 'page' && !overtaken(key)) { parts.delete(key); own.add(key); }
    const checked = sharedBodySchema.safeParse(fromParts(note.kind as NoteKind, parts));
    if (!checked.success) throw new SharingError('That didn’t work. Try again.');
    const body = checked.data;
    const text = JSON.stringify(body);
    if (Buffer.byteLength(text) > SHARE_LIMITS.contentBytes) throw new SharingError('This note is too large to share.', 413);

    const needed = picturesOf(body);
    const had = new Set(picturesOf(JSON.parse(before.body) as SharedBody));
    if (needed.some((hash) => !had.has(hash))) {
      if (needed.length > SHARE_LIMITS.pictures) throw new SharingError(`A shared note can have up to ${SHARE_LIMITS.pictures} pictures.`, 413);
      const have = new Set((await contents.pictures(id)).map(({ hash }) => hash));
      const missing = needed.filter((hash) => !have.has(hash));
      if (missing.length) return { missing };
    }

    const picture = mine && preview ? Buffer.from(preview, 'base64') : null;
    const previewType = picture && pictureType(picture);
    const named = mine && title !== undefined ? titleOf(title, body) : undefined;
    const version = note.version + 1;
    const next = marksAfter(marks, old, toParts(body), version);
    await tx.sharedNote.update({ where: { id }, data: { version, ...(named !== undefined && { title: named }) } });
    const stored = { version, body: text, marks: JSON.stringify(next) };
    await contents.change(id, { ...stored, editedAt: new Date(), ...(previewType && { preview: picture, previewType }) });
    return { stored, own, unused: [...had].some((hash) => !needed.includes(hash)) ? needed : null };
  }, HELD);
  if ('unused' in result && result.unused) await contents.keepPictures(id, result.unused).catch((error) => console.error('[notes] old pictures stayed', error));
  return 'missing' in result ? { missing: result.missing! } : { stored: result.stored, own: result.own };
}
