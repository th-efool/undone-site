/** How somebody likes their notes, on this device. Few, and each one is what most people want already. */
export interface Settings {
  /** The page: `mist`, `paper`, `white` or `slate`. Dark follows its own switch. */
  page: 'mist' | 'paper' | 'white' | 'slate';
  theme: 'light' | 'dark' | 'app';
  text: number;
  spacing: 'normal' | 'open';
  letters: 'normal' | 'wide';
  /** Turns Markdown into style while typing. */
  markdown: boolean;
  signs: boolean;
  spelling: boolean;
  /** Ticked tasks go under the others. */
  sink: boolean;
  join: boolean;
  guides: boolean;
  hover: boolean;
  wheel: 'move' | 'zoom';
  still: boolean;
  bothWays: boolean;
  typeAnswer: boolean;
  aDay: number;
}
export const USUAL: Settings = {
  page: 'mist', theme: 'light', text: 1, spacing: 'normal', letters: 'normal', markdown: true, signs: true, spelling: true, sink: false,
  join: true, guides: true, hover: true, wheel: 'move', still: false, bothWays: false, typeAnswer: false, aDay: 30,
};
const KEY = 'undone_notes_settings';

export function readSettings(): Settings {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const fits = Object.entries(USUAL).filter(([key, usual]) => typeof kept[key] === typeof usual).map(([key]) => [key, kept[key]]);
    const all = { ...USUAL, ...Object.fromEntries(fits) } as Settings;
    all.text = Math.min(1.5, Math.max(0.8, all.text || 1));
    all.aDay = Math.min(500, Math.max(5, Math.round(all.aDay) || USUAL.aDay));
    return all;
  } catch {
    return { ...USUAL };
  }
}
export function keepSettings(settings: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch { /* Private windows may refuse: it then holds until the page is closed. */ }
}
