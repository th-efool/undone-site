import { z } from 'zod';
import { LIMITS, type DraftLesson, type DraftSeason, type LessonChange, type Outline } from './manage';

/**
 * Changing the lessons of a live cohort. Every step is applied to a draft; the live ones move only when it is published.
 * Pure, so the page can show a step at once and the server applies the very same rules.
 */

const id = z.string().min(1).max(200);
const title = z.string().trim().min(1, 'It needs a name.').max(LIMITS.lessonTitle);
/** Place in the list, counted from 0. Left out: at the end. */
const at = z.number().int().min(0).max(1000).optional();
export const lessonOp = z.discriminatedUnion('do', [
  /** `id`: a name for it in the later steps of the same call. */
  z.object({ do: z.literal('add-season'), title, at, id: id.optional() }).strict(),
  z.object({ do: z.literal('rename-season'), seasonId: id, title }).strict(),
  z.object({ do: z.literal('move-season'), seasonId: id, at: z.number().int().min(0).max(1000) }).strict(),
  z.object({ do: z.literal('remove-season'), seasonId: id }).strict(),
  z.object({ do: z.literal('edit-lesson'), lessonId: id, title: title.optional(), description: z.string().trim().max(LIMITS.lessonDescription).optional() }).strict(),
  z.object({ do: z.literal('move-lesson'), lessonId: id, seasonId: id.optional(), at }).strict(),
  z.object({ do: z.literal('hide-lesson'), lessonId: id }).strict(),
  z.object({ do: z.literal('show-lesson'), lessonId: id }).strict(),
  z.object({ do: z.literal('delete-lesson'), lessonId: id }).strict(),
  z.object({ do: z.literal('edit-piece'), lessonId: id, pieceId: z.string().min(1).max(300), title: title.optional(), text: z.string().trim().min(1).max(LIMITS.reading).optional() }).strict(),
  z.object({ do: z.literal('add-reading'), seasonId: id, title, text: z.string().trim().min(40, 'Write a little more: at least 40 letters.').max(LIMITS.reading), at }).strict(),
  z.object({
    do: z.literal('add-video'), seasonId: id, title, url: z.string().trim().max(500), at,
    /** Seconds. The whole video when `start` is left out. */
    start: z.number().int().min(0).max(86_400).optional(), end: z.number().int().min(1).max(86_400),
    /** What is said or shown in it, so the feed can place it. Learners don’t see it. */
    about: z.string().trim().max(LIMITS.reading).optional(),
  }).strict(),
  z.object({ do: z.literal('add-from-studio'), workspaceId: id, seasonId: id, lessonIds: z.array(id).min(1).max(50), at }).strict(),
]);
export type LessonOp = z.infer<typeof lessonOp>;
/** The steps that need the server: they make lessons. */
export type AddOp = Extract<LessonOp, { do: 'add-reading' | 'add-video' | 'add-from-studio' }>;
/** The steps a page can show by itself, at once. */
export type LessonStep = Exclude<LessonOp, AddOp>;
export const lessonOps = z.array(lessonOp).min(1).max(LIMITS.opsPerCall);
export const isAdd = (op: LessonOp): op is AddOp => op.do === 'add-reading' || op.do === 'add-video' || op.do === 'add-from-studio';

/** Every way a YouTube video is linked to. The id is the first group. */
export const VIDEO_ADDRESS = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})(?![\w-])/;

export class LessonProblem extends Error {}
const wrong = (message: string): never => { throw new LessonProblem(message); };
const place = (index: number | undefined, length: number) => Math.min(index ?? length, length);
export const lessonsOf = (outline: Outline) => outline.flatMap((season) => season.lessons);
export const insertLessons = (outline: Outline, seasonId: string, lessons: DraftLesson[], index?: number): Outline => {
  if (!outline.some((season) => season.id === seasonId)) wrong('That season is not in this cohort.');
  return outline.map((season) => (season.id === seasonId ? { ...season, lessons: season.lessons.toSpliced(place(index, season.lessons.length), 0, ...lessons) } : season));
};

