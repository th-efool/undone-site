import { describe, expect, it } from 'vitest';
import { CUSTOM_LOOK, NAMED_LOOKS, lookIndex, lookOf } from '../looks';
import type { CaptureSettings } from '../contracts';

describe('looks', () => {
  it('resolves every named choice to itself', () => {
    NAMED_LOOKS.forEach((look, index) => {
      expect(lookIndex(look.settings)).toBe(index);
      expect(lookOf(look.settings)).toBe(look.name);
    });
  });

  it('ignores groupOrder when groupBy is none, kind, or day', () => {
    const kindLook = NAMED_LOOKS[3];
    expect(lookOf({ ...kindLook.settings, groupOrder: 'watched' })).toBe(kindLook.name);

    const dayBase: CaptureSettings = { noteFor: 'day', groupBy: 'day', groupOrder: 'course', itemOrder: 'video', direction: 'across' };
    expect(lookOf(dayBase)).toBe(CUSTOM_LOOK.name);
  });

  it('respects groupOrder when groupBy is piece, lesson, or season', () => {
    const lessonLook = NAMED_LOOKS[0];
    expect(lookOf({ ...lessonLook.settings, groupOrder: 'watched' })).toBe(CUSTOM_LOOK.name);

    const diaryLook = NAMED_LOOKS[2];
    expect(lookOf({ ...diaryLook.settings, groupOrder: 'course' })).toBe(CUSTOM_LOOK.name);
  });

  it('returns "My own way" for custom combinations', () => {
    expect(lookIndex({ noteFor: 'season', groupBy: 'lesson', groupOrder: 'course', itemOrder: 'newest', direction: 'down' })).toBe(NAMED_LOOKS.length);
    expect(lookOf({ noteFor: 'season', groupBy: 'lesson', groupOrder: 'course', itemOrder: 'newest', direction: 'down' })).toBe('My own way');
  });
});
