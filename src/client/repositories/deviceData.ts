import { apiUrl } from '@/src/shared/api/apiUrl';
import { clearPersistedQueryCache } from '@/src/client/react-query/idbPersister';
import { homeStorageAdapter } from './homeStorageAdapter';

/** What the site keeps in this browser without a name on it, though it is one person's. */
const isPersonal = (key: string) => /^sidequest_(bookmark_|note_|pomodoro_data_v1$)/.test(key);
const WHO = 'undone_device_person';
const NOBODY = 'anon';
const PUSH = 'push';
const aside = (userId: string, key: string) => `undone_aside:${userId}:${key}`;
const personalKeys = () => Object.keys(localStorage).filter(isPersonal);

function putAside(userId: string, keys = personalKeys()) {
  for (const key of keys) {
    localStorage.setItem(aside(userId, key), localStorage.getItem(key)!);
    localStorage.removeItem(key);
  }
}

const subscription = async () =>
  'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistration('/push-sw.js'))?.pushManager?.getSubscription() ?? null : null;

async function stopPush(userId: string) {
  const current = await subscription();
  if (!current) return;
  localStorage.setItem(aside(userId, PUSH), '1');
  await Promise.allSettled([
    current.unsubscribe(),
    fetch(apiUrl(`/api/notifications/push/subscribe?endpoint=${encodeURIComponent(current.endpoint)}`), { method: 'DELETE', credentials: 'include' }),
  ]);
}

/** They said yes on this device before, and only logging out turned it off. */
async function resumePush(userId: string) {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key || !localStorage.getItem(aside(userId, PUSH)) || Notification.permission !== 'granted') return;
  const worker = await navigator.serviceWorker.register('/push-sw.js');
  await navigator.serviceWorker.ready;
  const { endpoint, keys } = (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })).toJSON();
  const response = await fetch(apiUrl('/api/notifications/push/subscribe'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth }),
  });
  if (response.ok) localStorage.removeItem(aside(userId, PUSH));
}

/** Somebody is logged in here: what they left on this device is theirs again, and the last person's is not shown to them. */
export function arrive(userId: string): void {
  let last: string | null = null;
  try {
    last = localStorage.getItem(WHO);
    if (last === userId) return;
    if (last) putAside(last);
    const prefix = aside(userId, '');
    for (const kept of Object.keys(localStorage).filter((key) => key.startsWith(prefix) && isPersonal(key.slice(prefix.length)))) {
      const key = kept.slice(prefix.length);
      if (localStorage.getItem(key) !== null) putAside(NOBODY, [key]);
      localStorage.setItem(key, localStorage.getItem(kept)!);
      localStorage.removeItem(kept);
    }
    localStorage.setItem(WHO, userId);
  } catch { /* Storage is off or full: nothing was removed that was not kept first. */ }
  void (last ? stopPush(last) : Promise.resolve()).then(() => resumePush(userId)).catch(() => undefined);
}

/** Before logging out: nothing of theirs is left for the next person here, and nothing of it is lost. */
export async function leave(userId?: string | null): Promise<void> {
  try {
    sessionStorage.removeItem('undone:cohort-intake');
    homeStorageAdapter.clearUserChoices(userId);
    if (!userId) return;
    putAside(userId);
    localStorage.removeItem(WHO);
  } catch { /* As above. */ }
  // Logging out never waits long for this.
  if (userId) {
    await Promise.race([
      Promise.all([
        stopPush(userId).catch(() => undefined),
        clearPersistedQueryCache(`user:${userId}`).catch(() => undefined),
      ]),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  }
}
