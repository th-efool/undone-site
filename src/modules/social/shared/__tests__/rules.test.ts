import { describe, expect, it } from 'vitest';
import { dayIn, isTimeZone, learn, settle, streakNow, winBack, winBackPrice, type Day, type Keep, minutesLeft } from '../rules';

const keep = (over: Partial<Keep> = {}): Keep => ({
  streak: 0, longestStreak: 0, lastDoneDay: null, lostStreak: 0, lostDays: 0, lostOn: null, restores: 0, extra: 0, ...over,
});
const day = (over: Partial<Day> = {}): Day => ({ pieces: 0, seconds: 0, goal: 3, done: false, ...over });
const TODAY = '2026-12-23';

describe('today’s goal', () => {
  it('is done with the last piece of the goal, once', () => {
    const second = learn(keep(), day({ pieces: 1 }), TODAY, { pieces: 1, seconds: 60 });
    expect(second.justDone).toBe(false);
    const third = learn(second.keep, second.day, TODAY, { pieces: 1, seconds: 60 });
    expect(third).toMatchObject({ justDone: true, keep: { streak: 1, longestStreak: 1, lastDoneDay: TODAY } });
    expect(third.gems).toEqual([{ reason: 'goal', ref: TODAY, amount: 5 }]);
    const fourth = learn(third.keep, third.day, TODAY, { pieces: 1, seconds: 60 });
    expect(fourth.justDone).toBe(false);
    expect(fourth.keep.streak).toBe(1);
  });

  it('is done by showing up, without pieces, and a goal reached before or after changes nothing', () => {
    const shown = learn(keep({ streak: 4, lastDoneDay: '2026-12-22' }), day({ pieces: 1 }), TODAY, { pieces: 0, seconds: 0, there: true });
    expect(shown).toMatchObject({ justDone: true, day: { pieces: 1, seconds: 0, done: true }, keep: { streak: 5, lastDoneDay: TODAY } });
    expect(learn(shown.keep, shown.day, TODAY, { pieces: 2, seconds: 0 })).toMatchObject({ justDone: false, keep: { streak: 5 }, gems: [] });
    const reached = learn(keep(), day(), TODAY, { pieces: 3, seconds: 0 });
    expect(learn(reached.keep, reached.day, TODAY, { pieces: 0, seconds: 0, there: true })).toMatchObject({ justDone: false, keep: { streak: 1 } });
  });

  it('counted late, leaves alone what later days decided', () => {
    const later = keep({ streak: 6, lastDoneDay: '2026-12-24' });
    expect(learn(later, day(), TODAY, { pieces: 0, seconds: 0, there: true })).toMatchObject({ justDone: true, keep: later, milestone: null });
    const lost = keep({ lostStreak: 9, lostDays: 1, lostOn: '2026-12-24' });
    expect(learn(lost, day(), TODAY, { pieces: 0, seconds: 0, there: true }).keep).toMatchObject({ streak: 1, lostStreak: 9, lostOn: '2026-12-24' });
  });

  it('also is done with the same goal in time', () => {
    expect(learn(keep(), day(), TODAY, { pieces: 0, seconds: 899 }).justDone).toBe(false);
    expect(learn(keep(), day(), TODAY, { pieces: 0, seconds: 900 }).justDone).toBe(true);
  });
});

