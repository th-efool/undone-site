'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTheme } from '@/src/client/hooks/useTheme';
import { whenOpen } from '../pageOpen';
import { HeaderNav } from './components/HeaderNav';
import { FeaturedCohortsStrip } from './components/FeaturedCohortsStrip';
import { Curtain } from './Curtain';
import { FeedPreview } from './FeedPreview';
import { MOODS } from './moods';
import styles from './Hero.module.css';

export function Hero() {
  useTheme(); // Always light here, also when somebody arrives from a dark page.
  const [at, setAt] = useState(0);
  // The first picture is all the curtain waits for. The other two come once it is up.
  const [open, setOpen] = useState(false);
  useEffect(() => whenOpen(() => setOpen(true)), []);
  const { id, tone, why } = MOODS[at];

  return (
    <div id="hero" className={styles.heroWrapper} data-tone={tone} data-at={id}>
      {/* First, or a slow phone shows a bare header before it. */}
      <Curtain />
      <div className={styles.first}>
        <div className={styles.scenes} aria-hidden="true">
          {MOODS.map((mood, index) => (
            <div key={mood.id} className={styles.scene} data-mood={mood.id} data-on={index === at || undefined}>
              {(index === 0 || open) && <picture>
                <source type="image/avif" srcSet={`/images/landing/hero/${mood.id}.avif`} />
                <img src={`/images/landing/hero/${mood.id}.webp`} alt="" fetchPriority={index === 0 ? 'high' : 'low'} decoding="async" />
              </picture>}
            </div>
          ))}
        </div>

        <HeaderNav onDark={tone === 'dark'} />

        <div className={styles.stage} id="explore">
          <div className={styles.copy}>
            <h1 className={styles.headline}>Turn your playlists and PDFs into <em>a feed</em></h1>
            <p className={styles.line}>
              <span className={styles.wide}>Add videos and articles too, in any mix. We cut it all into short pieces, then play the one that fits you right now.</span>
              <span className={styles.hand}>Videos and articles too. We cut it all into short pieces and play the one that fits right now.</span>
            </p>
            <div className={styles.now}>
              <p className={styles.ask} id="hero-mood">Right now I’m</p>
              <div className={styles.moods} role="group" aria-labelledby="hero-mood">
                {MOODS.map((mood, index) => (
                  <button key={mood.id} type="button" aria-label={mood.label} aria-pressed={index === at} onClick={() => setAt(index)}>
                    <picture>
                      <source type="image/avif" srcSet={`/images/landing/hero/mood-${mood.id}.avif`} />
                      <img src={`/images/landing/hero/mood-${mood.id}.webp`} alt="" width={240} height={240} decoding="async" />
                    </picture>
                  </button>
                ))}
              </div>
              <p className={styles.why} aria-live="polite">{why[0]}<b>{why[1]}</b></p>
            </div>
          </div>
          <FeedPreview at={at} />
          <Link href="/quest/start" className={styles.make}>Make my feed</Link>
        </div>
      </div>
      <div className={styles.quests}>
        <p>Or learn alongside other people</p>
        <FeaturedCohortsStrip />
      </div>
    </div>
  );
}
