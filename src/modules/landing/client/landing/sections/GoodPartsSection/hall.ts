/** The film as it goes on. It gets good at the very end. */
export const REEL = [
  { until: 0.2, image: 'clip-light', says: '“Before we begin, a little about me.”' },
  { until: 0.45, image: 'clip-light', says: '“So. What do we mean when we say ‘space’?”' },
  { until: 0.68, image: 'clip-light', says: '“Which brings us back to slide nine.”' },
  { until: 0.9, image: 'clip-light', says: '“I’ll skip this bit. Actually, no, I won’t.”' },
  { until: 2, image: 'clip-blackhole', says: '“And this is what you’d see, falling in.”' },
];
/** Rows from the screen back to us. `who` is a place in `audience.webp`, `goes` is when they have had enough. */
export const ROWS = [
  [2, 7, 10, 0, 5, 8, 1, 9, 4, 3],
  [6, 1, 3, 9, 4, 2, 10, 5, 7],
  [5, 0, 8, 7, 1, 6, 3],
].map((row, line) => row.map((who, seat) => ({ who, goes: 0.1 + (((seat * 5 + line * 3) % 11) / 11) * 0.74, side: seat < row.length / 2 ? -1 : 1 })));

/** 0:00 to 1:12:40. */
export function clockAt(value: number): string {
  const seconds = Math.round(value * 4360);
  return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