/** One step. `used`: lessons somebody learned from, which can’t be deleted. */
export function applyLessonOp(outline: Outline, op: LessonStep, used: ReadonlySet<string>, newId: () => string): Outline {
  const seasonOf = (seasonId: string) => outline.find((season) => season.id === seasonId) ?? wrong('That season is not in this cohort.');
  const lessonOf = (lessonId: string) => lessonsOf(outline).find((lesson) => lesson.id === lessonId) ?? wrong('That lesson is not in this cohort.');
  const patch = (lessonId: string, next: (lesson: DraftLesson) => DraftLesson) => {
    lessonOf(lessonId);
    return outline.map((season) => ({ ...season, lessons: season.lessons.map((lesson) => (lesson.id === lessonId ? next(lesson) : lesson)) }));
  };
  switch (op.do) {
    case 'add-season': {
      const season: DraftSeason = { id: newId(), title: op.title, lessons: [], isNew: true };
      return outline.toSpliced(place(op.at, outline.length), 0, season);
    }
    case 'rename-season': seasonOf(op.seasonId); return outline.map((season) => (season.id === op.seasonId ? { ...season, title: op.title } : season));
    case 'move-season': {
      const season = seasonOf(op.seasonId);
      const rest = outline.filter((other) => other !== season);
      return rest.toSpliced(place(op.at, rest.length), 0, season);
    }
    case 'remove-season': {
      const kept = seasonOf(op.seasonId).lessons.filter((lesson) => used.has(lesson.id));
      if (kept.length) return wrong(`People learned from ${kept.length === 1 ? `“${kept[0].title}”` : `${kept.length} lessons`} in this season. Move ${kept.length === 1 ? 'it' : 'them'} first, or hide ${kept.length === 1 ? 'it' : 'them'}.`);
      return outline.filter((season) => season.id !== op.seasonId);
    }
    case 'edit-lesson': return patch(op.lessonId, (lesson) => ({ ...lesson, title: op.title ?? lesson.title, description: op.description ?? lesson.description }));
    case 'hide-lesson': return patch(op.lessonId, (lesson) => ({ ...lesson, hidden: true }));
    case 'show-lesson': return patch(op.lessonId, (lesson) => ({ ...lesson, hidden: false }));
    case 'delete-lesson': {
      const lesson = lessonOf(op.lessonId);
      if (used.has(lesson.id)) return wrong(`People learned from “${lesson.title}”, so it can’t be deleted. Hide it instead: they keep what they did.`);
      return outline.map((season) => ({ ...season, lessons: season.lessons.filter((other) => other.id !== op.lessonId) }));
    }
    case 'move-lesson': {
      const lesson = lessonOf(op.lessonId);
      const target = op.seasonId ?? outline.find((season) => season.lessons.includes(lesson))!.id;
      seasonOf(target);
      return insertLessons(outline.map((season) => ({ ...season, lessons: season.lessons.filter((other) => other !== lesson) })), target, [lesson], op.at);
    }
    case 'edit-piece': return patch(op.lessonId, (lesson) => {
      if (lesson.kind === 'VIDEO' && op.text !== undefined) return wrong('A video has no text to rewrite.');
      const { title: name, text } = op;
      if (lesson.fresh) {
        if (!lesson.fresh.chunks.some((chunk) => chunk.id === op.pieceId)) return wrong('That piece is not in this lesson.');
        return { ...lesson, fresh: { ...lesson.fresh, chunks: lesson.fresh.chunks.map((chunk) => (chunk.id === op.pieceId ? { ...chunk, ...(name ? { title: name } : {}), ...(text ? { text } : {}) } : chunk)) } };
      }
      return { ...lesson, edits: { ...lesson.edits, [op.pieceId]: { ...lesson.edits?.[op.pieceId], ...(name ? { title: name } : {}), ...(text ? { text } : {}) } } };
    });
  }
}

/** Steps that bring these lessons together, in the order they have now, in front of `before` (null: to the end of the season). */
export function moveSteps(outline: Outline, lessonIds: readonly string[], seasonId: string, before: string | null): LessonStep[] {
  const picked = lessonsOf(outline).map((lesson) => lesson.id).filter((one) => lessonIds.includes(one));
  const target = outline.find((season) => season.id === seasonId)?.lessons ?? [];
  // Dropped in front of one that moves along: the next one that stays is meant.
  const anchor = before === null ? null : target.slice(target.findIndex((lesson) => lesson.id === before)).find((lesson) => !picked.includes(lesson.id))?.id ?? null;
  const steps: LessonStep[] = [];
  let now = outline;
  for (const lessonId of picked) {
    const list = now.find((season) => season.id === seasonId)?.lessons.map((lesson) => lesson.id) ?? [];
    const rest = list.filter((one) => one !== lessonId);
    const index = anchor === null ? rest.length : rest.indexOf(anchor);
    if (list.indexOf(lessonId) === index) continue;
    const step: LessonStep = { do: 'move-lesson', lessonId, seasonId, at: index };
    steps.push(step);
    now = applyLessonOp(now, step, new Set(), () => '');
  }
  // Side by side in the right place already: nothing to do, though going one by one would shuffle them round.
  const same = now.every((season, index) => season.lessons.every((lesson, place) => lesson.id === outline[index].lessons[place]?.id));
  return same ? [] : steps;
}

