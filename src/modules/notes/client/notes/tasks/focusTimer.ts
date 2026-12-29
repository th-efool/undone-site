'use client';

import { useSyncExternalStore } from 'react';
import { tasksStorageAdapter, type UnifiedTask } from '@/src/client/repositories/tasksStorageAdapter';
import { pomodoroStorageAdapter } from '@/src/client/repositories/pomodoroStorageAdapter';
import { notify } from './reminders';
import { dayFields, dayKey, lengthOf } from './taskTime';

/** One timer for the whole app. It keeps the moment it ends, so a closed or sleeping tab loses no time. */
export interface Focus {
  taskId: string;
  title: string;
  total: number;
  /** When it ends, or null while paused. */
  endsAt: number | null;
  /** Milliseconds left while paused. */
  left: number;
}

const KEY = 'undone_focus_timer_v1';
const listeners = new Set<() => void>();
let current: Focus | null | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let sound: AudioContext | null = null;

const stored = (): Focus | null => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Focus | null;
    return value && typeof value.taskId === 'string' && Number.isFinite(value.left) ? value : null;
  } catch {
    return null;
  }
};
const read = () => (current === undefined ? (current = stored()) : current);

function set(next: Focus | null) {
  current = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch { /* It then lasts as long as this tab. */ }
  plan();
  listeners.forEach((tell) => tell());
}

const SPENT_KEY = 'undone_card_time_v1';
const isCard = (taskId: string) => /^page:.+:card:/.test(taskId);

const spent = (): Record<string, number> => {
  try {
    return (JSON.parse(localStorage.getItem(SPENT_KEY) ?? '{}') as Record<string, number> | null) ?? {};
  } catch {
    return {};
  }
};
const keepSpent = (all: Record<string, number>) => {
  try {
    if (Object.keys(all).length) localStorage.setItem(SPENT_KEY, JSON.stringify(all));
    else localStorage.removeItem(SPENT_KEY);
  } catch { /* The time is then not counted. */ }
};

/** Time worked on a board card waits here until its board is open to take it, so leaving the board loses none. */
function countSpent(focus: Focus | null) {
  if (!focus || !isCard(focus.taskId)) return;
  const all = spent();
  all[focus.taskId] = (all[focus.taskId] ?? 0) + focus.total - leftOf(focus);
  keepSpent(all);
}

/** Minutes worked on this board's cards since it was last asked, by card. */
export function takeSpent(noteId: string): Map<string, number> {
  const start = `page:${noteId}:card:`;
  const all = spent();
  const mine = Object.entries(all).filter(([id]) => id.startsWith(start));
  if (!mine.length) return new Map();
  mine.forEach(([id]) => delete all[id]);
  keepSpent(all);
  return new Map(mine.map(([id, ms]): [string, number] => [id.slice(start.length), Math.round(ms / 60_000)]).filter(([, minutes]) => minutes > 0));
}

export const leftOf = (focus: Focus, now = Date.now()) => Math.max(0, focus.endsAt === null ? focus.left : focus.endsAt - now);

function plan() {
  clearTimeout(timer);
  const focus = read();
  if (focus?.endsAt) timer = setTimeout(finish, Math.min(leftOf(focus), 2 ** 31 - 1));
}

function finish() {
  const focus = read();
  if (!focus?.endsAt) return;
  if (leftOf(focus) > 250) return plan();
  // Another tab may have counted it already.
  const first = stored()?.endsAt === focus.endsAt;
  if (first) countSpent(focus);
  set(null);
  if (!first) return;
  const task = tasksStorageAdapter.getTasks().find(({ id }) => id === focus.taskId);
  if (task) tasksStorageAdapter.updateTask(task.id, { rounds: (task.rounds ?? 0) + 1 });
  pomodoroStorageAdapter.incrementPhaseStreak('focus');
  if (pomodoroStorageAdapter.getPomodoroData().settings.chimeEnabled) chime();
  addMinutes(Math.round(focus.total / 60_000));
  void notify('Time is up', focus.title, 'focus');
}

const DAYS_KEY = 'undone_focus_days';
const readDays = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(DAYS_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
};
function addMinutes(minutes: number) {
  const days = readDays();
  const today = dayKey(dayFields(new Date()));
  days[today] = (days[today] ?? 0) + minutes;
  try {
    localStorage.setItem(DAYS_KEY, JSON.stringify(Object.fromEntries(Object.entries(days).sort().slice(-60))));
  } catch { /* Then today shows less than it was. */ }
}
/** Minutes of finished rounds on a day. */
export const focusedOn = (date: Date): number => readDays()[dayKey(dayFields(date))] ?? 0;

function chime() {
  if (!sound) return;
  [660, 880].forEach((pitch, n) => {
    const at = sound!.currentTime + n * 0.22;
    const [tone, volume] = [sound!.createOscillator(), sound!.createGain()];
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
    tone.connect(volume).connect(sound!.destination);
    tone.start(at);
    tone.stop(at + 0.75);
  });
}

export const focusTimer = {
  /** The length of the task, or a focus round as set in the study rooms. */
  start(task: Pick<UnifiedTask, 'id' | 'title'> & Partial<UnifiedTask>) {
    countSpent(read());
    const minutes = lengthOf(task) ?? pomodoroStorageAdapter.getPomodoroData().settings.focusMinutes;
    const total = minutes * 60_000;
    // Browsers only allow sound and notifications that a press asked for.
    try {
      sound ??= new AudioContext();
      void sound.resume();
    } catch { /* No sound then. */ }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
    set({ taskId: task.id, title: task.title, total, endsAt: Date.now() + total, left: total });
  },
  toggle() {
    const focus = read();
    if (!focus) return;
    const left = leftOf(focus);
    set({ ...focus, left, endsAt: focus.endsAt === null ? Date.now() + left : null });
  },
  stop() {
    countSpent(read());
    set(null);
  },
};

const subscribe = (tell: () => void) => {
  if (!listeners.size) plan();
  listeners.add(tell);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    current = stored();
    plan();
    tell();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(tell);
    window.removeEventListener('storage', onStorage);
  };
};

export const useFocus = () => useSyncExternalStore(subscribe, read, () => null);

const everySecond = (tell: () => void) => {
  const ticking = setInterval(tell, 250);
  return () => clearInterval(ticking);
};
/** `24:59`, counting down. */
export function useCountdown(focus: Focus): string {
  const seconds = useSyncExternalStore(everySecond, () => Math.ceil(leftOf(focus) / 1000), () => Math.ceil(focus.left / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
