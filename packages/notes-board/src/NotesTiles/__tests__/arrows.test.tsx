// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { lineOfArrow, readArrow, readLineLook, setEnds, shapeOf } from '../arrows';
import { readLinks, type Box, type Point } from '../links';
import { flatten, readTile, tileMarkdown, writeTile, type Tile } from '../tile';

const arrow = (more: Partial<Tile> = {}): Tile => ({ id: 'z', k: 'arrow', title: '', x: 10, y: 20, w: 100, h: 50, hue: 0, tone: 1, p: null, at: 1, ends: [[0, 0], [100, 50]], dir: 1, ...more });

describe('an arrow', () => {
  it('is stored with its look and comes back the same, and without two ends it is nothing', () => {
    const one = arrow({ dash: 'dots', bold: 3, paint: 2, form: 'corner', title: 'here', on: [null, { id: 'a', at: [0.5, 0.25] }] });
    expect(readTile(writeTile(one, { w: 100, h: 50 }))).toMatchObject({ ends: one.ends, on: one.on, dash: 'dots', bold: 3, paint: 2, form: 'corner', title: 'here', w: 100, h: 50 });
    expect(readArrow({ ends: [[0, 0]] })).toBeNull();
    expect(readArrow({ ends: [[0, 0], [1, NaN]] })).toBeNull();
    expect(readLineLook({ dir: 7, dash: 'wavy', bold: 9, paint: 12, form: 'x' })).toEqual({});
    expect(tileMarkdown(one)).toBe('');
    expect(flatten(writeTile(one, { w: 100, h: 50 }))).toBeTruthy();
  });
  it('follows the note that holds it, and stays where it was when that note is gone', () => {
    const box: Box = { x: 500, y: 0, w: 200, h: 100 };
    const pinned = arrow({ on: [null, { id: 'a', at: [0.5, 0.5] }] });
    expect(lineOfArrow(pinned, () => box).to).toEqual([600, 50]);
    expect(lineOfArrow(pinned, () => ({ ...box, x: 700 })).to).toEqual([800, 50]);
    expect(lineOfArrow(arrow({ on: [null, { id: 'a' }] }), () => box).to[0]).toBe(500); // At the edge, not inside.
    expect(lineOfArrow(pinned, () => undefined).to).toEqual([110, 70]);
  });
  it('leaves the side it is held at straight out, wherever the other end is', () => {
    const box: Box = { x: 500, y: 0, w: 200, h: 100 };
    const one = lineOfArrow(arrow({ on: [{ id: 'a', at: [1, 0.5] }, null] }), () => box);
    expect([one.from, one.fromSide]).toEqual([[700, 50], [1, 0]]);
  });
  it('can point any way', () => {
    const one = arrow();
    const ends: [Point, Point] = [[300, 10], [100, 200]];
    setEnds(one, ends);
    expect([one.x, one.y, one.w, one.h]).toEqual([100, 10, 200, 190]);
    const { from, to } = lineOfArrow(one, () => undefined);
    expect([from, to]).toEqual(ends);
  });
  it('has a path for each shape that ends where it points', () => {
    const line = lineOfArrow(arrow(), () => undefined);
    for (const form of ['straight', 'curve', 'corner'] as const) expect(shapeOf(line, form).d).toMatch(/^M10 20.*110 70$/);
    expect(shapeOf(lineOfArrow(arrow({ ends: [[0, 0], [0, 0]] }), () => undefined), 'corner').d).not.toContain('NaN');
  });
  it('shares its look with links between notes', () => {
    expect(readLinks([{ to: 'a', dir: 2, dash: 'dash', paint: 1, bold: 2 }])).toEqual([{ to: 'a', dir: 2, dash: 'dash', paint: 1 }]);
  });
});