/** The steps that take these back, or null when one of them can’t be: what was added or deleted is not kept anywhere. */
export function backSteps(outline: Outline, steps: readonly LessonOp[]): LessonStep[] | null {
  const back: LessonStep[] = [];
  let now = outline;
  for (const step of steps) {
    const season = 'seasonId' in step ? now.find((one) => one.id === step.seasonId) : undefined;
    const home = 'lessonId' in step ? now.find((one) => one.lessons.some((lesson) => lesson.id === step.lessonId)) : undefined;
    const lesson = 'lessonId' in step ? home?.lessons.find((one) => one.id === step.lessonId) : undefined;
    if (step.do === 'rename-season' && season) back.unshift({ ...step, title: season.title });
    else if (step.do === 'move-season' && season) back.unshift({ ...step, at: now.indexOf(season) });
    else if (step.do === 'move-lesson' && home && lesson) back.unshift({ do: 'move-lesson', lessonId: lesson.id, seasonId: home.id, at: home.lessons.indexOf(lesson) });
    else if ((step.do === 'hide-lesson' || step.do === 'show-lesson') && lesson) back.unshift({ do: lesson.hidden ? 'hide-lesson' : 'show-lesson', lessonId: lesson.id });
    else if (step.do === 'edit-lesson' && lesson) back.unshift({ do: 'edit-lesson', lessonId: lesson.id, title: lesson.title, description: lesson.description });
    else return null;
    now = applyLessonOp(now, step, new Set(), () => '');
  }
  return back;
}

/** Ids whose order among those in both lists changed: the fewest that explain it (everything outside the longest run that kept its order). */
function movedOf(before: string[], after: string[]): Set<string> {
  const spot = new Map(before.map((item, index) => [item, index]));
  const kept = after.filter((item) => spot.has(item));
  const run = kept.map(() => 1);
  const from = kept.map(() => -1);
  let best = -1;
  kept.forEach((item, i) => {
    for (let j = 0; j < i; j++) if (spot.get(kept[j])! < spot.get(item)! && run[j] + 1 > run[i]) { run[i] = run[j] + 1; from[i] = j; }
    if (best < 0 || run[i] > run[best]) best = i;
  });
  const stay = new Set<string>();
  for (let i = best; i >= 0; i = from[i]) stay.add(kept[i]);
  return new Set(kept.filter((item) => !stay.has(item)));
}

/** What publishing would do, in sentences. */
export function describeLessons(live: Outline, draft: Outline): LessonChange[] {
  const changes: LessonChange[] = [];
  const say = (kind: LessonChange['kind'], text: string, of?: string) => changes.push({ kind, text, ...(of && { of }) });
  const [was, now] = [new Map(live.map((season) => [season.id, season])), new Map(draft.map((season) => [season.id, season]))];
  const [oldLessons, newLessons] = [new Map(lessonsOf(live).map((lesson) => [lesson.id, lesson])), new Map(lessonsOf(draft).map((lesson) => [lesson.id, lesson]))];
  const homeOf = (outline: Outline) => new Map(outline.flatMap((season) => season.lessons.map((lesson) => [lesson.id, season.id] as const)));
  const [oldHome, newHome] = [homeOf(live), homeOf(draft)];
  const movedSeasons = movedOf(live.map((season) => season.id), draft.map((season) => season.id));

  for (const season of draft) {
    const before = was.get(season.id);
    if (!before) say('added', `New season “${season.title}”`);
    else if (before.title !== season.title) say('renamed', `Season “${before.title}” is now “${season.title}”`);
    if (movedSeasons.has(season.id)) say('moved', `Season “${season.title}” moves to place ${draft.indexOf(season) + 1}`);
    const moved = movedOf((before?.lessons ?? []).map((lesson) => lesson.id), season.lessons.map((lesson) => lesson.id));
    season.lessons.forEach((lesson, index) => {
      const old = oldLessons.get(lesson.id);
      if (!old) { say('added', `New lesson “${lesson.title}”${lesson.hidden ? ', hidden for now' : ''}`, lesson.id); return; }
      if (old.title !== lesson.title) say('renamed', `“${old.title}” is now “${lesson.title}”`, lesson.id);
      if (old.hidden !== lesson.hidden) say(lesson.hidden ? 'hidden' : 'shown', `“${lesson.title}” ${lesson.hidden ? 'is hidden' : 'is shown again'}`, lesson.id);
      if (oldHome.get(lesson.id) !== newHome.get(lesson.id)) say('moved', `“${lesson.title}” moves to “${season.title}”`, lesson.id);
      else if (moved.has(lesson.id)) say('moved', `“${lesson.title}” is now number ${index + 1} in “${season.title}”`, lesson.id);
      const rewritten = Object.keys(lesson.edits ?? {}).length;
      if (rewritten || old.description !== lesson.description) say('rewritten', rewritten ? `${rewritten === 1 ? 'A piece' : `${rewritten} pieces`} of “${lesson.title}” ${rewritten === 1 ? 'is' : 'are'} rewritten` : `“${lesson.title}” has a new description`, lesson.id);
    });
  }
  for (const lesson of oldLessons.values()) if (!newLessons.has(lesson.id)) say('removed', `“${lesson.title}” is deleted`);
  for (const season of live) if (!now.has(season.id)) say('removed', `Season “${season.title}” is deleted`);
  return changes;
}
