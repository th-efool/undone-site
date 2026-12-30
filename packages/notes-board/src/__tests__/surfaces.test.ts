import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTE_SURFACE,
  GRID_STYLES,
  NOTE_SURFACES,
  buildGridSvgPattern,
  contrastRatio,
  isDarkSurface,
  pickKanbanCardHue,
  pickNextNoteBackground,
  pickTileHueTone,
  surfaceTokens,
} from '../surfaces';
import { HUES as TILE_HUES } from '../NotesTiles/tile';
import { HUES as KANBAN_HUES } from '../NotesKanban/board';

describe('surfaces, grids, and contrast-smart color rules', () => {
  it('computes light/dark tokens for all 12 curated surfaces and custom hexes', () => {
    for (const s of NOTE_SURFACES) {
      const t = surfaceTokens(s.value);
      expect(t.bg).toBe(s.value);
      expect(t.dark).toBe(s.group === 'dark');
      expect(contrastRatio(t.ink, t.bg)).toBeGreaterThanOrEqual(7);
    }
    expect(isDarkSurface('#101116')).toBe(true);
    expect(isDarkSurface('#fff8ef')).toBe(false);
    expect(surfaceTokens('#abc').bg).toBe('#aabbcc');
    expect(surfaceTokens('not-a-color').bg).toBe(DEFAULT_NOTE_SURFACE);
  });

  it('builds SVG patterns for every non-blank grid style', () => {
    for (const g of GRID_STYLES) {
      const svg = buildGridSvgPattern('p1', g.id, 24, 4, 8, 'rgba(0,0,0,0.1)', 'rgba(0,0,0,0.2)');
      if (g.id === 'none') {
        expect(svg).toBe('');
      } else {
        expect(svg).toContain('<pattern id="p1"');
        expect(svg).toContain('<rect width="100%" height="100%" fill="url(#p1)"/>');
      }
    }
  });

  it('varies new note/board backgrounds without repeating until the pool is exhausted, or holds a fixed surface', () => {
    const first = pickNextNoteBackground({ pageMode: 'variety', surfacePool: 'light' }, []);
    const second = pickNextNoteBackground({ pageMode: 'variety', surfacePool: 'light' }, [first]);
    const third = pickNextNoteBackground({ pageMode: 'variety', surfacePool: 'light' }, [first, second]);
    expect(new Set([first, second, third]).size).toBe(3);

    expect(pickNextNoteBackground({ pageMode: 'fixed', fixedSurface: '#121318' }, [first])).toBe('#121318');
  });

  it('picks contrasting tile hue+tone pairs across light and dark backgrounds and honors single/by-kind/palette rules', () => {
    const recent: { hue: number; tone: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const picked = pickTileHueTone({ itemColorMode: 'smart', toneMood: 'mixed' }, '#121318', 'text', recent, TILE_HUES);
      expect(contrastRatio(TILE_HUES[picked.hue][picked.tone], '#121318')).toBeGreaterThanOrEqual(1.18);
      if (recent.length) {
        expect(picked.hue).not.toBe(recent.at(-1)!.hue);
      }
      recent.push(picked);
    }

    expect(pickTileHueTone({ itemColorMode: 'single', singleHue: 3, singleTone: 0 }, '#d3e2e1', 'text', [], TILE_HUES)).toEqual({ hue: 3, tone: 0 });
    expect(pickTileHueTone({ itemColorMode: 'by-kind', toneMood: 'pastel' }, '#d3e2e1', 'board', [], TILE_HUES)).toEqual({ hue: 3, tone: 2 });

    const pal = pickTileHueTone({ itemColorMode: 'palette', paletteHues: [1, 4], toneMood: 'vivid' }, '#121318', 'text', [], TILE_HUES);
    expect([1, 4]).toContain(pal.hue);
    expect(pal.tone).toBe(1);
  });

  it('picks contrasting kanban card hues and supports paper-white single mode', () => {
    const paleMap = {
      teal: KANBAN_HUES.teal.pale,
      amber: KANBAN_HUES.amber.pale,
      plum: KANBAN_HUES.plum.pale,
      blue: KANBAN_HUES.blue.pale,
      red: KANBAN_HUES.red.pale,
      grey: KANBAN_HUES.grey.pale,
    };
    expect(pickKanbanCardHue({ itemColorMode: 'single', singleCardHue: 'paper' }, '#121318', 'blue', [], paleMap)).toBeUndefined();
    expect(pickKanbanCardHue({ itemColorMode: 'by-kind' }, '#d3e2e1', 'plum', [], paleMap)).toBe('plum');
    const c1 = pickKanbanCardHue({ itemColorMode: 'smart' }, '#141b26', 'blue', [], paleMap);
    const c2 = pickKanbanCardHue({ itemColorMode: 'smart' }, '#141b26', 'blue', [c1!], paleMap);
    expect(c1).toBeDefined();
    expect(c2).toBeDefined();
    expect(c2).not.toBe(c1);
  });
});
