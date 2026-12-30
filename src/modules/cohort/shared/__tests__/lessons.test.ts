import { describe, expect, it } from 'vitest';
import { applyLessonOp, backSteps, describeLessons, moveSteps, type LessonStep } from '../lessons';
import type { DraftLesson, Outline } from '../manage';

const lesson = (id: string): DraftLesson => ({ id, title: id.toUpperCase(), description: '', hidden: false, kind: 'ARTICLE', minutes: 1, pieces: 1 });
const outline: Outline = [{ id: 's1', title: 'One', lessons: ['a', 'b', 'c', 'd'].map(lesson) }, { id: 's2', title: 'Two', lessons: ['e', 'f'].map(lesson) }];
const run = (from: Outline, steps: readonly LessonStep[]) => steps.reduce((now, step) => applyLessonOp(now, step, new Set(), () => 'new'), from);
const order = (now: Outline) => now.map((season) => season.lessons.map((one) => one.id).join('')).join('|');
const moved = (ids: string[], seasonId: string, before: string | null) => order(run(outline, moveSteps(outline, ids, seasonId, before)));

describe('moving several lessons', () => {
  it.each([
    [['a'], 's1', 'c', 'bacd|ef'], [['d'], 's1', 'a', 'dabc|ef'], [['a'], 's1', null, 'bcda|ef'], [['b'], 's2', 'f', 'acd|ebf'],
    [['d', 'a'], 's2', 'e', 'bc|adef'], [['a', 'c'], 's1', 'b', 'acbd|ef'], [['a', 'b'], 's1', 'a', 'abcd|ef'], [['b', 'e'], 's1', null, 'acdbe|f'], [['e', 'f'], 's2', 'e', 'abcd|ef'], [['c', 'e'], 's1', 'c', 'abced|f'],
  ])('%j to %s in front of %s', (ids, seasonId, before, wanted) => { expect(moved(ids, seasonId, before)).toBe(wanted); });
  it('asks for nothing when they are there already', () => { expect(moveSteps(outline, ['b', 'c'], 's1', 'd')).toEqual([]); });
});

describe('taking steps back', () => {
  it('ends where it began, for every step that keeps what was there', () => {
    const steps: LessonStep[] = [
      ...moveSteps(outline, ['a', 'c', 'e'], 's2', 'f'), { do: 'hide-lesson', lessonId: 'b' }, { do: 'rename-season', seasonId: 's1', title: 'Uno' },
      { do: 'edit-lesson', lessonId: 'f', title: 'Neu', description: 'Words' }, { do: 'move-season', seasonId: 's2', at: 0 },
    ];
    const after = run(outline, steps);
    expect(after).not.toEqual(outline);
    expect(run(after, backSteps(outline, steps)!)).toEqual(outline);
  });
  it('says no to what the draft does not keep', () => {
    expect(backSteps(outline, [{ do: 'delete-lesson', lessonId: 'a' }])).toBeNull();
    expect(backSteps(outline, [{ do: 'hide-lesson', lessonId: 'a' }, { do: 'add-season', title: 'New' }])).toBeNull();
  });
});

it('says which lesson a change is about', () => {
  const changes = describeLessons(outline, run(outline, [{ do: 'edit-lesson', lessonId: 'a', title: 'New' }, { do: 'delete-lesson', lessonId: 'f' }, { do: 'rename-season', seasonId: 's1', title: 'Uno' }]));
  expect(changes.map(({ kind, of }) => [kind, of])).toEqual([['renamed', undefined], ['renamed', 'a'], ['removed', undefined]]);
});
