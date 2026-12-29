import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { UserChunkProgress } from '@/src/server/database/mongo/models/UserChunkProgress';
import { CohortDraft, type CohortDraftRow } from '@/src/server/database/mongo/models/CohortManage';
import { appendMessage } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import { computeDeterministicChunkVector } from '@/src/modules/cohort-builder/shared/curriculum/pedagogicalVector.engine';
import { readingMinutes } from '@/src/modules/cohort-builder/shared/cohort-builder/reading-format';
import { studioDrafts, studioLessons, type StudioDraft } from '@/src/modules/cohort-builder/shared/studio';
import { LIMITS, may, type DraftLesson, type DraftPiece, type LessonChange, type LessonKind, type LessonsPage, type Outline } from '@/src/modules/cohort/shared/manage';
import { applyLessonOp, describeLessons, insertLessons, isAdd, LessonProblem, lessonOps, lessonsOf, type AddOp, type LessonOp, VIDEO_ADDRESS } from '@/src/modules/cohort/shared/lessons';
import { listOf, plural } from '@/src/modules/cohort/shared/page';
import { refuse, seat, type Actor } from './access';
import { change, markOf, settle, type Tx } from './history';

type Piece = Record<string, unknown>;
const pieceId = (piece: Piece) => String(piece.id ?? piece.chunkId ?? '').trim();
const newId = (kind: 's' | 'l') => `${kind}_${randomUUID()}`;

// ---- The live lessons -----------------------------------------------------------------------------------------------

type Row = { seasonId: string; seasonTitle: string; id: string | null; title: string; description: string | null; isPublished: boolean; kind: LessonKind; duration: number | null; videoId: string | null; pieces: number; words: string | null };
/** Every season and lesson, without the pieces: their texts stay in Postgres, `words` only says whether one changed. */
async function readLive(db: Pick<Tx, '$queryRaw'>, cohortId: string): Promise<{ outline: Outline; base: string }> {
  const rows = await db.$queryRaw<Row[]>`
    SELECT s.id AS "seasonId", s.title AS "seasonTitle", l.id, l.title, l.description, l."isPublished", l."lessonType"::text AS kind, l.duration, l."videoId",
      COALESCE(p.count, 0)::int AS pieces, p.words
    FROM seasons s LEFT JOIN lessons l ON l."seasonId" = s.id
    LEFT JOIN LATERAL (
      SELECT count(*) AS count, md5(string_agg(COALESCE(piece->>'text', ''), '|' ORDER BY place)) AS words
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(l.chunks) = 'array' THEN l.chunks ELSE '[]'::jsonb END) WITH ORDINALITY AS e(piece, place)
    ) p ON true
    WHERE s."cohortId" = ${cohortId} ORDER BY s."order", s.id, l."order", l.id`;
  const outline: Outline = [];
  for (const row of rows) {
    let season = outline[outline.length - 1];
    if (season?.id !== row.seasonId) outline.push(season = { id: row.seasonId, title: row.seasonTitle, lessons: [] });
    if (row.id) season.lessons.push({ id: row.id, title: row.title, description: row.description ?? '', hidden: !row.isPublished, kind: row.kind, minutes: Math.max(1, Math.round((row.duration ?? 0) / 60)), pieces: row.pieces, videoId: row.videoId });
  }
  return { outline, base: markOf(rows.map(({ duration: _length, pieces: _count, videoId: _video, ...row }) => row)) };
}

/** Lessons somebody opened or finished. Deleting one would throw that away. */
async function usedLessons(cohortId: string, db: Pick<Tx, 'lessonProgress'> = prisma): Promise<string[]> {
  await connectToMongoDB();
  const [inMongo, inSql] = await Promise.all([
    UserChunkProgress.distinct('lessonId', { cohortId }).exec(),
    db.lessonProgress.findMany({ where: { lesson: { season: { cohortId } } }, distinct: ['lessonId'], select: { lessonId: true } }),
  ]);
  return [...new Set([...(inMongo as string[]), ...inSql.map((row) => row.lessonId)])];
}

const loadDraft = async (cohortId: string) => {
  await connectToMongoDB();
  return CohortDraft.findById(cohortId).lean<CohortDraftRow>().exec();
};
const visible = (outline: Outline) => lessonsOf(outline).filter((lesson) => !lesson.hidden && lesson.pieces > 0);

