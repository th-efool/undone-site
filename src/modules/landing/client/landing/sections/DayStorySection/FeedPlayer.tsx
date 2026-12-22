'use client';

import type { HTMLAttributes, Ref } from 'react';
import Image from 'next/image';
import { CircleCheck, Maximize2, SkipForward, Timer, Tv, Volume2 } from 'lucide-react';
import { COURSE, NEXT_CLIP, PARTS, SCENES } from './story';
import styles from './FeedPlayer.module.css';

interface FeedPlayerProps {
  scene: number;
  percent: number;
  awake: boolean;
  reelRef: Ref<HTMLDivElement>;
  hold: HTMLAttributes<HTMLElement>;
  onStep: (by: 1 | -1) => void;
}

const RING = 2 * Math.PI * 18;
const IMAGES = [...SCENES.map((scene) => scene.clip.image), NEXT_CLIP.image];

/** The `/play` screen, drawn small: same header, same feed, same controls. The reel follows the day through `--feed`. */
export function FeedPlayer({ scene, percent, awake, reelRef, hold, onStep }: FeedPlayerProps) {
  const { clip } = SCENES[scene];
  return (
    <div className={styles.player} data-awake={awake || undefined}>
      <div className={styles.dashes} aria-hidden="true">
        {IMAGES.map((image, index) => <i key={image} data-now={index === scene || undefined} data-done={index < scene || undefined} />)}
      </div>

      <div className={styles.head} key={clip.part}>
        <div className={styles.lesson}>
          <p className={styles.title}>{clip.title}</p>
          <p className={styles.meta}>
            <span className={styles.source}><svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" rx="5" fill="#ff0000" /><path d="m11 5.5 8 4.5-8 4.5z" fill="#fff" /></svg>YouTube</span>
            <b className={styles.fit}>{clip.fit}</b>
            <span>Chunk {clip.part} of {PARTS.length}</span>
            <span>00:00 - {String(clip.minutes).padStart(2, '0')}:00</span>
          </p>
        </div>
        <span className={styles.rule} />
        <div className={styles.course}>
          <span className={styles.ring}>
            <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" /><circle cx="22" cy="22" r="18" strokeDasharray={RING} strokeDashoffset={RING * (1 - percent / 100)} /></svg>
            <Tv />
          </span>
          <p><b>S1:E1</b>{COURSE.title}</p>
        </div>
      </div>

      <div ref={reelRef} className={styles.reel} {...hold}>
        {IMAGES.map((image, index) => {
          const own = SCENES[index];
          const playing = index === scene && index > 0;
          return (
            <div key={image} className={styles.slide} style={{ '--at': index } as React.CSSProperties} data-on={index === scene || undefined}>
              <Image src={image} alt="" fill sizes="(max-width: 768px) 90vw, 50vw" draggable={false} />
              {playing && awake && (
                <div className={styles.captions} style={{ '--lines': own.clip.captions.length } as React.CSSProperties}>
                  {own.clip.captions.map((line, n) => <p key={line} style={{ '--line': n } as React.CSSProperties}>{line}</p>)}
                </div>
              )}
              {index === 0 && <span className={styles.stalled}>Stopped at {COURSE.stoppedAt}</span>}
              <i className={styles.progress} data-run={playing && awake || undefined} data-stalled={index === 0 || undefined} />
            </div>
          );
        })}
      </div>

      <div className={styles.controls}>
        <span className={styles.round}><Maximize2 /></span>
        <span className={styles.volume}><Volume2 /><i /></span>
        <span className={styles.round}><CircleCheck /></span>
        <button type="button" className={styles.round} aria-label="Next moment" onClick={() => onStep(1)}><SkipForward /></button>
        <span className={styles.speed}><Timer />1x</span>
      </div>
      <i className={styles.map} data-slot="map" />
    </div>
  );
}
