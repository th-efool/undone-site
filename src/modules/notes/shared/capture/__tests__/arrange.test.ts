import { describe, expect, it } from 'vitest';
import { baseElement, capturesIn, groupOf, insert, lift, mergeCaptures, remove, tidy, WIDTH, type El } from '../arrange';
import { buildBlock } from '../blocks';
import { DEFAULT_SETTINGS, type CaptureMeta, type CaptureSettings } from '../contracts';

const season: CaptureSettings = { ...DEFAULT_SETTINGS, noteFor: 'season', groupBy: 'lesson' };
let clockTick = 0;
const meta = (lesson: number, second = 0, more: Partial<CaptureMeta> = {}): CaptureMeta => {
  clockTick += 1;
  return {
    id: `c${clockTick}`, kind: 'text', at: new Date(Date.UTC(2026, 11, 28, 10, 0, clockTick)).toISOString(), day: '2026-12-28',
    cohortId: 'k', cohortTitle: 'Nets', seasonOrder: 1, lessonId: `l${lesson}`, lessonTitle: `Lecture ${lesson}`,
    lessonOrder: lesson, chunkId: `p${lesson}`, chunkTitle: 'Piece', chunkOrder: 1, second, ...more,
  };
};
const block = (one: CaptureMeta, settings = season) =>
  buildBlock({ place: one, kind: one.kind, text: 'Something worth keeping' }, one, settings, 'https://x/play');
const watch = (metas: CaptureMeta[], settings = season, start: El[] = []) =>
  metas.reduce((scene, one) => insert(scene, block(one, settings), settings), start);

const captureX = (scene: El[], id: string) => Math.min(...scene.filter((el) => (el.customData?.capture as CaptureMeta)?.id === id).map((el) => el.x));
const captureY = (scene: El[], id: string) => Math.min(...scene.filter((el) => (el.customData?.capture as CaptureMeta)?.id === id).map((el) => el.y));
const across = (scene: El[]) => capturesIn(scene).sort((a, b) => captureX(scene, a.id) - captureX(scene, b.id)).map((one) => one.lessonOrder);
const down = (scene: El[]) => capturesIn(scene).sort((a, b) => captureY(scene, a.id) - captureY(scene, b.id));
const drawing = (id: string, x: number, y: number, width = 60, height = 40, more: Partial<El> = {}): El => ({ ...baseElement(id), type: 'rectangle', x, y, width, height, ...more });
const at = (scene: El[], id: string) => scene.find((el) => el.id === id)!;

/** No capture or heading stands on another. */
function expectNoOverlap(scene: El[]) {
  const els = scene.filter((el) => el.customData?.capture || el.customData?.captureHead);
  for (const a of els) for (const b of els) {
    if (a === b) continue;
    expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height, `${a.id} on ${b.id}`).toBe(false);
  }
}

describe('lecture 4, then 2, later 3', () => {
  it('puts 3 between them when ordered by place in the cohort', () => {
    const scene = watch([meta(4), meta(2), meta(3)]);
    expect(across(scene)).toEqual([2, 3, 4]);
    expectNoOverlap(scene);
  });
  it('keeps adding to the right when ordered by when it was watched', () => {
    const scene = watch([meta(4), meta(2), meta(3), meta(4)], { ...season, groupOrder: 'watched' });
    expect(across(scene)).toEqual([4, 4, 2, 3]);
  });
  it('works on one long page too', () => {
    const settings: CaptureSettings = { ...season, direction: 'down' };
    const scene = watch([meta(4), meta(2), meta(4), meta(3), meta(2)], settings);
    expect(down(scene).map((one) => one.lessonOrder)).toEqual([2, 2, 3, 4, 4]);
    expect(new Set(capturesIn(scene).map((one) => captureX(scene, one.id))).size).toBe(1);
    expectNoOverlap(scene);
  });
});

describe('every combination of settings', () => {
  const some = [meta(4, 50, { kind: 'picture' }), meta(2, 9), meta(4, 10, { kind: 'voice' }), meta(3, 5, { day: '2026-12-30' }), meta(2, 3, { kind: 'moment' }), meta(1, 0, { seasonOrder: 2, seasonId: 's2', lessonId: 'z' })];
  for (const groupBy of ['piece', 'lesson', 'season', 'day', 'kind', 'none'] as const)
    for (const groupOrder of ['course', 'watched'] as const)
      for (const itemOrder of ['video', 'saved', 'newest'] as const)
        for (const direction of ['across', 'down'] as const)
          it(`${groupBy}, ${groupOrder}, ${itemOrder}, ${direction}`, () => {
            const settings: CaptureSettings = { noteFor: 'cohort', groupBy, groupOrder, itemOrder, direction };
            const scene = watch(some, settings);
            expectNoOverlap(scene);
            expect(capturesIn(scene)).toHaveLength(some.length);
            // One at a time and all at once give the same order.
            const order = (els: El[]) => capturesIn(els).sort((a, b) => (direction === 'across' ? captureX(els, a.id) - captureX(els, b.id) : 0) || captureY(els, a.id) - captureY(els, b.id)).map((one) => one.id);
            const tidied = tidy(scene, settings);
            expect(order(tidied)).toEqual(order(scene));
            expectNoOverlap(tidied);
            const heads = scene.filter((el) => el.customData?.captureHead);
            expect(heads).toHaveLength(groupBy === 'none' ? 0 : new Set(some.map((one) => groupOf(one, settings).key)).size);
          });
});

