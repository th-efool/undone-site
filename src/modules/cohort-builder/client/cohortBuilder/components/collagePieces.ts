// Individually generated scrapbook pieces (public/images/creation/pieces), laid out per screen.
export type Piece = { n: string; side: 'l' | 'r'; x: number; y: number; w: number; r: number };
const SPAIN: Record<string, Piece[]> = {
  rec: [
    { n: 'sp-madrid-photo', side: 'l', x: 14, y: 9, w: 150, r: -5 },
    { n: 'g-blue-star', side: 'l', x: 120, y: 6, w: 48, r: 0 },
    { n: 'sp-sevilla-tower', side: 'l', x: 6, y: 44, w: 140, r: 4 },
    { n: 'sp-tiles', side: 'l', x: 0, y: 78, w: 120, r: -3 },
    { n: 'g-olive-sprig', side: 'l', x: 80, y: 74, w: 90, r: 12 },
    { n: 'sp-note-idiomas', side: 'r', x: 18, y: 10, w: 130, r: 5 },
    { n: 'g-tape-blue', side: 'r', x: 50, y: 8, w: 70, r: -20 },
    { n: 'sp-andalucia-village', side: 'r', x: 8, y: 48, w: 150, r: -4 },
    { n: 'sp-stamp', side: 'r', x: 70, y: 82, w: 70, r: 8 },
  ],
  build: [
    { n: 'g-blue-star', side: 'l', x: 20, y: 6, w: 50, r: 10 },
    { n: 'sp-sevilla-tower', side: 'l', x: 10, y: 16, w: 150, r: -3 },
    { n: 'sp-note-mas-espanol', side: 'l', x: 20, y: 56, w: 120, r: 4 },
    { n: 'sp-tiles', side: 'l', x: 0, y: 76, w: 130, r: -2 },
    { n: 'sp-orange-branch', side: 'r', x: 18, y: 6, w: 130, r: 6 },
    { n: 'sp-ticket', side: 'r', x: 6, y: 38, w: 150, r: -6 },
    { n: 'sp-flamenco', side: 'r', x: 20, y: 60, w: 130, r: 3 },
  ],
  review: [
    { n: 'sp-madrid-photo', side: 'l', x: 14, y: 8, w: 140, r: -4 },
    { n: 'g-tape-blue', side: 'l', x: 60, y: 6, w: 70, r: 15 },
    { n: 'g-olive-sprig', side: 'l', x: 10, y: 46, w: 110, r: -8 },
    { n: 'g-note-curious', side: 'l', x: 20, y: 70, w: 120, r: 5 },
    { n: 'g-blue-star', side: 'r', x: 30, y: 6, w: 56, r: 0 },
    { n: 'sp-map', side: 'r', x: 6, y: 18, w: 150, r: 4 },
    { n: 'sp-plaza-espana', side: 'r', x: 12, y: 58, w: 140, r: -5 },
  ],
  live: [
    { n: 'sp-sevilla-tower', side: 'l', x: 10, y: 8, w: 140, r: -4 },
    { n: 'sp-orange-branch', side: 'l', x: 20, y: 46, w: 110, r: 8 },
    { n: 'sp-tiles', side: 'l', x: 0, y: 72, w: 120, r: -3 },
    { n: 'sp-stamp', side: 'l', x: 90, y: 80, w: 64, r: 10 },
    { n: 'sp-note-idiomas', side: 'r', x: 20, y: 8, w: 130, r: 5 },
    { n: 'sp-plaza-espana', side: 'r', x: 6, y: 44, w: 150, r: -4 },
    { n: 'g-tape-mustard', side: 'r', x: 40, y: 82, w: 90, r: -12 },
  ],
};
const GENERIC: Piece[] = [
  { n: 'g-polaroid-books', side: 'l', x: 14, y: 10, w: 140, r: -5 },
  { n: 'g-tape-blue', side: 'l', x: 60, y: 8, w: 70, r: 14 },
  { n: 'g-note-curious', side: 'l', x: 20, y: 46, w: 120, r: 4 },
  { n: 'g-olive-sprig', side: 'l', x: 10, y: 72, w: 110, r: -10 },
  { n: 'g-blue-star', side: 'r', x: 40, y: 6, w: 52, r: 0 },
  { n: 'g-compass', side: 'r', x: 14, y: 18, w: 120, r: 6 },
  { n: 'g-graph-paper', side: 'r', x: 6, y: 48, w: 140, r: -4 },
  { n: 'g-envelope', side: 'r', x: 30, y: 74, w: 110, r: 7 },
  { n: 'g-pencil', side: 'r', x: 10, y: 88, w: 120, r: -30 },
];
export function piecesFor(screen: string, travel: boolean): Piece[] {
  return travel ? (SPAIN[screen] ?? SPAIN.rec) : GENERIC;
}

/** Reference side art for travel/language topics: band widths in the 1536px-wide reference frame. */
export const REF_ART_BANDS: Record<string, { l: number; r: number }> = {
  rec: { l: 236, r: 196 },
  build: { l: 190, r: 150 },
  review: { l: 200, r: 100 },
  live: { l: 300, r: 230 },
  ready: { l: 262, r: 286 },
  ask: { l: 165, r: 74 },
  sources: { l: 210, r: 210 },
  search: { l: 238, r: 228 },
  // Topic sets: one strip pair for every screen of a non-travel cohort.
  'topic-studio': { l: 248, r: 271 },
  'topic-learn': { l: 281, r: 287 },
  // Spare sets, cut from generated edge-only pages, ready for future screens.
  'spare-market': { l: 280, r: 259 },
  'spare-flamenco': { l: 256, r: 226 },
  'spare-coast': { l: 300, r: 271 },
  'spare-alhambra': { l: 277, r: 292 },
  'spare-tapas': { l: 279, r: 234 },
  'spare-train': { l: 302, r: 302 },
  'spare-study': { l: 286, r: 278 },
};
