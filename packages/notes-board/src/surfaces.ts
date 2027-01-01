/**
 * Shared surface palette, WCAG luminance adaptation, multi-style zoomable grids,
 * and per-notebook contrast-smart color / randomness rules for NotesTiles & NotesKanban.
 */

export type SurfaceGroup = 'light' | 'dark';

export interface NoteSurface {
  id: string;
  label: string;
  value: string;
  group: SurfaceGroup;
}

export const NOTE_SURFACES: readonly NoteSurface[] = [
  { id: 'mist', label: 'Mist', value: '#d3e2e1', group: 'light' },
  { id: 'oat', label: 'Warm Oat', value: '#efe6da', group: 'light' },
  { id: 'cream', label: 'Cream', value: '#faf6ef', group: 'light' },
  { id: 'butter', label: 'Sunlit', value: '#f5ebd0', group: 'light' },
  { id: 'blush', label: 'Blush', value: '#f3dfe3', group: 'light' },
  { id: 'lilac', label: 'Lilac', value: '#dcd6e6', group: 'light' },
  { id: 'dusk', label: 'Dusk Sky', value: '#c9d6e4', group: 'light' },
  { id: 'matcha', label: 'Matcha', value: '#dce8d6', group: 'light' },
  { id: 'obsidian', label: 'Obsidian', value: '#121318', group: 'dark' },
  { id: 'espresso', label: 'Espresso', value: '#1c1618', group: 'dark' },
  { id: 'midnight', label: 'Midnight', value: '#141b26', group: 'dark' },
  { id: 'plum-night', label: 'Plum Night', value: '#1f1522', group: 'dark' },
] as const;

/** Deep, vivid and pastel of each colour a note can have: red, amber, teal, plum, blue. */
export const TILE_HUES = [
  ['#A92A1C', '#F0826C', '#F7C3B5'], ['#98490A', '#F2A02E', '#FBDDA6'], ['#17646B', '#4FAFAA', '#B5DEDA'],
  ['#4A1636', '#8E2A4F', '#E9BCCB'], ['#23527A', '#6FA9CF', '#C6DFEF'],
] as const;

export const DEFAULT_NOTE_SURFACE = '#d3e2e1';

export type GridStyleId =
  | 'none'
  | 'dots'
  | 'graph'
  | 'engineering'
  | 'ruled'
  | 'isometric'
  | 'cross';

export interface GridStyleOption {
  id: GridStyleId;
  label: string;
  coreMode: 'none' | 'dots' | 'lines';
}

export const GRID_STYLES: readonly GridStyleOption[] = [
  { id: 'none', label: 'Blank', coreMode: 'none' },
  { id: 'dots', label: 'Dots', coreMode: 'dots' },
  { id: 'graph', label: 'Graph', coreMode: 'lines' },
  { id: 'engineering', label: 'Eng', coreMode: 'lines' },
  { id: 'ruled', label: 'Ruled', coreMode: 'lines' },
  { id: 'isometric', label: 'Iso', coreMode: 'lines' },
  { id: 'cross', label: 'Cross', coreMode: 'lines' },
] as const;

export const GRID_SIZES = [
  { size: 16, label: 'S' },
  { size: 24, label: 'M' },
  { size: 40, label: 'L' },
] as const;

export type PageSurfaceMode = 'variety' | 'fixed';
export type SurfacePool = 'light' | 'dark' | 'all';
export type ItemColorMode = 'smart' | 'single' | 'by-kind' | 'palette';
export type ToneMood = 'mixed' | 'pastel' | 'vivid' | 'deep';
export type CardHueName = 'teal' | 'amber' | 'plum' | 'blue' | 'red' | 'grey';

export interface NotebookStyleRules {
  /** Whether new notes/boards vary backgrounds or use one fixed surface. */
  pageMode?: PageSurfaceMode;
  /** Fixed surface hex when `pageMode === 'fixed'`. */
  fixedSurface?: string;
  /** Which surface pool `variety` picks from, or explicit hex list in `surfacePoolHexes`. */
  surfacePool?: SurfacePool;
  surfacePoolHexes?: string[];
  /** Default grid style & spacing for new notes/boards in this notebook. */
  defaultGrid?: GridStyleId;
  defaultGridSize?: number;
  /** How new tiles & kanban cards get their color. */
  itemColorMode?: ItemColorMode;
  /** Tone mood for tile hues (`mixed | pastel | vivid | deep`). */
  toneMood?: ToneMood;
  /** Fixed tile hue (0..4) & tone (0..2) when `itemColorMode === 'single'`. */
  singleHue?: number;
  singleTone?: number;
  /** Fixed kanban card hue (`'paper'` or Hue name) when `itemColorMode === 'single'`. */
  singleCardHue?: CardHueName | 'paper';
  /** Allowed tile hue indices (0..4) when `itemColorMode === 'palette'`. */
  paletteHues?: number[];
  /** Allowed kanban card hues when `itemColorMode === 'palette'`. */
  paletteCardHues?: CardHueName[];
}