/** What learners will notice, besides the list itself. */
async function effectsOf(cohortId: string, live: Outline, draft: Outline): Promise<string[]> {
  const before = new Set(visible(live).map((lesson) => lesson.id));
  const fresh = visible(draft).filter((lesson) => !before.has(lesson.id));
  const gone = visible(live).filter((lesson) => !visible(draft).some((other) => other.id === lesson.id));
  const effects: string[] = [];
  if (fresh.length) {
    const { numbersOf } = await import('./overview');
    const { finished } = await numbersOf(cohortId);
    effects.push(finished ? `${finished === 1 ? '1 person who finished gets' : `${finished.toLocaleString('en')} people who finished get`} something new to do, and count${finished === 1 ? 's' : ''} as finished again after that.` : 'Everybody finds the new lessons in their feed.');
  }
  if (gone.length) effects.push('Nobody loses what they did in a hidden lesson. It counts again when you show it.');
  return effects;
}

export async function readLessons(actor: Actor, cohortId: string): Promise<LessonsPage> {
  const mine = await seat(actor, cohortId, 'look');
  const [live, draft, used, community] = await Promise.all([
    readLive(prisma, cohortId), loadDraft(cohortId), usedLessons(cohortId), prisma.community.findUnique({ where: { cohortId }, select: { chatEnabled: true } }),
  ]);
  const canEdit = may(mine.role, 'edit');
  const waits = canEdit ? draft : null;
  const by = waits && await prisma.user.findUnique({ where: { id: waits.by }, select: { name: true } });
  const outline = waits ? waits.outline as Outline : live.outline;
  return {
    outline: outline.map((season) => ({ ...season, lessons: season.lessons.map(({ fresh, ...lesson }) => (fresh ? { ...lesson, videoId: fresh.videoId, isNew: true as const } : lesson)) })), used, canEdit, chat: community?.chatEnabled ?? false,
    draft: waits && {
      revision: waits.revision, by: by?.name ?? 'Somebody', at: waits.at.toISOString(), changes: describeLessons(live.outline, outline),
      effects: await effectsOf(cohortId, live.outline, outline), stale: waits.base !== live.base,
    },
  };
}

/** One lesson's pieces with their words, as the draft has them. */
export async function readLesson(actor: Actor, cohortId: string, lessonId: string): Promise<{ id: string; title: string; description: string; kind: LessonKind; videoId: string | null; pieces: DraftPiece[] }> {
  const mine = await seat(actor, cohortId, 'look');
  const [row, draft] = await Promise.all([
    prisma.lesson.findFirst({ where: { id: lessonId, season: { cohortId } }, select: { title: true, description: true, lessonType: true, videoId: true, duration: true, chunks: true } }),
    may(mine.role, 'edit') ? loadDraft(cohortId) : null,
  ]);
  const waiting = draft && lessonsOf(draft.outline as Outline).find((lesson) => lesson.id === lessonId);
  const chunks = waiting?.fresh?.chunks ?? (Array.isArray(row?.chunks) ? (row.chunks as Piece[]) : null);
  if (!chunks) return refuse('not_found', 'That lesson is not in this cohort.');
  return {
    id: lessonId, title: waiting?.title ?? row!.title, description: waiting?.description ?? row?.description ?? '', kind: waiting?.kind ?? (row!.lessonType as LessonKind), videoId: waiting?.fresh?.videoId ?? row?.videoId ?? null,
    pieces: chunks.map((chunk, index) => {
      const edit = waiting?.edits?.[pieceId(chunk)];
      const seconds = Number(chunk.endSeconds ?? 0) - Number(chunk.startSeconds ?? 0);
      const text = edit?.text ?? (typeof chunk.text === 'string' ? chunk.text : undefined);
      return { id: pieceId(chunk), title: edit?.title ?? (typeof chunk.title === 'string' ? chunk.title : `Part ${index + 1}`), text, minutes: seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : readingMinutes(text ?? '') };
    }),
  };
}

export async function readStudio(actor: Actor, cohortId: string): Promise<StudioDraft[]> {
  await seat(actor, cohortId, 'edit');
  return studioDrafts(actor.userId);
}

// ---- New lessons ----------------------------------------------------------------------------------------------------

