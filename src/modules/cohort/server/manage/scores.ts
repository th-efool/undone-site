import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { arrayToVector, computeDeterministicChunkVector, vectorToArray } from '@/src/modules/cohort-builder/shared/curriculum/pedagogicalVector.engine';
import { readingMinutes } from '@/src/modules/cohort-builder/shared/cohort-builder/reading-format';
import { DIMENSION_WORDS, DIMENSIONS, may, pieceEdits, type LessonKind, type PieceEdit, type PieceLine, type PieceValues, type Scores, type ScoresPage } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { refuse, seat, type Actor } from './access';
import { change, markOf, type Tx } from './history';

/**
 * How the feed understands each piece: twelve teaching scores, a rating, whether it is a key idea and whether it needs the ones before.
 * They live on the piece itself, where the feed reads them. The automatic values stay beside them in `auto` once somebody changes one.
 */

type Piece = Record<string, unknown>;
const idOf = (piece: Piece) => String(piece.id ?? piece.chunkId ?? '').trim();
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const round = (value: number) => Math.round(value * 100) / 100;
const scoresOf = (vector: unknown): Scores | null => {
  const list = Array.isArray(vector) ? vector : vector && typeof vector === 'object' ? DIMENSIONS.map((key) => (vector as Piece)[key]) : null;
  return list && list.length === 12 && list.every((item) => typeof item === 'number' && item >= 0 && item <= 1) ? arrayToVector(list as number[]) : null;
};
const lengthOf = (piece: Piece) => Math.max(0, Number(piece.endSeconds ?? 0) - Number(piece.startSeconds ?? 0)) || Number(piece.durationSeconds ?? 0) || readingMinutes(text(piece.text) ?? '') * 60;

function valuesOf(piece: Piece, index: number, count: number, lesson: string): PieceValues {
  const saved = scoresOf(piece.vector);
  const made = saved && typeof piece.isStrictlyLinear === 'boolean' ? null
    : computeDeterministicChunkVector(text(piece.text) ?? `${lesson} ${text(piece.title) ?? ''}`, { title: `${lesson} ${text(piece.title) ?? ''}`, durationSeconds: Math.max(30, lengthOf(piece) || 180), chunkIndex: index, totalChunks: count });
  return {
    scores: saved ?? made!.vectorMap, title: text(piece.title) ?? lesson, summary: text(piece.summary), note: text(piece.note),
    rating: typeof piece.rating === 'number' ? piece.rating : null, key: piece.isKeyConcept === true, inOrder: typeof piece.isStrictlyLinear === 'boolean' ? piece.isStrictlyLinear : made!.isStrictlyLinear,
  };
}
const toPiece = (values: PieceValues): Piece => ({
  vector: vectorToArray(values.scores), title: values.title, summary: values.summary ?? undefined, note: values.note ?? undefined, rating: values.rating ?? undefined, isKeyConcept: values.key, isStrictlyLinear: values.inOrder,
});
const autoOf = (piece: Piece): PieceValues | null => {
  const auto = piece.auto as (PieceValues & Piece) | undefined;
  return auto && scoresOf(auto.scores) ? { ...auto, scores: scoresOf(auto.scores)! } : null;
};

const lessonSelect = { id: true, title: true, isPublished: true, lessonType: true, chunks: true, season: { select: { id: true, title: true } } } satisfies Prisma.LessonSelect;
const inOrder = [{ season: { order: 'asc' } }, { season: { id: 'asc' } }, { order: 'asc' }, { id: 'asc' }] satisfies Prisma.LessonOrderByWithRelationInput[];
type LessonRow = Prisma.LessonGetPayload<{ select: typeof lessonSelect }>;

const lineOf = (piece: Piece, index: number, count: number, lesson: LessonRow, words: number): PieceLine => {
  const values = valuesOf(piece, index, count, lesson.title);
  return { ...values, id: idOf(piece), minutes: Math.max(1, Math.round(lengthOf(piece) / 60)), mark: markOf(values, 8), auto: autoOf(piece), text: text(piece.text)?.slice(0, words) ?? null };
};