export const DEFAULT_NOTEBOOK_STYLE_RULES: Required<
  Pick<
    NotebookStyleRules,
    'pageMode' | 'fixedSurface' | 'surfacePool' | 'defaultGrid' | 'defaultGridSize' | 'itemColorMode' | 'toneMood' | 'singleHue' | 'singleTone' | 'singleCardHue'
  >
> = {
  pageMode: 'variety',
  fixedSurface: DEFAULT_NOTE_SURFACE,
  surfacePool: 'light',
  defaultGrid: 'none',
  defaultGridSize: 24,
  itemColorMode: 'smart',
  toneMood: 'mixed',
  singleHue: 2,
  singleTone: 2,
  singleCardHue: 'paper',
};

export function normalizeHex(raw: string | undefined | null, fallback = DEFAULT_NOTE_SURFACE): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function rgbChannels(hex: string): [number, number, number] {
  const n = normalizeHex(hex);
  return [parseInt(n.slice(1, 3), 16), parseInt(n.slice(3, 5), 16), parseInt(n.slice(5, 7), 16)];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = rgbChannels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => x - y);
  return (l2 + 0.05) / (l1 + 0.05);
}

export function isDarkSurface(hex: string): boolean {
  return relativeLuminance(hex) < 0.24;
}

export interface SurfaceTokens {
  bg: string;
  dark: boolean;
  ink: string;
  muted: string;
  soft: string;
  softStrong: string;
  line: string;
  pillBg: string;
  pillInk: string;
  pillShadow: string;
  danger: string;
  grid: string;
  gridMajor: string;
}

export function surfaceTokens(rawHex: string | undefined | null): SurfaceTokens {
  const bg = normalizeHex(rawHex, DEFAULT_NOTE_SURFACE);
  const dark = isDarkSurface(bg);
  if (dark) {
    return {
      bg,
      dark: true,
      ink: '#f5f1ea',
      muted: 'rgba(245, 241, 234, 0.68)',
      soft: 'rgba(245, 241, 234, 0.09)',
      softStrong: 'rgba(245, 241, 234, 0.16)',
      line: 'rgba(245, 241, 234, 0.16)',
      pillBg: '#21222b',
      pillInk: '#f5f1ea',
      pillShadow: '0 6px 20px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(245, 241, 234, 0.10)',
      danger: '#ff8b80',
      grid: 'rgba(245, 241, 234, 0.11)',
      gridMajor: 'rgba(245, 241, 234, 0.22)',
    };
  }
  return {
    bg,
    dark: false,
    ink: '#241326',
    muted: 'rgba(36, 19, 38, 0.66)',
    soft: 'rgba(36, 19, 38, 0.07)',
    softStrong: 'rgba(36, 19, 38, 0.13)',
    line: 'rgba(36, 19, 38, 0.15)',
    pillBg: '#ffffff',
    pillInk: '#241326',
    pillShadow: '0 6px 20px rgba(36, 19, 38, 0.10), 0 0 0 1px rgba(36, 19, 38, 0.07)',
    danger: '#a92a1c',
    grid: 'rgba(36, 19, 38, 0.10)',
    gridMajor: 'rgba(36, 19, 38, 0.20)',
  };
}

export function toCoreGridMode(style: GridStyleId): 'none' | 'dots' | 'lines' {
  if (style === 'none') return 'none';
  if (style === 'dots') return 'dots';
  return 'lines';
}

