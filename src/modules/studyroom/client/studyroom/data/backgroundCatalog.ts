import type { AmbientPresetId, BackgroundId, BackgroundOption } from '../types';

/** Licensed pictures: the name of whoever drew them stays under the scene picker. */
const REVOY = { by: 'David Revoy', licence: 'CC BY 4.0', href: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://www.peppercarrot.com' };

/**
 * Wallpapers. Files are named after the scene id because the server builds thumbnail paths that way.
 * `focalNarrow` is the crop on phones, which show under half the width. `extraScrim` darkens the bright ones.
 */
/** Drawn for the tiles: a quiet middle and empty sides, each by day and in the evening. */
export const ROOM_SCENES: readonly BackgroundOption[] = ([
  ['lake', 'Lake', '#d3e2e1', '#2f6b70'],
  ['harbour', 'Lighthouse', '#cbe0dd', '#336873'],
  ['town', 'Old town', '#cfd9df', '#213d57'],
  ['cabin', 'Snow cabin', '#e6edee', '#28495f'],
  ['hill', 'Observatory', '#d8d8e6', '#12253f'],
] as const).flatMap(([place, label, day, dusk]) => ([['day', label, day], ['dusk', `${label}, evening`, dusk]] as const).map(([tone, name, colour]) => (
  { id: `${place}-${tone}` as const, label: name, image: `/images/studyrooms/scenes/${place}-${tone}.webp`, gradient: colour, focal: '50% 60%', focalNarrow: '50% 60%', extraScrim: 0, tone }
)));

export const SCENE_BACKGROUNDS: readonly BackgroundOption[] = [
  ...ROOM_SCENES,
  { id: 'lake-night', label: 'Lake, night', image: '/images/studyrooms/scenes/lake-night.webp', gradient: '#101c3c', focal: '66% 60%', extraScrim: 0, tone: 'dusk' },
  { id: 'lake-lodge', label: 'Lake lodge', image: '/images/studyrooms/scenes/lake-lodge.webp', gradient: '#0d1118', focal: '50% 60%', focalNarrow: '50% 60%', extraScrim: 0, credit: REVOY },
  { id: 'night-sky', label: 'Starry cottage', image: '/images/studyrooms/scenes/night-sky.webp', gradient: '#0d1118', focal: '50% 60%', focalNarrow: '56% 60%', extraScrim: 0, credit: REVOY },
  { id: 'cozy-fireplace', label: 'Snow cabin', image: '/images/studyrooms/scenes/cozy-fireplace.webp', gradient: '#0d1118', focal: '50% 60%', focalNarrow: '50% 60%', extraScrim: 0, credit: REVOY },
  { id: 'lantern-bridge', label: 'Lantern bridge', image: '/images/studyrooms/scenes/lantern-bridge.webp', gradient: '#0d1118', focal: '50% 50%', focalNarrow: '60% 50%', extraScrim: 0, credit: REVOY },
  { id: 'forest', label: 'Pine forest', image: '/images/studyrooms/scenes/forest.webp', gradient: '#0d1118', focal: '50% 60%', focalNarrow: '36% 60%', extraScrim: 0.08 },
  { id: 'seaside', label: 'Harbour', image: '/images/studyrooms/scenes/seaside.webp', gradient: '#0d1118', focal: '50% 70%', focalNarrow: '30% 70%', extraScrim: 0.12, credit: REVOY },
  { id: 'rainy-window', label: 'Rainy town', image: '/images/studyrooms/scenes/rainy-window.webp', gradient: '#0d1118', focal: '50% 60%', focalNarrow: '60% 60%', extraScrim: 0.12, credit: { ...REVOY, cropped: true } },
  { id: 'sunset-isle', label: 'Sunset isle', image: '/images/studyrooms/scenes/sunset-isle.webp', gradient: '#0d1118', focal: '50% 50%', focalNarrow: '70% 50%', extraScrim: 0.06, credit: REVOY },
  { id: 'blue-mountain', label: 'Blue mountain', image: '/images/studyrooms/scenes/blue-mountain.webp', gradient: '#0d1118', focal: '50% 60%', focalNarrow: '62% 60%', extraScrim: 0.14, credit: REVOY },
  { id: 'aqueduct', label: 'Aqueduct', image: '/images/studyrooms/scenes/aqueduct.webp', gradient: '#0d1118', focal: '50% 50%', focalNarrow: '50% 50%', extraScrim: 0.14, credit: REVOY },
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
  'harbour-day': 'ocean-waves',
  'harbour-dusk': 'ocean-waves',
  'town-day': 'rain',
  'town-dusk': 'rain',
  'cabin-day': 'fireplace',
  'cabin-dusk': 'fireplace',
  'hill-dusk': 'wind',
  'cozy-fireplace': 'fireplace',
  'rainy-window': 'rain',
  seaside: 'ocean-waves',
  forest: 'forest',
  'night-sky': 'wind',
};

/** A place looks like the time of day it is where I am. */
export function sceneNow(place: string, hour = new Date().getHours()): BackgroundId {
  return `${place}-${hour >= 7 && hour < 18 ? 'day' : 'dusk'}` as BackgroundId;
}

export function getBackground(id: string): BackgroundOption {
  return BACKGROUND_OPTIONS.find((bg) => bg.id === id) ?? SOLID_BACKGROUNDS[0];
}