export async function readScores(actor: Actor, cohortId: string, { lessonIds, words = 280, offset = 0, limit }: { lessonIds?: string[]; words?: number; /** Counted in lessons. */ offset?: number; limit?: number } = {}): Promise<ScoresPage & { next: number | null }> {
  const mine = await seat(actor, cohortId, 'look');
  const where: Prisma.LessonWhereInput = { season: { cohortId }, ...(lessonIds ? { id: { in: lessonIds } } : {}) };
  const rows = await prisma.lesson.findMany({ where, orderBy: inOrder, select: lessonSelect, skip: offset, ...(limit ? { take: limit + 1 } : {}) });
  const shown = limit ? rows.slice(0, limit) : rows;
  const lessons = shown.map((lesson) => {
    const pieces = (Array.isArray(lesson.chunks) ? lesson.chunks as Piece[] : []).filter((piece) => piece && idOf(piece));
    return { id: lesson.id, title: lesson.title, season: lesson.season.title, seasonId: lesson.season.id, hidden: !lesson.isPublished, kind: lesson.lessonType as LessonKind, pieces: pieces.map((piece, index) => lineOf(piece, index, pieces.length, lesson, words)) };
  });
  const all = lessons.flatMap((lesson) => lesson.pieces);
  return { lessons, total: all.length, changed: all.filter((piece) => piece.auto).length, canEdit: may(mine.role, 'edit'), next: limit && rows.length > limit ? offset + limit : null };
}

const percent = (value: number) => `${Math.round(value * 100)}`;
function differences(before: PieceValues, after: PieceValues): string[] {
  return [
    ...DIMENSIONS.filter((key) => round(before.scores[key]) !== round(after.scores[key])).map((key) => `${DIMENSION_WORDS[key].name} ${percent(before.scores[key])} → ${percent(after.scores[key])}`),
    ...(before.title !== after.title ? [`Title “${after.title}”`] : []), ...(before.summary !== after.summary ? ['Summary'] : []), ...(before.note !== after.note ? ['Note'] : []),
    ...(before.rating !== after.rating ? [after.rating === null ? 'No rating' : `Rating ${after.rating}`] : []),
    ...(before.key !== after.key ? [after.key ? 'Key idea' : 'Not a key idea'] : []), ...(before.inOrder !== after.inOrder ? [after.inOrder ? 'Only in order' : 'Works by itself'] : []),
  ];
}

export interface ScoreResult { changed: { lessonId: string; pieceId: string; title: string; what: string[]; mark: string }[]; same: number }
type Saved = Record<string, Record<string, Piece>>;
const EDITED = ['vector', 'title', 'summary', 'note', 'rating', 'isKeyConcept', 'isStrictlyLinear', 'auto'] as const;
const editedPart = (piece: Piece): Piece => Object.fromEntries(EDITED.filter((key) => piece[key] !== undefined).map((key) => [key, piece[key]]));
const withPart = (piece: Piece, part: Piece): Piece => ({ ...Object.fromEntries(Object.entries(piece).filter(([key]) => !(EDITED as readonly string[]).includes(key))), ...part });