export function buildGridSvgPattern(
  patternId: string,
  style: GridStyleId,
  step: number,
  offsetX: number,
  offsetY: number,
  stroke: string,
  majorStroke: string,
): string {
  if (style === 'none' || step <= 0) return '';
  let width = step;
  let height = step;
  let body = '';

  if (style === 'dots') {
    const r = Math.max(0.95, Math.min(1.8, step / 18));
    body = `<circle cx="${(step / 2).toFixed(2)}" cy="${(step / 2).toFixed(2)}" r="${r.toFixed(2)}" fill="${majorStroke}"/>`;
  } else if (style === 'graph') {
    body = `<path d="M ${step} 0 L 0 0 0 ${step}" fill="none" stroke="${stroke}" stroke-width="1"/>`;
  } else if (style === 'engineering') {
    const sub = step / 4;
    const lines = [1, 2, 3]
      .map((i) => {
        const p = (sub * i).toFixed(2);
        return `<path d="M ${p} 0 V ${step} M 0 ${p} H ${step}" fill="none" stroke="${stroke}" stroke-width="0.65" opacity="0.65"/>`;
      })
      .join('');
    body = `${lines}<path d="M ${step} 0 L 0 0 0 ${step}" fill="none" stroke="${majorStroke}" stroke-width="1.1"/>`;
  } else if (style === 'ruled') {
    body = `<path d="M 0 ${step} H ${step}" fill="none" stroke="${majorStroke}" stroke-width="1"/>`;
  } else if (style === 'isometric') {
    const h = +(step * Math.sqrt(3)).toFixed(2);
    height = h;
    const halfW = (step / 2).toFixed(2);
    const halfH = (h / 2).toFixed(2);
    body =
      `<path d="M 0 ${halfH} L ${halfW} 0 L ${step} ${halfH} L ${halfW} ${h} Z" fill="none" stroke="${stroke}" stroke-width="0.9"/>` +
      `<path d="M 0 0 H ${step} M 0 ${halfH} H ${step}" fill="none" stroke="${stroke}" stroke-width="0.65" opacity="0.6"/>`;
  } else if (style === 'cross') {
    const c = (step / 2).toFixed(2);
    const arm = Math.max(2.5, Math.min(5, step * 0.16));
    const cNum = step / 2;
    body = `<path d="M ${(cNum - arm).toFixed(2)} ${c} H ${(cNum + arm).toFixed(2)} M ${c} ${(cNum - arm).toFixed(2)} V ${(cNum + arm).toFixed(2)}" fill="none" stroke="${majorStroke}" stroke-width="1.1" stroke-linecap="round"/>`;
  }

  return `<defs><pattern id="${patternId}" width="${width.toFixed(2)}" height="${height.toFixed(2)}" patternUnits="userSpaceOnUse" x="${offsetX.toFixed(2)}" y="${offsetY.toFixed(2)}">${body}</pattern></defs><rect width="100%" height="100%" fill="url(#${patternId})"/>`;
}

/** Picks the next background surface for a newly created Note or Kanban Board in a notebook. */
export function pickNextNoteBackground(
  rules: NotebookStyleRules | undefined,
  existingBackgrounds: readonly (string | undefined)[],
): string {
  const mode = rules?.pageMode ?? DEFAULT_NOTEBOOK_STYLE_RULES.pageMode;
  if (mode === 'fixed') {
    return normalizeHex(rules?.fixedSurface, DEFAULT_NOTE_SURFACE);
  }
  const explicit = rules?.surfacePoolHexes?.map((h) => normalizeHex(h)).filter(Boolean);
  let pool =
    explicit && explicit.length > 0
      ? explicit
      : NOTE_SURFACES.filter((s) => {
          const wanted = rules?.surfacePool ?? DEFAULT_NOTEBOOK_STYLE_RULES.surfacePool;
          return wanted === 'all' || s.group === wanted;
        }).map((s) => s.value);
  if (!pool.length) pool = [DEFAULT_NOTE_SURFACE];

  const recent = existingBackgrounds
    .filter((b): b is string => Boolean(b))
    .slice(-Math.max(1, pool.length - 1))
    .map((b) => normalizeHex(b));

  const fresh = pool.filter((hex) => !recent.includes(hex));
  if (fresh.length > 0) {
    // Deterministic-yet-varied pick based on existing note count so tests & multi-note creation cycle smoothly
    return fresh[existingBackgrounds.length % fresh.length];
  }
  const lastHex = recent.at(-1);
  const withoutLast = pool.filter((hex) => hex !== lastHex);
  const candidates = withoutLast.length > 0 ? withoutLast : pool;
  return candidates[existingBackgrounds.length % candidates.length];
}

const TILE_KIND_HUE: Record<string, number> = {
  text: 2, // Teal
  tasks: 1, // Amber
  board: 3, // Plum
  table: 4, // Blue
  plot: 0, // Red
  link: 4, // Blue
  image: 1, // Amber
  file: 3, // Plum
  draw: 0, // Red
};

function allowedTonesFor(mood: ToneMood, pageDark: boolean): number[] {
  if (mood === 'deep') return [0];
  if (mood === 'vivid') return [1];
  if (mood === 'pastel') return [2];
  // Mixed: on dark surfaces prioritize Deep (0) and Vivid (1) + crisp Pastel (2); on light prioritize Pastel (2) & Vivid (1) + Deep (0) accents
  return pageDark ? [1, 0, 2] : [2, 1, 0];
}

