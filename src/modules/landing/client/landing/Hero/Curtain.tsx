'use client';

import { useEffect, useState } from 'react';
import { OPENING, whenOpen } from '../pageOpen';
import styles from './Curtain.module.css';

/** What is inside her eye, from the top down. The last one has a real hole in it, and the page is behind that. */
const DEEPER = ['iris', 'sea', 'space'];

/**
 * One thing leads to another. She looks at you through a magnifying glass, and you fall into her eye: a sea is in there, space is
 * inside the diving helmet in the sea, and the page is behind the eclipse in space. See pageOpen.ts for the fall itself.
 */
export function Curtain() {
  const [gone, setGone] = useState(false);
  // Arriving from another page, React adds the script tag but the browser does not run it, so it is run here.
  useEffect(() => {
    const script = document.createElement('script');
    script.textContent = OPENING;
    document.body.append(script);
    script.remove();
    let timer = 0;
    const undo = whenOpen(() => { timer = window.setTimeout(() => setGone(true), 2600); });
    return () => { undo(); window.clearTimeout(timer); };
  }, []);
  if (gone) return null;

  return (
    <>
      {/* The script below writes its size on it before React arrives. */}
      <div suppressHydrationWarning className={styles.curtain} data-curtain="" role="status" aria-label="Loading Undone">
        <div className={styles.sky} data-part="sky" />
        <picture className={styles.her} data-part="0">
          <source media="(max-aspect-ratio: 11/10)" type="image/avif" srcSet="/images/landing/open/tall.avif" />
          <source media="(max-aspect-ratio: 11/10)" srcSet="/images/landing/open/tall.webp" />
          <source type="image/avif" srcSet="/images/landing/open/wide.avif" />
          <img src="/images/landing/open/wide.webp" alt="" fetchPriority="high" decoding="sync" />
        </picture>
        {DEEPER.map((name, index) => (
          <div key={name} className={styles.deeper} data-part={index + 1}>
            {name === 'space' && <i className={styles.dark} data-part="dark" />}
            <picture>
              <source type="image/avif" srcSet={`/images/landing/open/${name}.avif`} />
              <img src={`/images/landing/open/${name}.webp`} alt="" decoding="async" data-deep="" />
            </picture>
          </div>
        ))}
      </div>
      <script dangerouslySetInnerHTML={{ __html: OPENING }} />
    </>
  );
}