/** Up to 200 pieces at once, all or none. */
export function editScores(actor: Actor, cohortId: string, input: unknown, { dryRun }: { dryRun?: boolean } = {}) {
  const parsed = pieceEdits.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return refuse('invalid', `${issue?.path.length ? `${issue.path.join('.')}: ` : ''}${issue?.message ?? 'Something in there doesn’t fit.'}`);
  }
  const byLesson = Map.groupBy(parsed.data, (edit) => edit.lessonId);
  return change<ScoreResult>(actor, cohortId, { right: 'edit' }, async (tx, mine) => {
    const rows = await tx.lesson.findMany({ where: { id: { in: [...byLesson.keys()] }, season: { cohortId } }, select: lessonSelect });
    const changed: ScoreResult['changed'] = [];
    const [before, after]: [Saved, Saved] = [{}, {}];
    let same = 0;
    for (const [lessonId, edits] of byLesson) {
      const lesson = rows.find((row) => row.id === lessonId);
      const pieces = lesson && Array.isArray(lesson.chunks) ? lesson.chunks as Piece[] : null;
      if (!lesson || !pieces) return refuse('not_found', `There is no lesson ${lessonId} in this cohort.`);
      const next = [...pieces];
      for (const edit of edits) {
        const index = next.findIndex((piece) => idOf(piece) === edit.pieceId);
        if (index < 0) return refuse('not_found', `There is no piece ${edit.pieceId} in “${lesson.title}”.`);
        const piece = next[index];
        const now = valuesOf(piece, index, next.length, lesson.title);
        if (edit.mark && edit.mark !== markOf(now, 8)) return refuse('stale', `“${now.title}” was changed since you read it. Read it again first.`);
        const auto = autoOf(piece);
        const values = applyEdit(edit.reset && auto ? auto : now, edit);
        const what = differences(now, values);
        if (!what.length) { same++; continue; }
        const original = auto ?? now;
        const back = !differences(original, values).length;
        const part = JSON.parse(JSON.stringify({ ...toPiece(values), ...(back ? {} : { auto: original }) })) as Piece;
        (before[lessonId] ??= {})[edit.pieceId] ??= editedPart(piece);
        (after[lessonId] ??= {})[edit.pieceId] = part;
        next[index] = withPart(piece, part);
        changed.push({ lessonId, pieceId: edit.pieceId, title: values.title, what, mark: markOf(values, 8) });
      }
      if (after[lessonId]) await tx.lesson.update({ where: { id: lessonId }, data: { chunks: next as Prisma.InputJsonValue } });
    }
    if (!changed.length) return { entry: null, result: { changed, same } };
    await tx.cohort.update({ where: { id: cohortId }, data: { creationSettings: { ...mine.cohort.settings, managedAt: new Date().toISOString() } as Prisma.InputJsonValue } });
    const one = changed.length === 1;
    return {
      entry: {
        area: 'feed', what: one ? `changed how the feed sees “${changed[0].title}”` : `changed how the feed sees ${plural(changed.length, 'piece')}`,
        items: changed.map((item) => ({ label: item.title, before: null, after: item.what.join(' · ') })), undo: { kind: 'scores', before, after },
      },
      result: { changed, same },
    };
  }, { dryRun });
}

function applyEdit(from: PieceValues, edit: PieceEdit): PieceValues {
  const keep = <T>(value: T | undefined, old: T) => (value === undefined ? old : value);
  const scores = { ...from.scores };
  for (const [key, value] of Object.entries(edit.scores ?? {})) if (value !== undefined) scores[key as keyof Scores] = round(value);
  return {
    scores, title: keep(edit.title, from.title), summary: keep(edit.summary, from.summary) || null, note: keep(edit.note, from.note) || null, rating: keep(edit.rating, from.rating), key: keep(edit.key, from.key), inOrder: keep(edit.inOrder, from.inOrder),
  };
}

/** Pieces changed again since keep the newer change, unless every one of them was. */
export async function undoScores(tx: Tx, cohortId: string, undo: Record<string, unknown>) {
  const { before, after } = undo as { before: Saved; after: Saved };
  const rows = await tx.lesson.findMany({ where: { id: { in: Object.keys(before) }, season: { cohortId } }, select: { id: true, title: true, chunks: true } });
  const items: { label: string; before: null; after: string }[] = [];
  let newer = 0;
  for (const row of rows) {
    let touched = false;
    const chunks = (Array.isArray(row.chunks) ? row.chunks as Piece[] : []).map((piece) => {
      const [was, set] = [before[row.id]?.[idOf(piece)], after[row.id]?.[idOf(piece)]];
      if (!was || !set) return piece;
      if (markOf(editedPart(piece)) !== markOf(set)) { newer++; return piece; }
      touched = true;
      items.push({ label: text(was.title) ?? row.title, before: null, after: 'Back to how it was' });
      return withPart(piece, was);
    });
    if (touched) await tx.lesson.update({ where: { id: row.id }, data: { chunks: chunks as Prisma.InputJsonValue } });
  }
  if (!items.length) return refuse('stale', newer ? 'All of these were changed again since. Take back the newer change first.' : 'Those pieces are gone.');
  return items;
}
