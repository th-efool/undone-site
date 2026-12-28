import { z } from 'zod';

/** How things kept while watching are filed and laid out. */
export const captureSettingsSchema = z.object({
  /** When a new note starts. */
  noteFor: z.enum(['lesson', 'season', 'cohort', 'day']),
  /** What stands under one heading. */
  groupBy: z.enum(['piece', 'lesson', 'season', 'day', 'kind', 'none']),
  /** `course`: by its place in the cohort, so a lesson watched late still slides in between. `watched`: as it was watched. */
  groupOrder: z.enum(['course', 'watched']),
  itemOrder: z.enum(['video', 'saved', 'newest']),
  /** Headings side by side, or one long page. */
  direction: z.enum(['across', 'down']),
});
export type CaptureSettings = z.infer<typeof captureSettingsSchema>;

export const DEFAULT_SETTINGS: CaptureSettings = {
  noteFor: 'lesson', groupBy: 'piece', groupOrder: 'course', itemOrder: 'video', direction: 'across',
};

/** On a notebook: the cohorts that are kept in it, and how. */
export const notebookCaptureSchema = z.object({
  cohorts: z.array(z.object({ id: z.string().min(1), title: z.string() })),
  settings: captureSettingsSchema,
  /** The notebooks of cohorts started later begin with these settings. */
  forNew: z.boolean().optional(),
});
export type NotebookCapture = z.infer<typeof notebookCaptureSchema>;

/** On a note: what it collects. The settings are its own, so changing the notebook's never rearranges it by itself. */
export const noteCaptureSchema = z.object({
  keys: z.array(z.string()),
  settings: captureSettingsSchema,
  /** Lessons the person sent here by hand; this wins over `keys`. */
  lessons: z.array(z.string()).optional(),
  /** Captures taken out on purpose, so another device does not bring them back. */
  removed: z.array(z.string()).optional(),
});
export type NoteCapture = z.infer<typeof noteCaptureSchema>;

export type CaptureKind = 'picture' | 'text' | 'quote' | 'voice' | 'moment';

/** Where in which cohort. Titles are kept along, because a note must still make sense after the lesson is gone. */
export interface LessonPlace {
  cohortId: string;
  cohortTitle: string;
  seasonId?: string;
  seasonTitle?: string;
  seasonOrder: number;
  lessonId: string;
  lessonTitle: string;
  lessonOrder: number;
  chunkId: string;
  chunkTitle: string;
  chunkOrder: number;
  /** Seconds into the piece. Readings have none. */
  second?: number;
}

export interface CaptureMeta extends LessonPlace {
  id: string;
  kind: CaptureKind;
  /** When it was kept, and that day where the person was. */
  at: string;
  day: string;
  /** Length of a voice note, in seconds. */
  length?: number;
  /** Written words, so lists can show them without reading the drawing. */
  words?: string;
}

/** What the player hands over. */
export interface CaptureInput {
  place: LessonPlace;
  kind: CaptureKind;
  text?: string;
  file?: { dataUrl: string; mimeType: string; width?: number; height?: number; seconds?: number };
}

export const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`;
};

export const localDay = (at: Date) =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;

export const dayTitle = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export const lessonName = (place: LessonPlace) => `${place.seasonOrder}.${place.lessonOrder} ${place.lessonTitle}`;
