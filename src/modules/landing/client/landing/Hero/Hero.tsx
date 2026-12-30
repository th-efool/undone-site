'use client';

import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import { useTheme } from '@/src/client/hooks/useTheme';
import { hop } from '@/src/client/feel/bursts';
import { buzz } from '@/src/client/feel/still';
import { HeaderNav } from './components/HeaderNav';
import { FeaturedCohortsStrip } from './components/FeaturedCohortsStrip';
import { Curtain } from './Curtain';
import { FeedPreview } from './FeedPreview';
import { MOODS } from './moods';
import { TURN_MS, useStory, type Act } from './useStory';
import styles from './Hero.module.css';

/** What the line under the moods says when it is nobody's turn. */
const TELLS: Partial<Record<Act, readonly [string, string]>> = {
  pile: ['All the things you saved ', 'to learn someday.'],
  cut: ['We cut them into pieces ', 'that fit into your day.'],
  fold: ['We cut them into pieces ', 'that fit into your day.'],
  open: ['A piece here, a piece there, ', 'and it adds up.'],
  sum: ['A piece here, a piece there, ', 'and it adds up.'],
  whole: ['You just lived your days. ', 'And you finished it all.'],
  clear: ['You just lived your days. ', 'And you finished it all.'],
};
const NIGHT = 0;
const MORNING = MOODS.findIndex(({ id }) => id === 'awake');

export function Hero() {
  useTheme(); // Always light here, also when somebody arrives from a dark page.
  const stage = useRef<HTMLDivElement>(null);
  const { act, at, asked, open, calm, paused, running, go, toggle } = useStory(stage);
  const finished = act === 'open' || act === 'sum' || act === 'whole';
  // The pile lies there late in the evening, and is finished in the morning light.
  const scene = at ?? (finished ? MORNING : NIGHT);
  const { id, tone } = MOODS[scene];
  const why = at === undefined ? TELLS[act]! : MOODS[at].why;
  const currentMood = at ?? scene;

  const onMoodKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (idx < 0) return;
    event.preventDefault();
    const next = (idx + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
    go(next);
  };

  return (
    <div id="hero" className={styles.heroWrapper} data-tone={tone} data-at={id} data-still={running || calm ? undefined : ''}>
      {/* First, or a slow phone shows a bare header before it. */}
      <Curtain />
      <div className={styles.first}>
        <div className={styles.scenes} aria-hidden="true">
          {MOODS.map((mood, index) => (
            <div key={mood.id} className={styles.scene} data-mood={mood.id} data-on={index === scene || undefined}>
              {/* The first picture is all the curtain waits for. */}
              {(index === 0 || open) && <picture>
                <source type="image/avif" srcSet={`/images/landing/hero/${mood.id}.avif`} />
                <img src={`/images/landing/hero/${mood.id}.webp`} alt="" fetchPriority={index === 0 ? 'high' : 'low'} decoding="async" />
              </picture>}
            </div>
          ))}
        </div>

        <HeaderNav onDark={tone === 'dark'} />

        <div className={styles.stage} id="explore" ref={stage}>
          <div className={styles.copy}>
            <h1 className={styles.headline}>Turn your playlists and PDFs into <em>a feed</em></h1>
            <p className={styles.line}>
              <span className={styles.wide}>Add videos and articles too, in any mix. We cut it all into short pieces, then play the one that fits you right now.</span>
              <span className={styles.hand}>Videos and articles too. We cut it all into short pieces and play the one that fits right now.</span>
            </p>
            <div className={styles.now}>
              <p className={styles.ask} id="hero-mood">Right now I’m</p>
              <div className={styles.moods} role="group" aria-labelledby="hero-mood" style={{ '--turn': `${TURN_MS}ms` } as CSSProperties} onKeyDown={onMoodKeyDown}>
                {MOODS.map((mood, index) => (
                  <button key={mood.id} type="button" aria-label={mood.label} aria-pressed={index === at} data-done={finished || (at !== undefined && index < at) || undefined} onClick={(e) => { hop(e.currentTarget); buzz(8); go(index); }}>
                    <picture>
                      <source type="image/avif" srcSet={`/images/landing/hero/mood-${mood.id}.avif`} />
                      <img src={`/images/landing/hero/mood-${mood.id}.webp`} alt="" width={240} height={240} decoding="async" />
                    </picture>
                    <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" pathLength="1" /></svg>
                  </button>
                ))}
                {!calm && <button type="button" className={styles.pause} aria-label={paused ? 'Play the example' : 'Pause the example'} onClick={toggle}>{paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}</button>}
              </div>
              <p className={styles.why} aria-live={at !== undefined && asked === at ? 'polite' : 'off'}><span key={why[1]}>{why[0]}<b>{why[1]}</b></span></p>
            </div>
          </div>
          <FeedPreview
            act={act}
            at={at}
            wait={!open}
            paused={paused}
            onPickMood={go}
            onStepMood={(by) => go((currentMood + by + MOODS.length) % MOODS.length)}
            onToggle={calm ? undefined : toggle}
          />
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
