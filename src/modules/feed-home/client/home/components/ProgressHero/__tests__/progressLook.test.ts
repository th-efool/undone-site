import { describe, expect, it } from 'vitest';
import type { HomeProgress } from '../../../models';
import { SCENES, pickLook } from '../progressLook';

const progress: HomeProgress = { seconds: 4000, days: 9, lessons: 4, pieces: 12, startedAt: '2026-11-25T10:00:00Z', lastLearnedAt: null, now: '2026-12-10T10:00:00Z', hill: [1], journeys: [] };
const look = (now: string, extra: Partial<HomeProgress> = {}, count = 12, boardFull = false) =>
  pickLook({ ...progress, now, ...extra }, { count, isLong: true, boardFull });
const hours = (index: number) => new Date(Date.UTC(2026, 11, 1) + index * 3 * 3_600_000).toISOString();
const run = (count: number) => Array.from({ length: 160 }, (_, index) => look(hours(index), { startedAt: null }, count));

describe('pickLook', () => {
  it('stays put within a visit and moves on every few hours and with every finished piece', () => {
    expect(look('2026-12-10T09:01:00Z')).toEqual(look('2026-12-10T11:59:00Z'));
    expect(look('2026-12-10T12:01:00Z').scene).not.toBe(look('2026-12-10T11:59:00Z').scene);
    expect(look('2026-12-10T10:00:00Z', {}, 13).scene).not.toBe(look('2026-12-10T10:00:00Z', {}, 12).scene);
  });

  it('never shows the same scene twice in a row and opens more of them with progress', () => {
    const scenes = (count: number) => run(count).map((item) => item.scene);
    for (const count of [0, 12, 40]) expect(scenes(count).every((scene, index, all) => scene !== all[index - 1])).toBe(true);
    expect(new Set(scenes(0)).size).toBe(4);
    expect(new Set(scenes(12)).size).toBe(6);
    expect(new Set(scenes(40)).size).toBe(8);
  });

  it('pairs scenes with every board, but never a dark scene with a dark card', () => {
    const looks = run(40);
    expect(new Set(looks.map((item) => item.board)).size).toBe(5);
    expect(new Set(looks.map((item) => item.scene + item.board)).size).toBeGreaterThan(25);
    expect(looks.filter((item) => SCENES[item.scene].night && ['dots', 'stars'].includes(item.board))).toEqual([]);
  });

  it('follows the time of year', () => {
    const weather = (month: number) => new Set(Array.from({ length: 16 }, (_, index) => look(new Date(Date.UTC(2027, month, 10, index * 3)).toISOString(), { startedAt: null }).weather));
    expect(weather(1)).toEqual(new Set(['snow', null]));
    expect(weather(3)).toEqual(new Set(['petals', null]));
    expect(weather(6)).toEqual(new Set(['sun', null]));
    expect(weather(9)).toEqual(new Set(['leaves', null]));
  });

  it('marks the days that matter', () => {
    expect(look('2027-01-01T10:00:00Z')).toMatchObject({ weather: 'fireworks', line: ['Happy', 'new year.'] });
    expect(look('2026-12-25T10:00:00Z').line).toEqual(['1 month', 'since you began.']);
    expect(look('2028-11-25T10:00:00Z').line).toEqual(['2 years', 'since you began.']);
    expect(look('2026-12-10T10:00:00Z', { lastLearnedAt: '2026-12-10T08:00:00Z' }, 25, true)).toMatchObject({ scene: 'podium', weather: 'confetti' });
    expect(look('2026-12-12T10:00:00Z', { lastLearnedAt: '2026-12-10T08:00:00Z' }, 25, true).scene).not.toBe('podium');
    expect(look('2026-12-20T10:00:00Z', { lastLearnedAt: '2026-12-10T08:00:00Z' }).line).toEqual(['Good to', 'see you again.']);
  });
});