/** Picks a contrasting `(hue, tone)` for a new tile on a note page. */
export function pickTileHueTone(
  rules: NotebookStyleRules | undefined,
  pageBg: string,
  kind: string,
  recent: readonly { hue: number; tone: number }[],
  tileHues: readonly (readonly [string, string, string])[],
): { hue: number; tone: number } {
  const mode = rules?.itemColorMode ?? DEFAULT_NOTEBOOK_STYLE_RULES.itemColorMode;
  const mood = rules?.toneMood ?? DEFAULT_NOTEBOOK_STYLE_RULES.toneMood;
  const pageDark = isDarkSurface(pageBg);
  const maxHue = Math.max(0, tileHues.length - 1);

  if (mode === 'single') {
    const hue = Math.min(maxHue, Math.max(0, Math.round(rules?.singleHue ?? DEFAULT_NOTEBOOK_STYLE_RULES.singleHue)));
    const tone = Math.min(2, Math.max(0, Math.round(rules?.singleTone ?? DEFAULT_NOTEBOOK_STYLE_RULES.singleTone)));
    return { hue, tone };
  }

  const tones = allowedTonesFor(mood, pageDark);
  if (mode === 'by-kind') {
    const hue = (TILE_KIND_HUE[kind] ?? 2) % tileHues.length;
    const tone = tones[0] ?? 1;
    return { hue, tone };
  }

  const hues =
    mode === 'palette' && rules?.paletteHues?.length
      ? rules.paletteHues.filter((h) => h >= 0 && h < tileHues.length)
      : tileHues.map((_, i) => i);
  const activeHues = hues.length ? hues : tileHues.map((_, i) => i);

  const candidates: Array<{ hue: number; tone: number; score: number }> = [];
  const lastHues = recent.slice(-2).map((r) => r.hue);

  for (const hue of activeHues) {
    for (const tone of tones) {
      const fill = tileHues[hue][tone];
      const cr = contrastRatio(fill, pageBg);
      if (cr < 1.18) continue; // Avoid blending into the page surface
      let score = Math.min(cr, 4.5);
      if (lastHues.includes(hue)) score -= 2.5;
      if (recent.at(-1)?.hue === hue && recent.at(-1)?.tone === tone) score -= 4;
      // Prefer the primary tone of the mood
      if (tone === tones[0]) score += 0.6;
      candidates.push({ hue, tone, score });
    }
  }

  if (!candidates.length) {
    return { hue: activeHues[recent.length % activeHues.length] ?? 0, tone: tones[0] ?? 1 };
  }

  candidates.sort((a, b) => b.score - a.score);
  const topScore = candidates[0].score;
  const nearTop = candidates.filter((c) => c.score >= topScore - 0.65);
  const pick = nearTop[recent.length % nearTop.length];
  return { hue: pick.hue, tone: pick.tone };
}

const ALL_CARD_HUES: readonly CardHueName[] = ['blue', 'amber', 'teal', 'plum', 'red'];

/** Picks an optional pastel tint hue for a newly created Kanban card (`undefined` = white paper). */
export function pickKanbanCardHue(
  rules: NotebookStyleRules | undefined,
  pageBg: string,
  columnHue: CardHueName,
  recentHues: readonly (CardHueName | 'paper')[],
  cardPaleHex: Readonly<Record<CardHueName, string>>,
): CardHueName | undefined {
  const mode = rules?.itemColorMode ?? DEFAULT_NOTEBOOK_STYLE_RULES.itemColorMode;
  if (mode === 'single') {
    const choice = rules?.singleCardHue ?? DEFAULT_NOTEBOOK_STYLE_RULES.singleCardHue;
    return choice === 'paper' ? undefined : choice;
  }
  if (mode === 'by-kind') {
    return columnHue === 'grey' ? undefined : columnHue;
  }
  const pool =
    mode === 'palette' && rules?.paletteCardHues?.length
      ? rules.paletteCardHues
      : ALL_CARD_HUES;
  const last = recentHues.slice(-2);
  const scored = pool
    .map((h) => {
      const cr = contrastRatio(cardPaleHex[h] ?? '#ffffff', pageBg);
      let score = Math.min(cr, 3.0);
      if (last.includes(h)) score -= 2.0;
      if (h === columnHue) score += 0.35;
      return { h, score };
    })
    .sort((a, b) => b.score - a.score);
  return scored[recentHues.length % Math.min(3, scored.length)]?.h;
}
