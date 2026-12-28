import { z } from 'zod';
import { VALID_CHANNEL_IDS, type ChannelId } from '@/src/modules/feed-home/shared/feed/channelPreferences';

export type FeedPresetId = 'steady' | 'deep' | 'quick' | 'custom';
export type DailyGoalMinutes = 10 | 25 | 45 | 60;
export type FormatMix = 'video_reading' | 'video_only' | 'audio_listen';
export type FeedDifficulty = 'gentle' | 'balanced' | 'rigorous';

export interface FeedPreferences {
  preset: FeedPresetId;
  activeChannel: ChannelId;
  dailyGoalMinutes: DailyGoalMinutes;
  formatMix: FormatMix;
  mixReadings: boolean;
  showWhy: boolean;
  difficulty: FeedDifficulty;
  topicWeights: Record<string, number>;
  mutedTopics: string[];
  mutedSources: string[];
}

export type HomeTab = 'active' | 'paused' | 'finished';
export type SceneStyle = 'seasonal' | 'balloon' | 'fox' | 'lighthouse' | 'rocket' | 'minimal';
export type DailyGoalPieces = 1 | 3 | 5;

export interface HomePreferences {
  showProgressHero: boolean;
  showJourneys: boolean;
  showCohorts: boolean;
  showStudyRooms: boolean;
  compactCards: boolean;
  defaultTab: HomeTab;
  sceneStyle: SceneStyle;
  dailyGoalPieces: DailyGoalPieces;
}

export type MessageAudience = 'everyone' | 'followers' | 'friends' | 'nobody';
export type NudgeFrequency = 'normal' | 'gentle' | 'off';

export interface SocialPreferences {
  messageAudience: MessageAudience;
  nudgeFrequency: NudgeFrequency;
  autoJoinPhoto: boolean;
}

export type StudyRoomRhythm = '25/5' | '50/10' | '90/15';

export interface StudyRoomPreferences {
  rhythm: StudyRoomRhythm;
  autoStartNext: boolean;
  chimeEnabled: boolean;
}

export type ReadingThemeChoice = 'dark' | 'paper' | 'light';

export interface A11yPreferences {
  reduceMotion: boolean;
  readingTheme: ReadingThemeChoice;
}

export interface QueueOverrides {
  pinnedIds: string[];
  snoozedUntil: Record<string, string>;
  skippedIds: string[];
  order: string[];
}

export interface UserPreferencesState {
  feed: FeedPreferences;
  home: HomePreferences;
  social: SocialPreferences;
  studyroom: StudyRoomPreferences;
  a11y: A11yPreferences;
  queueOverrides: QueueOverrides;
}

export type NotificationEventKey = 'nudges' | 'messages' | 'rooms' | 'streak' | 'cohort';
export interface NotificationChannelSet {
  app: boolean;
  push: boolean;
  email: boolean;
}
export type NotificationChannels = Record<NotificationEventKey, NotificationChannelSet>;
export interface QuietHours {
  enabled: boolean;
  start: string;
  end: string;
}
export type DigestCadence = 'off' | 'daily' | 'weekly';

export const DEFAULT_FEED_PREFERENCES: FeedPreferences = {
  preset: 'steady',
  activeChannel: 'spark',
  dailyGoalMinutes: 25,
  formatMix: 'video_reading',
  mixReadings: true,
  showWhy: true,
  difficulty: 'balanced',
  topicWeights: {},
  mutedTopics: [],
  mutedSources: [],
};

export const DEFAULT_HOME_PREFERENCES: HomePreferences = {
  showProgressHero: true,
  showJourneys: true,
  showCohorts: true,
  showStudyRooms: true,
  compactCards: false,
  defaultTab: 'active',
  sceneStyle: 'seasonal',
  dailyGoalPieces: 3,
};

export const DEFAULT_SOCIAL_PREFERENCES: SocialPreferences = {
  messageAudience: 'followers',
  nudgeFrequency: 'gentle',
  autoJoinPhoto: true,
};

export const DEFAULT_STUDYROOM_PREFERENCES: StudyRoomPreferences = {
  rhythm: '25/5',
  autoStartNext: true,
  chimeEnabled: true,
};

export const DEFAULT_A11Y_PREFERENCES: A11yPreferences = {
  reduceMotion: false,
  readingTheme: 'dark',
};

export const DEFAULT_QUEUE_OVERRIDES: QueueOverrides = {
  pinnedIds: [],
  snoozedUntil: {},
  skippedIds: [],
  order: [],
};

export const DEFAULT_USER_PREFERENCES: UserPreferencesState = {
  feed: DEFAULT_FEED_PREFERENCES,
  home: DEFAULT_HOME_PREFERENCES,
  social: DEFAULT_SOCIAL_PREFERENCES,
  studyroom: DEFAULT_STUDYROOM_PREFERENCES,
  a11y: DEFAULT_A11Y_PREFERENCES,
  queueOverrides: DEFAULT_QUEUE_OVERRIDES,
};

export const DEFAULT_NOTIFICATION_CHANNELS: NotificationChannels = {
  nudges: { app: true, push: true, email: false },
  messages: { app: true, push: true, email: false },
  rooms: { app: true, push: true, email: false },
  streak: { app: true, push: true, email: true },
  cohort: { app: true, push: false, email: true },
};

export const DEFAULT_QUIET_HOURS: QuietHours = {
  enabled: true,
  start: '22:00',
  end: '07:00',
};