const PIECE_WORDS = 350;
/** A long reading in pieces of a few minutes, cut only between paragraphs, and best before a heading. */
export function splitReading(text: string): string[] {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  const pieces: string[][] = [];
  let count = 0;
  for (const block of blocks) {
    const words = block.split(/\s+/).length;
    const last = pieces[pieces.length - 1];
    if (!last || count + words > PIECE_WORDS || (/^#{1,3}\s/.test(block) && count > PIECE_WORDS / 3)) { pieces.push([block]); count = words; } else { last.push(block); count += words; }
  }
  const tail = pieces[pieces.length - 1];
  if (pieces.length > 1 && tail.join(' ').split(/\s+/).length < 40) { pieces.pop(); pieces[pieces.length - 1].push(...tail); }
  return pieces.map((piece) => piece.join('\n\n'));
}
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const headingOf = (text: string) => /^#{1,6}\s+(.+?)\s*#*$/m.exec(text)?.[1].slice(0, LIMITS.pieceTitle);
const scored = (text: string, title: string, durationSeconds: number, chunkIndex: number, totalChunks: number) => {
  const { vector, isStrictlyLinear, isKeyConcept } = computeDeterministicChunkVector(text, { title, durationSeconds, chunkIndex, totalChunks });
  return { vector, isStrictlyLinear, isKeyConcept };
};

async function makeLessons(actor: Actor, op: AddOp): Promise<DraftLesson[]> {
  if (op.do === 'add-from-studio') {
    if (actor.via === 'claude' && actor.cohorts) return refuse('not_allowed', 'This key opens one cohort only, not the studio drafts. A person can add them under Lessons.');
    const found = await studioLessons(actor.userId, op.workspaceId, op.lessonIds);
    if (!found?.length) return refuse('not_found', 'Those lessons are not in one of your studio drafts.');
    return found.map(({ lesson, restricted }) => {
      const id = newId('l');
      return {
        id, title: lesson.title.slice(0, LIMITS.lessonTitle), description: lesson.objective.slice(0, LIMITS.lessonDescription), hidden: false, kind: lesson.lessonType, minutes: Math.max(1, Math.round(lesson.durationSeconds / 60)), pieces: lesson.chunks.length,
        ...(restricted ? { restricted: true as const } : {}),
        fresh: {
          videoId: lesson.videoId ?? null, videoUrl: lesson.videoUrl ?? null, sourceUrl: lesson.sourceUrl ?? null, thumbnailUrl: lesson.thumbnailUrl ?? null, duration: lesson.durationSeconds,
          // New ids: the same draft may already be a cohort of its own, and progress is kept by piece.
          chunks: lesson.chunks.map(({ chunkId: _studio, ...chunk }, index) => ({ ...chunk, ...(restricted ? { restricted: true } : {}), id: `${id}_p${index + 1}`, order: index, contentOrigin: 'user', durationMethod: lesson.lessonType === 'VIDEO' ? 'source' : 'reading_estimate' })),
        },
      };
    });
  }
  const id = newId('l');
  if (op.do === 'add-video') {
    const videoId = VIDEO_ADDRESS.exec(op.url)?.[1];
    if (!videoId) return refuse('invalid', 'That is not a YouTube address. Copy it from the video’s Share button.');
    const start = op.start ?? 0;
    if (op.end <= start) return refuse('invalid', 'The end has to come after the start.');
    const watch = `https://www.youtube.com/watch?v=${videoId}`;
    return [{
      id, title: op.title, description: '', hidden: false, kind: 'VIDEO', minutes: Math.max(1, Math.round((op.end - start) / 60)), pieces: 1,
      fresh: {
        videoId, videoUrl: watch, sourceUrl: watch, thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, duration: op.end - start,
        chunks: [{
          id: `${id}_p1`, order: 0, title: op.title, startSeconds: start, endSeconds: op.end, duration: clock(op.end - start), timeRangeLabel: `${clock(start)} – ${clock(op.end)}`, timestampUrl: `${watch}&t=${start}s`,
          ...(op.about ? { text: op.about } : {}), contentOrigin: 'user', durationMethod: 'source', ...scored(op.about ?? op.title, op.title, op.end - start, 0, 1),
        }],
      },
    }];
  }
  const parts = splitReading(op.text);
  const lengths = parts.map((part) => readingMinutes(part) * 60);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  return [{
    id, title: op.title, description: '', hidden: false, kind: 'ARTICLE', minutes: Math.max(1, Math.round(total / 60)), pieces: parts.length,
    fresh: {
      videoId: null, videoUrl: null, sourceUrl: null, thumbnailUrl: null, duration: total,
      chunks: parts.map((text, index) => {
        const name = headingOf(text) ?? (parts.length === 1 ? op.title : `Part ${index + 1}`);
        return { id: `${id}_p${index + 1}`, order: index, title: name, text, startSeconds: 0, endSeconds: lengths[index], duration: clock(lengths[index]), contentOrigin: 'user', durationMethod: 'reading_estimate', ...scored(text, `${op.title} ${name}`, lengths[index], index, parts.length) };
      }),
    },
  }];
}

// ---- The draft ------------------------------------------------------------------------------------------------------

const MAX_DRAFT_BYTES = 6_000_000;
/** Puts steps into the draft. Nothing a learner sees changes. */
export async function stepLessons(actor: Actor, cohortId: string, input: unknown, { revision, dryRun = false }: { revision?: number; dryRun?: boolean } = {}): Promise<{ revision: number; changes: LessonChange[]; ids: string[] }> {
  await seat(actor, cohortId, 'edit');
  const parsed = lessonOps.safeParse(input);
  if (!parsed.success) return refuse('invalid', parsed.error.issues[0]?.message ?? 'That step doesn’t fit.');
  const [live, draft, used] = await Promise.all([readLive(prisma, cohortId), loadDraft(cohortId), usedLessons(cohortId)]);
  if (revision !== undefined && revision !== (draft?.revision ?? 0)) return refuse('stale', 'Somebody else changed the draft meanwhile. Load it again to see the latest.');
  if (draft && draft.base !== live.base) return refuse('stale', 'The live lessons changed since this draft was started. Throw the draft away and start from what is live now.');
  const taken = new Set(used);
  let outline = draft ? draft.outline as Outline : live.outline;
  const ids: string[] = [];
  // A season's own id only names it for the later steps of this call: ids are unique across all cohorts, so the server makes them.
  const named = new Map<string, string>();
  try {
    for (const step of parsed.data as LessonOp[]) {
      const op = 'seasonId' in step && step.seasonId && named.has(step.seasonId) ? { ...step, seasonId: named.get(step.seasonId)! } : step;
      if (isAdd(op)) {
        const lessons = await makeLessons(actor, op);
        ids.push(...lessons.map((lesson) => lesson.id));
        outline = insertLessons(outline, op.seasonId, lessons, op.at);
      } else {
        outline = applyLessonOp(outline, op, taken, () => { const id = newId('s'); ids.push(id); if (op.do === 'add-season' && op.id) named.set(op.id, id); return id; });
        if (op.do === 'edit-piece') await checkPiece(cohortId, op.lessonId, op.pieceId, outline);
      }
    }
  } catch (error) {
    if (error instanceof LessonProblem) return refuse('invalid', error.message);
    throw error;
  }
  if (outline.length > LIMITS.seasons || lessonsOf(outline).length > LIMITS.lessons) return refuse('invalid', `A cohort holds up to ${LIMITS.seasons} seasons and ${LIMITS.lessons} lessons.`);
  if (JSON.stringify(outline).length > MAX_DRAFT_BYTES) return refuse('invalid', 'That is too much new text at once. Publish what you have first.');
  const changes = describeLessons(live.outline, outline);
  if (dryRun) return { revision: draft?.revision ?? 0, changes, ids };
  // Starts at the time, so a new draft is never taken for one that was thrown away.
  const next = draft ? draft.revision + 1 : Date.now();
  const row = { revision: next, base: live.base, outline, by: actor.userId, at: new Date() };
  if (!draft) {
    try { await CohortDraft.create({ _id: cohortId, ...row }); } catch (error) {
      if ((error as { code?: number }).code === 11000) return refuse('stale', 'Somebody else changed the draft meanwhile. Load it again to see the latest.');
      throw error;
    }
  } else if (!(await CohortDraft.updateOne({ _id: cohortId, revision: draft.revision }, { $set: row }).exec()).matchedCount) {
    return refuse('stale', 'Somebody else changed the draft meanwhile. Load it again to see the latest.');
  }
  return { revision: next, changes, ids };
}

async function checkPiece(cohortId: string, lessonId: string, id: string, outline: Outline) {
  if (lessonsOf(outline).find((lesson) => lesson.id === lessonId)?.fresh) return;
  const row = await prisma.lesson.findFirst({ where: { id: lessonId, season: { cohortId } }, select: { chunks: true } });
  if (!Array.isArray(row?.chunks) || !(row.chunks as Piece[]).some((piece) => pieceId(piece) === id)) refuse('invalid', 'That piece is not in this lesson.');
}

/** With `revision`: only the draft its caller has seen. */
export async function dropDraft(actor: Actor, cohortId: string, revision?: number) {
  await seat(actor, cohortId, 'edit');
  await connectToMongoDB();
  const { deletedCount } = await CohortDraft.deleteOne({ _id: cohortId, ...(revision !== undefined && { revision }) }).exec();
  if (revision !== undefined && !deletedCount) return refuse('stale', 'The draft changed since you read it, or there is none. Read it again first.');
  await settle(cohortId, 'publish-lessons');
}

// ---- Going live -----------------------------------------------------------------------------------------------------

/** Makes the live lessons what `target` says, and gives back what is needed to return. Ids of lessons and pieces stay, so everybody keeps their progress. */
async function applyOutline(tx: Tx, cohortId: string, live: Outline, target: Outline): Promise<Outline> {
  const now = new Date();
  const [oldSeasons, oldLessons] = [new Map(live.map((season, order) => [season.id, { ...season, order }])), new Map(live.flatMap((season) => season.lessons.map((lesson, order) => [lesson.id, { ...lesson, seasonId: season.id, order }] as const)))];
  const kept = new Set(lessonsOf(target).map((lesson) => lesson.id));
  const lost = [...oldLessons.keys()].filter((id) => !kept.has(id));
  const rewritten = lessonsOf(target).filter((lesson) => !lesson.fresh && Object.keys(lesson.edits ?? {}).length);
  const rows = new Map((await tx.lesson.findMany({ where: { id: { in: [...lost, ...rewritten.map((lesson) => lesson.id)] }, season: { cohortId } } })).map((row) => [row.id, row]));

  const before: Outline = live.map((season) => ({
    id: season.id, title: season.title,
    lessons: season.lessons.map((lesson) => {
      const row = rows.get(lesson.id);
      if (row && lost.includes(lesson.id)) return { ...lesson, fresh: { videoId: row.videoId, videoUrl: row.videoUrl, sourceUrl: row.sourceUrl, thumbnailUrl: row.thumbnailUrl, duration: row.duration ?? 0, chunks: (row.chunks ?? []) as Piece[] } };
      const edits = rewritten.find((other) => other.id === lesson.id)?.edits;
      if (!row || !edits) return lesson;
      const pieces = new Map((row.chunks as Piece[]).map((piece) => [pieceId(piece), piece]));
      return { ...lesson, edits: Object.fromEntries(Object.keys(edits).map((id) => [id, { ...(typeof pieces.get(id)?.title === 'string' ? { title: pieces.get(id)!.title as string } : {}), ...(typeof pieces.get(id)?.text === 'string' ? { text: pieces.get(id)!.text as string } : {}) }])) };
    }),
  }));

  for (const [order, season] of target.entries()) {
    const old = oldSeasons.get(season.id);
    if (!old) await tx.season.create({ data: { id: season.id, cohortId, title: season.title, order } });
    else if (old.title !== season.title || old.order !== order) {
      await tx.season.update({ where: { id: season.id }, data: { title: season.title, order } });
      // The feed notices a cohort's changes by its lessons.
      await tx.lesson.updateMany({ where: { seasonId: season.id }, data: { updatedAt: now } });
    }
  }
  const place = target.flatMap((season) => season.lessons.map((lesson, order) => ({ lesson, order, seasonId: season.id })));
  const changed = place.filter(({ lesson, order, seasonId }) => {
    const old = oldLessons.get(lesson.id);
    return old && (old.title !== lesson.title || old.description !== lesson.description || old.hidden !== lesson.hidden || old.order !== order || old.seasonId !== seasonId);
  });
  if (changed.length) {
    await tx.$executeRaw`
      UPDATE lessons l SET title = c.title, description = NULLIF(c.description, ''), "isPublished" = c.shown, "order" = c.place, "seasonId" = c.season, "updatedAt" = ${now}
      FROM unnest(${changed.map(({ lesson }) => lesson.id)}::text[], ${changed.map(({ lesson }) => lesson.title)}::text[], ${changed.map(({ lesson }) => lesson.description)}::text[],
        ${changed.map(({ lesson }) => !lesson.hidden)}::boolean[], ${changed.map(({ order }) => order)}::int[], ${changed.map(({ seasonId }) => seasonId)}::text[]) AS c(id, title, description, shown, place, season)
      WHERE l.id = c.id AND l."seasonId" IN (SELECT id FROM seasons WHERE "cohortId" = ${cohortId})`;
  }
  const added = place.filter(({ lesson }) => !oldLessons.has(lesson.id));
  if (added.some(({ lesson }) => !lesson.fresh)) refuse('stale', 'A lesson in this draft no longer exists. Throw the draft away and start again.');
  if (added.length) {
    await tx.lesson.createMany({
      data: added.map(({ lesson, order, seasonId }) => {
        const { chunks, ...media } = lesson.fresh!;
        return { id: lesson.id, seasonId, order, title: lesson.title, description: lesson.description || null, isPublished: !lesson.hidden, lessonType: lesson.kind, ...media, chunks: chunks as Prisma.InputJsonValue };
      }),
    });
  }
  for (const lesson of rewritten) {
    const row = rows.get(lesson.id);
    if (!row) continue;
    const chunks = (row.chunks as Piece[]).map((piece) => { const edit = lesson.edits![pieceId(piece)]; return edit ? { ...piece, ...edit } : piece; });
    await tx.lesson.update({ where: { id: lesson.id }, data: { chunks: chunks as Prisma.InputJsonValue } });
  }
  if (lost.length) await tx.lesson.deleteMany({ where: { id: { in: lost }, season: { cohortId } } });
  const lostSeasons = live.filter((season) => !target.some((other) => other.id === season.id)).map((season) => season.id);
  if (lostSeasons.length) await tx.season.deleteMany({ where: { id: { in: lostSeasons }, cohortId } });
  return before;
}

async function finishOutline(tx: Tx, cohortId: string, settings: object) {
  const [{ minutes, lessons }] = await tx.$queryRaw<{ minutes: number; lessons: number }[]>`
    SELECT COALESCE(round(sum(l.duration) / 60.0), 0)::int AS minutes, count(*)::int AS lessons FROM lessons l JOIN seasons s ON s.id = l."seasonId" WHERE s."cohortId" = ${cohortId} AND l."isPublished"`;
  const { visibility } = await tx.cohort.update({ where: { id: cohortId }, select: { visibility: true }, data: { estimatedCompletionTime: `${minutes} mins`, creationSettings: { ...settings, totalLessons: lessons, totalEstimatedMinutes: minutes, managedAt: new Date().toISOString() } as Prisma.InputJsonValue } });
  if (visibility === 'PUBLIC' && await hasPrivateLessons(tx, cohortId)) refuse('invalid', 'One of the lessons comes from a private source, so it can’t be shown in a cohort that is open to everybody.');
  return (await readLive(tx, cohortId)).base;
}
/** Whether learners see a lesson made from a private source. */
export async function hasPrivateLessons(tx: Pick<Tx, '$queryRaw'>, cohortId: string) {
  const [{ closed }] = await tx.$queryRaw<{ closed: boolean }[]>`
    SELECT COALESCE(bool_or(l.chunks @> '[{"restricted": true}]'), false) AS closed
    FROM lessons l JOIN seasons s ON s.id = l."seasonId" WHERE s."cohortId" = ${cohortId} AND l."isPublished" AND jsonb_typeof(l.chunks) = 'array'`;
  return closed;
}
/** Pieces as they stand, scores and titles too: what a publish wrote, so taking it back never throws away later work on them. */
async function piecesMark(tx: Pick<Tx, '$queryRaw'>, cohortId: string, lessonIds: string[]) {
  if (!lessonIds.length) return null;
  return markOf(await tx.$queryRaw`SELECT l.id, md5(l.chunks::text) AS pieces FROM lessons l JOIN seasons s ON s.id = l."seasonId" WHERE s."cohortId" = ${cohortId} AND l.id = ANY(${lessonIds}::text[]) ORDER BY l.id`);
}
/** Somebody always finds something to do in a cohort that is online. */
const mustPlay = (online: boolean, outline: Outline) => { if (online && !visible(outline).length) refuse('invalid', 'At least one lesson has to stay visible. To close the whole cohort, take it offline under Settings.'); };

/** The draft becomes what everybody sees. Only a person does this, never Claude by itself. */
export async function publishLessons(actor: Actor, cohortId: string, { revision, tell = false }: { revision: number; tell?: boolean }) {
  const answer = await change(actor, cohortId, { right: 'edit', key: null }, async (tx, mine) => {
    const draft = await loadDraft(cohortId);
    if (!draft) return refuse('stale', 'There is nothing waiting to be published.');
    if (draft.revision !== revision) return refuse('stale', 'The draft changed since you looked at it. Check the list again before publishing.');
    const live = await readLive(tx, cohortId);
    if (draft.base !== live.base) return refuse('stale', 'The live lessons changed since this draft was started. Throw the draft away and start from what is live now.');
    const target = draft.outline as Outline;
    const changes = describeLessons(live.outline, target);
    if (!changes.length) return { entry: null, result: { changes } };
    mustPlay(mine.cohort.isPublished, target);
    const kept = new Set(lessonsOf(target).map((lesson) => lesson.id));
    const used = new Set(await usedLessons(cohortId, tx));
    const busy = lessonsOf(live.outline).find((lesson) => !kept.has(lesson.id) && used.has(lesson.id));
    if (busy) return refuse('stale', `Somebody has learned from “${busy.title}” meanwhile, so it can’t be deleted any more. Hide it instead.`);
    const before = await applyOutline(tx, cohortId, live.outline, target);
    const after = await finishOutline(tx, cohortId, mine.cohort.settings);
    const written = lessonsOf(target).filter((lesson) => lesson.fresh || Object.keys(lesson.edits ?? {}).length).map((lesson) => lesson.id);
    const fresh = lessonsOf(target).filter((lesson) => lesson.fresh && !lesson.hidden).map((lesson) => `“${lesson.title}”`);
    if (tell) {
      const chat = await tx.channel.findFirst({ where: { community: { cohortId, chatEnabled: true } }, orderBy: { createdAt: 'asc' }, select: { id: true } });
      if (chat) await appendMessage(tx, chat.id, { authorId: actor.userId, kind: 'TEXT', content: fresh.length ? `New in ${mine.cohort.title}: ${listOf(fresh.slice(0, 3))}${fresh.length > 3 ? ` and ${fresh.length - 3} more` : ''}` : `The lessons of ${mine.cohort.title} were updated` });
    }
    return {
      entry: { area: 'lessons', what: `published ${plural(changes.length, 'lesson change')}`, items: changes.map((item) => ({ label: item.text, before: null, after: null })), undo: { kind: 'lessons', before, after, written, pieces: await piecesMark(tx, cohortId, written) } },
      result: { changes },
    };
  });
  await CohortDraft.deleteOne({ _id: cohortId, revision }).exec();
  await settle(cohortId, 'publish-lessons');
  return answer;
}

/** Back to the lessons before a publish. A lesson that was new then and has learners now is hidden instead of deleted. */
export async function undoLessons(tx: Tx, cohortId: string, undo: Record<string, unknown>, online: boolean, settings: object) {
  const { before, after, written, pieces } = undo as { before: Outline; after: string; written: string[]; pieces: string | null };
  const live = await readLive(tx, cohortId);
  if (live.base !== after) return refuse('stale', 'The lessons were changed again since. Take back the newer change first.');
  if (await piecesMark(tx, cohortId, written) !== pieces) return refuse('stale', 'Somebody worked on these pieces under Feed since. Take that back first.');
  if (await loadDraft(cohortId)) return refuse('stale', 'Lesson changes are waiting. Publish them or throw them away first.');
  const known = new Set(lessonsOf(before).map((lesson) => lesson.id));
  const used = new Set(await usedLessons(cohortId, tx));
  const target: Outline = before.map((season) => ({ ...season, lessons: [...season.lessons] }));
  for (const season of live.outline) for (const lesson of season.lessons) {
    if (known.has(lesson.id) || !used.has(lesson.id)) continue;
    let home = target.find((other) => other.id === season.id);
    if (!home) target.push(home = { id: season.id, title: season.title, lessons: [] });
    home.lessons.push({ ...lesson, hidden: true });
  }
  mustPlay(online, target);
  const changes = describeLessons(live.outline, target);
  await applyOutline(tx, cohortId, live.outline, target);
  await finishOutline(tx, cohortId, settings);
  return changes.map((item) => ({ label: item.text, before: null, after: null }));
}

