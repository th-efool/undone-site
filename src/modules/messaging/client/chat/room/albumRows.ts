import type { FilePart } from '../../../shared/chat';

/** How many pictures stand in each row, for two to ten of them. */
const ROWS: Record<number, number[]> = { 1: [1], 2: [2], 3: [1, 2], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [2, 2, 3], 8: [2, 3, 3], 9: [3, 3, 3], 10: [3, 3, 4] };
/** Very tall and very wide pictures are cut a little, so that none becomes a strip. */
const shape = ({ width, height }: FilePart, least: number, most: number) => Math.min(most, Math.max(least, width && height ? width / height : 4 / 3));

export interface AlbumRow { ratio: number; cells: { file: FilePart; index: number; ratio: number }[] }

/** Rows of pictures that fill the bubble from edge to edge. The boxes are known before anything loads, so nothing jumps. */
export function albumOf(files: FilePart[]): AlbumRow[] {
  const alone = files.length === 1;
  const wide = files.length === 3 && shape(files[0], 0.5, 2) < 1 ? [3] : ROWS[Math.min(10, files.length)] ?? [];
  let next = 0;
  return wide.map((count) => {
    const cells = files.slice(next, next + count).map((file, place) => ({ file, index: next + place, ratio: alone ? shape(file, 0.72, 2.1) : shape(file, 0.68, 1.7) }));
    next += count;
    return { cells, ratio: cells.reduce((sum, { ratio }) => sum + ratio, 0) };
  });
}
