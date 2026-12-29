import { tasksStorageAdapter as store, type UnifiedTask } from '@/src/client/repositories/tasksStorageAdapter';
import { fromStored, startOf, whenLabel } from './taskTime';

const KEY = 'undone_reminded';
const LATE = 15 * 60_000;

/** When to say it. A task without a time counts from nine in the morning. */
export function remindAt(task: UnifiedTask): number | null {
  if (task.remind === undefined || task.status === 'completed') return null;
  const start = startOf(task);
  if (!fromStored(task.timeStr)) start.setHours(9);
  return start.getTime() - task.remind * 60_000;
}
export const nowDue = (tasks: readonly UnifiedTask[], now: number, said: readonly string[]) =>
  tasks.filter((task) => {
    const at = remindAt(task);
    return at !== null && at <= now && now - at < LATE && !said.includes(`${task.id}@${at}`);
  });

/** Only ever after a press on "Remind me". */
export async function mayRemind(): Promise<boolean> {
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'default') await Notification.requestPermission();
  return Notification.permission === 'granted';
}

export async function notify(title: string, body: string, tag: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, tag, icon: '/icon-192.png' });
  } catch {
    // Phones only allow this from a service worker.
    const worker = await navigator.serviceWorker?.getRegistration();
    await worker?.showNotification(title, { body, tag, icon: '/icon-192.png', data: '/notes' });
  }
}

function look() {
  let said: string[] = [];
  try {
    said = JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[];
  } catch { /* Then nothing was said yet. */ }
  const due = nowDue(store.getTasks(), Date.now(), said);
  if (!due.length) return;
  // First written down, so a second tab does not say it too.
  localStorage.setItem(KEY, JSON.stringify([...said, ...due.map((task) => `${task.id}@${remindAt(task)}`)].slice(-100)));
  for (const task of due) void notify(task.title, whenLabel(task) || 'Today', task.id);
}

/** Runs while Notes is open in a tab, also in the background. */
export function keepReminding(): () => void {
  look();
  const timer = setInterval(look, 20_000);
  return () => clearInterval(timer);
}
