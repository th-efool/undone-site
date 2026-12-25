'use client';

import React from 'react';
import { X } from 'lucide-react';
import { useNow } from '../../hooks/useNow';
import styles from './RoomClock.module.css';

export function RoomClock({ onClose }: { onClose: () => void }) {
  const now = new Date(useNow(1000));
  const [time, half] = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).split(' ');
  return (
    <div className={styles.clock}>
      <p>
        <time>{time}</time>
        <small>{String(now.getSeconds()).padStart(2, '0')}{half && ` ${half.toLowerCase()}`}</small>
        <button type="button" onClick={onClose} aria-label="Close the clock"><X size={14} strokeWidth={2} aria-hidden="true" /></button>
      </p>
      <span>{now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}</span>
    </div>
  );
}
