import { describe, expect, it } from 'vitest';
import {
  DEFAULT_USER_PREFERENCES,
  FEED_PRESETS,
  mergeUserPreferences,
  presetOf,
  userPreferencesPatchSchema,
} from '../contracts';

describe('shared preferences contracts', () => {
  it('merges partial and malformed records safely with defaults', () => {
    const merged = mergeUserPreferences({
      feed: { preset: 'deep', dailyGoalMinutes: 45 },
      home: { sceneStyle: 'fox', showStudyRooms: false },
      invalidKey: 123,
    });

    expect(merged.feed.preset).toBe('deep');
    expect(merged.feed.dailyGoalMinutes).toBe(45);
    expect(merged.feed.activeChannel).toBe(DEFAULT_USER_PREFERENCES.feed.activeChannel);
    expect(merged.home.sceneStyle).toBe('fox');
    expect(merged.home.showStudyRooms).toBe(false);
    expect(merged.social).toEqual(DEFAULT_USER_PREFERENCES.social);
  });

  it('resolves named feed presets via presetOf', () => {
    const deep = FEED_PRESETS.find((p) => p.id === 'deep')!;
    const merged = mergeUserPreferences({ feed: deep.patch });
    expect(presetOf(merged.feed)).toBe('deep');
  });

  it('rejects invalid patch payloads', () => {
    const bad = userPreferencesPatchSchema.safeParse({
      feed: { dailyGoalMinutes: 999 },
    });
    expect(bad.success).toBe(false);
  });
});
