import type { AmbientPresetId, BackgroundId, BackgroundOption } from '../types';

/**
 * Engraved scenes. The upper middle of every plate is empty so the clock stays readable; the subject
 * sits in the lower third. Files are named after the scene id because the server builds thumbnail paths that way.
 * `focalNarrow` is the horizontal crop on phones, which show under half the width.
 */
export const SCENE_BACKGROUNDS: readonly BackgroundOption[] = [
  { id: 'library', label: 'Library', image: '/images/studyrooms/scenes/library.webp', gradient: '#08090c', focal: '50% 100%', focalNarrow: '37% 100%', extraScrim: 0 },
  { id: 'cozy-fireplace', label: 'Fireplace', image: '/images/studyrooms/scenes/cozy-fireplace.webp', gradient: '#08090c', focal: '50% 100%', focalNarrow: '46% 100%', extraScrim: 0 },
  { id: 'night-sky', label: 'Night sky', image: '/images/studyrooms/scenes/night-sky.webp', gradient: '#08090c', focal: '50% 100%', focalNarrow: '58% 100%', extraScrim: 0 },
  { id: 'rainy-window', label: 'Rainy window', image: '/images/studyrooms/scenes/rainy-window.webp', gradient: '#08090c', focal: '50% 100%', focalNarrow: '38% 100%', extraScrim: 0 },
  { id: 'quiet-cafe', label: 'Café', image: '/images/studyrooms/scenes/quiet-cafe.webp', gradient: '#08090c', focal: '50% 100%', focalNarrow: '50% 100%', extraScrim: 0 },
  { id: 'seaside', label: 'Seaside', image: '/images/studyrooms/scenes/seaside.webp', gradient: '#08090c', focal: '50% 100%', focalNarrow: '50% 100%', extraScrim: 0 },
  { id: 'forest', label: 'Forest', image: '/images/studyrooms/scenes/forest.webp', gradient: '#08090c', focal: '50% 100%', focalNarrow: '82% 100%', extraScrim: 0 },
];

export const SOLID_BACKGROUNDS: readonly BackgroundOption[] = [
  { id: 'minimal-workspace', label: 'Charcoal', image: null, gradient: '#17171a', focal: 'center', extraScrim: 0 },
  { id: 'solid-midnight', label: 'Midnight', image: null, gradient: '#0b1234', focal: 'center', extraScrim: 0 },
  { id: 'solid-forest', label: 'Moss', image: null, gradient: '#1a211b', focal: 'center', extraScrim: 0 },
  { id: 'solid-plum', label: 'Fig', image: null, gradient: '#241a1e', focal: 'center', extraScrim: 0 },
  { id: 'solid-clay', label: 'Clay', image: null, gradient: '#2c1f19', focal: 'center', extraScrim: 0 },
  { id: 'solid-slate', label: 'Stone', image: null, gradient: '#26251f', focal: 'center', extraScrim: 0 },
];

export const BACKGROUND_OPTIONS: readonly BackgroundOption[] = [...SCENE_BACKGROUNDS, ...SOLID_BACKGROUNDS];

/** The sound a new room starts with. Anyone who may change the room can pick another. */
export const SCENE_SOUNDS: Partial<Record<BackgroundId, AmbientPresetId>> = {
  'cozy-fireplace': 'fireplace',
  'rainy-window': 'rain',
  'quiet-cafe': 'cafe',
  seaside: 'ocean-waves',
  forest: 'forest',
  'night-sky': 'wind',
};

export function getBackground(id: string): BackgroundOption {
  return BACKGROUND_OPTIONS.find((bg) => bg.id === id) ?? SOLID_BACKGROUNDS[0];
}
