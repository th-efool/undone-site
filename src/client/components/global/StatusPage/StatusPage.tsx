import type { ReactNode } from 'react';
import Image from 'next/image';
import styles from './StatusPage.module.css';

interface StatusPageProps {
  title: string;
  message: string;
  /** One link or button. */
  action: ReactNode;
  /** 'alert' for errors, so screen readers announce them. */
  role?: 'alert';
}

/** A whole-page message: page not found, or a page that failed to load. */
export function StatusPage({ title, message, action, role }: StatusPageProps) {
  return (
    <main className={styles.page} role={role} aria-label={title}>
      <Image className={styles.art} src="/images/home/compass.webp" alt="" width={176} height={176} priority />
      <h1>{title}</h1>
      <p>{message}</p>
      {action}
    </main>
  );
}