export const FEED_PRESETS: ReadonlyArray<{
  id: Exclude<FeedPresetId, 'custom'>;
  name: string;
  hint: string;
  patch: Partial<FeedPreferences>;
}> = [
  {
    id: 'steady',
    name: 'Steady',
    hint: 'Balanced pace, sequential cohorts first',
    patch: { preset: 'steady', activeChannel: 'spark', dailyGoalMinutes: 25, formatMix: 'video_reading', mixReadings: true, difficulty: 'balanced' },
  },
  {
    id: 'deep',
    name: 'Deep dive',
    hint: 'Longer pieces, fewer topic switches',
    patch: { preset: 'deep', activeChannel: 'deep_dive', dailyGoalMinutes: 45, formatMix: 'video_reading', mixReadings: true, difficulty: 'rigorous' },
  },
  {
    id: 'quick',
    name: 'Quick sampler',
    hint: 'Short 2–4 min sparks across ideas',
    patch: { preset: 'quick', activeChannel: 'quick', dailyGoalMinutes: 10, formatMix: 'video_reading', mixReadings: false, difficulty: 'gentle' },
  },
];

export function presetOf(feed: FeedPreferences): FeedPresetId {
  for (const p of FEED_PRESETS) {
    if (
      feed.preset === p.id &&
      feed.activeChannel === p.patch.activeChannel &&
      feed.dailyGoalMinutes === p.patch.dailyGoalMinutes &&
      feed.formatMix === p.patch.formatMix &&
      feed.difficulty === p.patch.difficulty
    ) {
      return p.id;
    }
  }
  return feed.preset === 'custom' ? 'custom' : feed.preset;
}

const channelSchema = z.enum(VALID_CHANNEL_IDS as [ChannelId, ...ChannelId[]]);

export const feedPreferencesPatchSchema = z.object({
  preset: z.enum(['steady', 'deep', 'quick', 'custom']).optional(),
  activeChannel: channelSchema.optional(),
  dailyGoalMinutes: z.union([z.literal(10), z.literal(25), z.literal(45), z.literal(60)]).optional(),
  formatMix: z.enum(['video_reading', 'video_only', 'audio_listen']).optional(),
  mixReadings: z.boolean().optional(),
  showWhy: z.boolean().optional(),
  difficulty: z.enum(['gentle', 'balanced', 'rigorous']).optional(),
  topicWeights: z.record(z.string(), z.number().min(0).max(3)).optional(),
  mutedTopics: z.array(z.string().max(64)).max(50).optional(),
  mutedSources: z.array(z.string().max(120)).max(50).optional(),
});

export const homePreferencesPatchSchema = z.object({
  showProgressHero: z.boolean().optional(),
  showJourneys: z.boolean().optional(),
  showCohorts: z.boolean().optional(),
  showStudyRooms: z.boolean().optional(),
  compactCards: z.boolean().optional(),
  defaultTab: z.enum(['active', 'paused', 'finished']).optional(),
  sceneStyle: z.enum(['seasonal', 'balloon', 'fox', 'lighthouse', 'rocket', 'minimal']).optional(),
  dailyGoalPieces: z.union([z.literal(1), z.literal(3), z.literal(5)]).optional(),
});

export const socialPreferencesPatchSchema = z.object({
  messageAudience: z.enum(['everyone', 'followers', 'friends', 'nobody']).optional(),
  nudgeFrequency: z.enum(['normal', 'gentle', 'off']).optional(),
  autoJoinPhoto: z.boolean().optional(),
});

export const studyRoomPreferencesPatchSchema = z.object({
  rhythm: z.enum(['25/5', '50/10', '90/15']).optional(),
  autoStartNext: z.boolean().optional(),
  chimeEnabled: z.boolean().optional(),
});

export const a11yPreferencesPatchSchema = z.object({
  reduceMotion: z.boolean().optional(),
  readingTheme: z.enum(['dark', 'paper', 'light']).optional(),
});

export const queueOverridesPatchSchema = z.object({
  pinnedIds: z.array(z.string().max(128)).max(100).optional(),
  snoozedUntil: z.record(z.string(), z.string()).optional(),
  skippedIds: z.array(z.string().max(128)).max(200).optional(),
  order: z.array(z.string().max(128)).max(100).optional(),
});

export const userPreferencesPatchSchema = z.object({
  feed: feedPreferencesPatchSchema.optional(),
  home: homePreferencesPatchSchema.optional(),
  social: socialPreferencesPatchSchema.optional(),
  studyroom: studyRoomPreferencesPatchSchema.optional(),
  a11y: a11yPreferencesPatchSchema.optional(),
  queueOverrides: queueOverridesPatchSchema.optional(),
});

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

export function mergeUserPreferences(raw: unknown): UserPreferencesState {
  const src = asObj(raw);
  const feedRaw = asObj(src.feed);
  const homeRaw = asObj(src.home);
  const socialRaw = asObj(src.social);
  const studyRaw = asObj(src.studyroom);
  const a11yRaw = asObj(src.a11y);
  const queueRaw = asObj(src.queueOverrides);

  return {
    feed: { ...DEFAULT_FEED_PREFERENCES, ...(feedPreferencesPatchSchema.safeParse(feedRaw).data ?? {}) },
    home: { ...DEFAULT_HOME_PREFERENCES, ...(homePreferencesPatchSchema.safeParse(homeRaw).data ?? {}) },
    social: { ...DEFAULT_SOCIAL_PREFERENCES, ...(socialPreferencesPatchSchema.safeParse(socialRaw).data ?? {}) },
    studyroom: { ...DEFAULT_STUDYROOM_PREFERENCES, ...(studyRoomPreferencesPatchSchema.safeParse(studyRaw).data ?? {}) },
    a11y: { ...DEFAULT_A11Y_PREFERENCES, ...(a11yPreferencesPatchSchema.safeParse(a11yRaw).data ?? {}) },
    queueOverrides: { ...DEFAULT_QUEUE_OVERRIDES, ...(queueOverridesPatchSchema.safeParse(queueRaw).data ?? {}) },
  };
}
