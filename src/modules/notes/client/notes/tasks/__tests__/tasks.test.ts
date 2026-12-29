// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tasksStorageAdapter as store, type UnifiedTask } from '@/src/client/repositories/tasksStorageAdapter';
import { googleLink, outlookLink, toIcs } from '../calendar';
import { takePageTasks, ticksFor } from '../pageTasks';
import { byTime, dayLabel, fromStored, lengthOf, timeFields, toStored, whenLabel } from '../taskTime';

const task = (fields: Partial<UnifiedTask> = {}): UnifiedTask => ({ id: 't', title: 'Read, then rest', year: 2027, month: 0, day: 1, status: 'pending', createdAt: 1, ...fields });

describe('task times', () => {
  it('goes to the stored form and back', () => {
    for (const time of ['00:00', '09:05', '12:00', '15:30', '23:59']) expect(fromStored(toStored(time))).toBe(time);
    expect(fromStored('soon')).toBeNull();
  });
  it('keeps a length with and without a start', () => {
    expect(timeFields('23:30', 45)).toEqual({ timeStr: '11:30 PM', endTimeStr: '12:15 AM', minutes: 45 });
    expect(lengthOf(task({ timeStr: '11:30 PM', endTimeStr: '12:15 AM' }))).toBe(45);
    expect(whenLabel(task(timeFields(null, 90)))).toBe('1h 30m');
  });
  it('sorts by day, then time, and those without a time last', () => {
    const ids = [task({ id: 'c' }), task({ id: 'b', timeStr: '3:00 PM' }), task({ id: 'a', timeStr: '9:00 AM' }), task({ id: 'z', year: 2026 })].sort(byTime).map(({ id }) => id);
    expect(ids).toEqual(['z', 'a', 'b', 'c']);
  });
  it('names days', () => {
    const now = new Date(2026, 11, 29, 22);
    expect([0, 1, -1, 3, 9].map((n) => dayLabel(new Date(2026, 11, 29 + n), now))).toEqual(['Today', 'Tomorrow', 'Yesterday', 'Friday', 'Thu, Jan 7']);
  });
});

describe('calendars', () => {
  const timed = task(timeFields('15:00', 45));
  it('links open with the task filled in', () => {
    expect(new URL(googleLink(timed)).searchParams.get('dates')).toBe('20270101T150000/20270101T154500');
    expect(new URL(googleLink(task())).searchParams.get('dates')).toBe('20270101/20270102');
    expect(new URL(outlookLink(timed)).searchParams.get('enddt')).toBe('2027-01-01T15:45:00');
  });
  it('writes a file calendars can read', () => {
    const file = toIcs([timed, task({ id: 'page:n:ü', title: 'ü'.repeat(80) })], new Date(Date.UTC(2026, 11, 29)));
    expect(file).toContain('SUMMARY:Read\\, then rest\r\n');
    expect(file).toContain('DTSTART:20270101T150000');
    expect(file).toContain('DTSTART;VALUE=DATE:20270101');
    for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});

describe('tasks written on a page', () => {
  const found = (done = false) => ({ title: 'Lab report', year: 2027, month: 0, day: 1, time: '15:00', minutes: 45, done });
  const mine = () => store.getTasks(null).filter(({ noteId }) => noteId === 'n');
  beforeEach(() => {
    localStorage.clear();
    store.clearUserCache(null);
    store.saveTasks([task({ id: 'own' })], null);
  });
  it('appear once, follow the page and go with it', () => {
    takePageTasks('n', [found()], null);
    takePageTasks('n', [{ ...found(), day: 2 }], null);
    expect(mine()).toHaveLength(1);
    expect(mine()[0]).toMatchObject({ day: 2, timeStr: '3:00 PM', endTimeStr: '3:45 PM', status: 'pending' });
    takePageTasks('n', [], null);
    expect(store.getTasks(null).map(({ id }) => id)).toEqual(['own']);
  });
  it('can be ticked from either side', () => {
    takePageTasks('n', [found()], null);
    store.toggleTask(mine()[0].id, null);
    expect([...ticksFor('n', store.getTasks(null))]).toEqual([['Lab report', true]]);
    // The page says something else first: the tick is not lost.
    takePageTasks('n', [found()], null);
    expect(mine()[0].status).toBe('completed');
    takePageTasks('n', [found(true)], null);
    expect(ticksFor('n', store.getTasks(null)).size).toBe(0);
    takePageTasks('n', [found(false)], null);
    expect(mine()[0].status).toBe('pending');
  });
});

describe('focus timer', () => {
  it('counts a round when the time is up, and none when stopped', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const { focusTimer } = await import('../focusTimer');
    const { tasksStorageAdapter: fresh } = await import('@/src/client/repositories/tasksStorageAdapter');
    fresh.saveTasks([task({ minutes: 10 })], null);
    focusTimer.start(fresh.getTasks(null)[0]);
    vi.advanceTimersByTime(4 * 60_000);
    focusTimer.toggle();
    vi.advanceTimersByTime(60 * 60_000);
    expect(fresh.getTasks(null)[0].rounds).toBeUndefined();
    focusTimer.toggle();
    vi.advanceTimersByTime(6 * 60_000 + 500);
    expect(fresh.getTasks(null)[0].rounds).toBe(1);
    focusTimer.start(fresh.getTasks(null)[0]);
    focusTimer.stop();
    vi.advanceTimersByTime(20 * 60_000);
    expect(fresh.getTasks(null)[0].rounds).toBe(1);
    vi.useRealTimers();
  });
});