describe('what the person drew', () => {
  it('moves along with the lesson it was drawn next to', () => {
    const [four, two] = [meta(4), meta(2)];
    const before = watch([four, two]);
    const x = captureX(before, four.id);
    const scene = insert([...before, drawing('mine', x + 100, 400)], block(meta(3)), season);
    expect(at(scene, 'mine').x - captureX(scene, four.id)).toBe(100);
    expect(captureX(scene, four.id) - x).toBeGreaterThanOrEqual(WIDTH);
  });
  it('grows a box or arrow that goes across the gap instead of tearing it', () => {
    const before = watch([meta(2), meta(4)]);
    const arrow = drawing('arrow', 100, 500, 700, 10, { type: 'arrow', points: [[0, 0], [700, 10]] });
    const scene = insert([...before, drawing('box', -20, -20, 1100, 300), arrow], block(meta(3)), season);
    const grown = WIDTH + 80;
    expect(at(scene, 'box')).toMatchObject({ x: -20, width: 1100 + grown });
    expect(at(scene, 'arrow')).toMatchObject({ x: 100, points: [[0, 0], [700 + grown, 10]] });
  });
  it('is never covered by a new capture', () => {
    const first = meta(1, 5);
    const before = watch([first]);
    const scene = insert([...before, drawing('mine', 0, 100, 300, 200)], block(meta(1, 60)), season);
    expect(at(scene, 'mine')).toMatchObject({ x: 0, y: 100 });
    expect(captureY(scene, capturesIn(scene)[1].id)).toBeGreaterThan(300);
  });
  it('starts below a drawing that was there first', () => {
    const scene = watch([meta(1)], season, [drawing('mine', 40, 40, 100, 100)]);
    expect(Math.min(...scene.filter((el) => el.id !== 'mine').map((el) => el.y))).toBeGreaterThan(140);
  });
  it('follows its capture when tidied', () => {
    const [four, two] = [meta(4), meta(2)];
    const scene = watch([four, two], { ...season, groupOrder: 'watched' });
    const mine = drawing('mine', captureX(scene, two.id) + 30, captureY(scene, two.id) + 4, 40, 10);
    const tidied = tidy([...scene, mine], season);
    expect(across(tidied)).toEqual([2, 4]);
    expect(at(tidied, 'mine').x - captureX(tidied, two.id)).toBe(30);
  });
});

describe('captures moved by hand', () => {
  it('stay where they were put, and are not used to work out a place', () => {
    const [two, four] = [meta(2), meta(4)];
    const moved = watch([two, four]).map((el) => ((el.customData?.capture as CaptureMeta)?.id === two.id ? { ...el, x: el.x + 3000, y: el.y + 900 } : el));
    const scene = insert(moved, block(meta(2, 30)), season);
    expect(captureY(scene, two.id)).toBe(captureY(moved, two.id));
    expect(across(scene)).toEqual([2, 4, 2]);
    expect(across(tidy(scene, season))).toEqual([2, 2, 4]);
  });
  it('leaves a copy made in the editor alone', () => {
    const one = meta(1);
    const scene = watch([one]);
    const copy = scene.filter((el) => el.groupIds?.length).map((el) => ({ ...el, id: `${el.id}-copy`, groupIds: ['new'], y: el.y + 500 }));
    expect(capturesIn([...scene, ...copy])).toHaveLength(1);
    expect(remove([...scene, ...copy], new Set([one.id]), season).map((el) => el.id)).toEqual(copy.map((el) => el.id));
  });
});

describe('two sides', () => {
  it('sorts in what was kept elsewhere, and takes out what was removed elsewhere', () => {
    const [four, two, three, own] = [meta(4), meta(2), meta(3), meta(5)];
    const base = watch([four, two]);
    const stored = remove(insert(base, block(three), season), new Set([two.id]), season);
    const merged = mergeCaptures(insert(base, block(own), season), stored, new Set([four.id, two.id]), season);
    expect(across(merged)).toEqual([3, 4, 5]);
    expectNoOverlap(merged);
  });
  it('does not bring back what the editor deleted', () => {
    const [one, two] = [meta(1), meta(2)];
    const stored = watch([one, two]);
    const editor = remove(stored, new Set([one.id]), season);
    expect(capturesIn(mergeCaptures(editor, stored, new Set([one.id, two.id]), season)).map((m) => m.id)).toEqual([two.id]);
  });
  it('lifts a capture with what was drawn on it', () => {
    const one = meta(1);
    const scene = watch([one]);
    expect(lift([...scene, drawing('circle', 20, captureY(scene, one.id) + 2, 50, 20), drawing('far', 900, 900)], one.id)?.drawn.map((el) => el.id)).toEqual(['circle']);
  });
});
