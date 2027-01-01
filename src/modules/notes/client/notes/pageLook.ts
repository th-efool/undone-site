import type { CSSProperties } from 'react';

const mix = (one: string, share: number, other: string) => `color-mix(in srgb, ${one} ${share}%, ${other})`;

function isDark(colour: string) {
  const hex = /^#([0-9a-f]{6})$/i.exec(colour)?.[1];
  if (!hex) return false;
  const [r, g, b] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return r * 0.3 + g * 0.59 + b * 0.11 < 128;
}

/**
 * Makes a window look like the menus of the page it opens over: their two colours, and everything mixed from them.
 * Over the library, which has no such page, windows keep the app's own colours. With `under` it also says where the
 * top bar ends, for a window that opens below it like a menu.
 */
export function pageLook(under = false): CSSProperties {
  // A page of notes carries its own colours, a board gives them to what is around it.
  const board = document.querySelector<HTMLElement>('[data-notes-workspace]:has([data-dock])');
  const page = document.querySelector<HTMLElement>('[data-note-bg]') ?? board;
  if (!page) return {};
  const of = getComputedStyle(page);
  const [bg, ink] = ['bg', 'ink'].map((name) => of.getPropertyValue(`--note-pill-${name}`).trim());
  const bar = under ? board?.querySelector('[data-dock]')?.getBoundingClientRect() : undefined;
  return {
    ...(bg && ink ? {
      '--ud-surface-bg': bg,
      '--ud-surface-ink': ink,
      '--ud-surface-muted': mix(ink, 70, bg),
      '--ud-surface-subtle': mix(ink, 7, bg),
      '--ud-surface-input-bg': mix(ink, 7, bg),
      '--ud-surface-hover': mix(ink, 12, bg),
      '--ud-surface-ring': mix(ink, 10, 'transparent'),
      '--ud-surface-divider': mix(ink, 10, 'transparent'),
      '--ud-surface-primary-bg': ink,
      '--ud-surface-primary-ink': bg,
      '--ud-surface-primary-hover': mix(ink, 88, bg),
      '--ud-surface-danger': isDark(bg) ? '#ff8b80' : '#a92a1c',
      '--ud-surface-danger-soft': mix(isDark(bg) ? '#ff8b80' : '#a92a1c', 12, 'transparent'),
      '--ud-surface-shadow': '0 14px 40px rgba(0, 0, 0, 0.22), 0 0 0 1px var(--ud-surface-ring)',
      '--ud-surface-shadow-modal': '0 14px 40px rgba(0, 0, 0, 0.22), 0 0 0 1px var(--ud-surface-ring)',
    } : {}),
    ...(bar?.width ? { '--under-top': `${bar.bottom + 8}px`, '--under-right': `${Math.max(8, window.innerWidth - bar.right)}px` } : {}),
  } as CSSProperties;
}
