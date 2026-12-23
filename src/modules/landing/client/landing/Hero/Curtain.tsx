'use client';

import { useEffect } from 'react';
import { OPENING } from '../pageOpen';
import styles from './Curtain.module.css';

/** The spinner over the page until section 1 has all its pictures. See pageOpen.ts. */
export function Curtain() {
  // Arriving from another page, React adds the script tag but the browser does not run it, so it is run here.
  useEffect(() => {
    const script = document.createElement('script');
    script.textContent = OPENING;
    document.body.append(script);
    script.remove();
  }, []);

  return (
    <>
      <div className={styles.curtain} role="status" aria-label="Loading">
        <span className={styles.aura} />
        <span className={styles.spinner}><i /><i /><i /><b /></span>
        <strong>UNDONE</strong>
        <em>For a more curious you.</em>
      </div>
      <script dangerouslySetInnerHTML={{ __html: OPENING }} />
    </>
  );
}
