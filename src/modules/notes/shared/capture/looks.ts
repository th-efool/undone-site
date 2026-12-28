import { DEFAULT_SETTINGS, type CaptureSettings } from './contracts';

export interface NamedLook {
  name: string;
  hint: string;
  settings: CaptureSettings;
}

export const CUSTOM_LOOK = {
  name: 'My own way',
  hint: 'Choose every detail',
} as const;

export const NAMED_LOOKS: readonly NamedLook[] = [
  {
    name: 'A note for each lesson',
    hint: 'A heading for every part of it',
    settings: DEFAULT_SETTINGS,
  },
  {
    name: 'One note for the whole cohort',
    hint: 'A heading for every lesson',
    settings: { noteFor: 'cohort', groupBy: 'lesson', groupOrder: 'course', itemOrder: 'video', direction: 'across' },
  },
  {
    name: 'Like a diary',
    hint: 'A note for each day, in the order you watched',
    settings: { noteFor: 'day', groupBy: 'lesson', groupOrder: 'watched', itemOrder: 'saved', direction: 'down' },
  },
  {
    name: 'Pictures, writing and voice apart',
    hint: 'One note, the same kind together',
    settings: { noteFor: 'cohort', groupBy: 'kind', groupOrder: 'course', itemOrder: 'video', direction: 'across' },
  },
];

export const ignoresGroupOrder = (groupBy: CaptureSettings['groupBy']) =>
  groupBy === 'none' || groupBy === 'kind' || groupBy === 'day';

export function sameLook(a: CaptureSettings, b: CaptureSettings): boolean {
  return (
    a.noteFor === b.noteFor &&
    a.groupBy === b.groupBy &&
    (ignoresGroupOrder(a.groupBy) || a.groupOrder === b.groupOrder) &&
    a.itemOrder === b.itemOrder &&
    a.direction === b.direction
  );
}

export function lookIndex(settings: CaptureSettings = DEFAULT_SETTINGS): number {
  const found = NAMED_LOOKS.findIndex((one) => sameLook(settings, one.settings));
  return found === -1 ? NAMED_LOOKS.length : found;
}

export function lookOf(settings: CaptureSettings = DEFAULT_SETTINGS): string {
  return NAMED_LOOKS[lookIndex(settings)]?.name ?? CUSTOM_LOOK.name;
}
