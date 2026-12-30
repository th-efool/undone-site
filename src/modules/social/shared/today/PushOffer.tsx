'use client';

import { useEffect, useState } from 'react';
import { useToast } from '@/src/client/hooks/useToast';
import { apiUrl } from '@/src/shared/api/apiUrl';
import button from '../people-ui/Button.module.css';
import styles from './PushOffer.module.css';

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const LATER = 'undone_push_later';

/** The browser can, and nobody decided yet. */
export const canAskForPush = () => !!KEY && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission === 'default' && !localStorage.getItem(LATER);

/** Asks the browser, and tells us where to send them. */
export function useAskForPush() {
  const toast = useToast();
  return async () => {
    try {
      if (await Notification.requestPermission() !== 'granted') return;
      const worker = await navigator.serviceWorker.register('/push-sw.js');
      await navigator.serviceWorker.ready;
      const { endpoint, keys } = (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: KEY })).toJSON();
      const response = await fetch(apiUrl('/api/notifications/push/subscribe'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth }),
      });
      if (!response.ok) throw new Error();
      toast.success('You’ll hear when a friend nudges you.');
    } catch {
      toast.error('This browser wouldn’t let us. Nudges still wait for you here.');
    }
  };
}

/** Offers to deliver nudges when the site is closed. Shown once, only where the browser can and nobody said no. */
export function PushOffer() {
  const ask = useAskForPush();
  const [offered, setOffered] = useState(false);
  useEffect(() => {
    if (!canAskForPush()) return;
    const later = window.setTimeout(() => setOffered(true), 0);
    return () => window.clearTimeout(later);
  }, []);
  if (!offered) return null;
  return (
    <div className={styles.push}>
      <p>Get your friends’ nudges when Undone is closed?</p>
      <button type="button" className={button.button} data-size="small" onClick={() => { setOffered(false); void ask(); }}>Yes</button>
      <button type="button" className={button.button} data-size="small" data-kind="soft" onClick={() => { localStorage.setItem(LATER, '1'); setOffered(false); }}>No</button>
    </div>
  );
}
