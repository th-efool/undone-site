// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { canvasDocToScene, sceneToCanvasDoc } from '../../NotesCanvas/sceneBridge';
import { insert, capturesIn, remove, type El } from '../../../../../src/modules/notes/shared/capture/arrange';
import { buildBlock } from '../../../../../src/modules/notes/shared/capture/blocks';
import { DEFAULT_SETTINGS, type CaptureMeta } from '../../../../../src/modules/notes/shared/capture/contracts';
import { isTilePage } from '../elements';
import { readTile, writeTile } from '../tile';

const meta = (id: string, kind: CaptureMeta['kind']): CaptureMeta => ({
  id, kind, at: `2026-12-29T10:00:0${id.length}.000Z`, day: '2026-12-29', cohortId: 'c', cohortTitle: 'Biology', seasonOrder: 1, lessonOrder: 1, chunkOrder: 1,
  lessonId: 'l', lessonTitle: 'Cells', chunkId: 'k', chunkTitle: 'Light', second: 12,
} as CaptureMeta);
const mine = writeTile({ id: 'own', k: 'text', x: 0, y: 0, w: 300, hue: 2, tone: 1, p: null, at: 1, html: '<div>Mine</div>' }, { w: 300, h: 80 });
const start = canvasDocToScene({ ...sceneToCanvasDoc(null), objects: { own: mine } });

describe('things from lessons on a page of tiles', () => {
  const add = (elements: El[], id: string, input: Parameters<typeof buildBlock>[0]) => insert(elements, buildBlock(input, meta(id, input.kind), DEFAULT_SETTINGS, 'https://a.b/play'), DEFAULT_SETTINGS);
  const open = (elements: unknown[]) => sceneToCanvasDoc({ elements, appState: {}, files: { 'pp-file': { id: 'pp-file', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA' } } });
  it('become tiles, keep the page, and are still known to the lesson', () => {
    const one = add(start.elements as El[], 'q', { kind: 'text', text: 'Water splits', place: {} as never });
    const two = add(one, 'pp', { kind: 'picture', place: {} as never, file: { dataUrl: 'data:image/png;base64,AA', mimeType: 'image/png', width: 16, height: 9 } });
    const doc = open(two);
    expect(isTilePage(doc, false)).toBe(true);
    const tiles = Object.values(doc.objects).map((object) => readTile(object)!);
    expect(tiles.find((tile) => tile.lesson && tile.k === 'text' && tile.html?.includes('Water splits'))?.html).toContain('href="https://a.b/play"');
    expect(tiles.find((tile) => tile.k === 'image')).toMatchObject({ f: 'pp-file', lesson: { link: 'https://a.b/play' } });
    const again = canvasDocToScene(doc).elements as El[];
    expect(capturesIn(again).map(({ id }) => id).sort()).toEqual(['pp', 'q']);
    const third = open(add(again, 'xyz', { kind: 'text', text: 'And more', place: {} as never }));
    expect(isTilePage(third, false)).toBe(true);
    expect(Object.keys(third.objects)).toHaveLength(Object.keys(doc.objects).length + 1);
    expect(capturesIn(remove(again, new Set(['q']), DEFAULT_SETTINGS)).map(({ id }) => id)).toEqual(['pp']);
  });
});
