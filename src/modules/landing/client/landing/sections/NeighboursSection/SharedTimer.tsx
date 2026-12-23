'use client';

import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import styles from './NeighboursSection.module.css';

/** One timer for the whole building. */
export function SharedTimer() {
  const [left, setLeft] = useState(24 * 60 + 12);
  useEffect(() => {
    const tick = window.setInterval(() => setLeft((old) => (old > 0 ? old - 1 : 25 * 60)), 1000);
    return () => window.clearInterval(tick);
  }, []);
  return <b className={styles.timer} aria-hidden="true"><Timer />{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>;
}