describe('missed days', () => {
  it('keeps a streak that was kept yesterday', () => {
    const before = keep({ streak: 4, lastDoneDay: '2026-12-22' });
    expect(settle(before, TODAY)).toEqual({ keep: before, restoredDays: [] });
  });

  it('spends saved restores by itself, and only once', () => {
    const { keep: after, restoredDays } = settle(keep({ streak: 6, lastDoneDay: '2026-12-20', restores: 2 }), TODAY);
    expect(after).toMatchObject({ streak: 6, restores: 0, lastDoneDay: '2026-12-22' });
    expect(restoredDays).toEqual(['2026-12-21', '2026-12-22']);
    expect(settle(after, TODAY)).toEqual({ keep: after, restoredDays: [] });
  });

  it('lets a lost streak wait for today only', () => {
    const { keep: after } = settle(keep({ streak: 9, lastDoneDay: '2026-12-21' }), TODAY);
    expect(after).toMatchObject({ streak: 0, lostStreak: 9, lostDays: 1, lostOn: TODAY });
    expect(settle(after, TODAY).keep).toEqual(after);
    expect(settle(after, '2026-12-24').keep).toMatchObject({ streak: 0, lostStreak: 0, lostOn: null });
  });

  it('offers nothing after too long', () => {
    expect(settle(keep({ streak: 9, lastDoneDay: '2026-12-18' }), TODAY).keep).toMatchObject({ streak: 0, lostStreak: 0, lostOn: null });
  });

  it('gives the streak back for twice the goal, with today on top', () => {
    const start = keep({ streak: 9, longestStreak: 9, lastDoneDay: '2026-12-21' });
    const goal = learn(start, day(), TODAY, { pieces: 3, seconds: 0 });
    expect(goal.keep).toMatchObject({ streak: 1, lostStreak: 9 });
    const twice = learn(goal.keep, goal.day, TODAY, { pieces: 3, seconds: 0 });
    expect(twice).toMatchObject({ wonBack: 9, restoredDays: ['2026-12-22'], keep: { streak: 10, longestStreak: 10, lostOn: null, lastDoneDay: TODAY } });
  });

  it('can be won back before today’s goal is done, and today still counts', () => {
    const lost = settle(keep({ streak: 5, lastDoneDay: '2026-12-20' }), TODAY).keep;
    expect(winBackPrice(lost)).toBe(80);
    expect(winBackPrice({ ...lost, restores: 1 })).toBe(40);
    const back = winBack(lost, TODAY);
    expect(back.restoredDays).toEqual(['2026-12-21', '2026-12-22']);
    expect(learn(back.keep, day(), TODAY, { pieces: 3, seconds: 0 }).keep.streak).toBe(6);
  });
});

describe('rewards', () => {
  it('fills a restore with every five extra pieces and never holds more than two', () => {
    const done = day({ pieces: 3, done: true });
    const five = learn(keep({ streak: 1, lastDoneDay: TODAY, restores: 1 }), done, TODAY, { pieces: 5, seconds: 0 });
    expect(five).toMatchObject({ earnedRestore: true, keep: { restores: 2, extra: 0 } });
    const more = learn(five.keep, five.day, TODAY, { pieces: 12, seconds: 0 });
    expect(more).toMatchObject({ earnedRestore: false, keep: { restores: 2, extra: 5 } });
  });

  it('pays at most ten extra pieces a day', () => {
    const { gems } = learn(keep({ streak: 1, lastDoneDay: TODAY }), day({ pieces: 3, done: true }), TODAY, { pieces: 40, seconds: 0 });
    expect(gems).toHaveLength(10);
  });

  it('marks milestones on the day they are reached', () => {
    const step = learn(keep({ streak: 6, lastDoneDay: '2026-12-22' }), day(), TODAY, { pieces: 3, seconds: 0 });
    expect(step.milestone).toBe(7);
    expect(step.gems).toContainEqual({ reason: 'streak', ref: `7:${TODAY}`, amount: 25 });
  });

  it('notices a big day once', () => {
    const first = learn(keep(), day({ pieces: 8 }), TODAY, { pieces: 1, seconds: 0 });
    expect(first.bigDay).toBe(true);
    expect(learn(first.keep, first.day, TODAY, { pieces: 1, seconds: 0 }).bigDay).toBe(false);
  });
});

describe('days belong to the learner', () => {
  it('uses their own time zone', () => {
    const now = new Date('2026-12-23T20:00:00Z');
    expect(dayIn('Asia/Kolkata', now)).toBe('2026-12-24');
    expect(dayIn('America/New_York', now)).toBe('2026-12-23');
    expect(isTimeZone('Asia/Kolkata')).toBe(true);
    expect(isTimeZone('Not/AZone')).toBe(false);
  });

  it('shows friends the streak as it stands today', () => {
    expect(streakNow({ streak: 5, lastDoneDay: '2026-12-22', restores: 0 }, TODAY)).toBe(5);
    expect(streakNow({ streak: 5, lastDoneDay: '2026-12-21', restores: 0 }, TODAY)).toBe(0);
    expect(streakNow({ streak: 5, lastDoneDay: '2026-12-21', restores: 1 }, TODAY)).toBe(5);
  });
});

it('says how many minutes a day still takes: the nearer of enough pieces and enough time', () => {
  expect([day(), day({ pieces: 2 }), day({ pieces: 1, seconds: 720 }), day({ seconds: 899 }), day({ pieces: 1, done: true })].map(minutesLeft)).toEqual([15, 5, 3, 1, 0]);
});
