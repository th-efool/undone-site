'use client';

import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from 'react';
import Image from 'next/image';
import { BookOpen, Circle, CircleCheck, CirclePlay, Coffee, Compass, Headphones, Maximize2, Newspaper, SkipForward, Timer, Tv, Volume2, Zap } from 'lucide-react';
import { CHANNELS, COURSE, NEXT_CLIP, SCENES } from './story';
import type { ChannelId, Clip, Kind } from './story';
import styles from './FeedPlayer.module.css';

interface FeedPlayerProps {
  scene: number;
  /** The channel the dial points at right now. */
  aim: ChannelId;
  percent: number;
  awake: boolean;
  reelRef: Ref<HTMLDivElement>;
  hold: HTMLAttributes<HTMLElement>;
  onStep: (by: 1 | -1) => void;
}

/** The same icons as the real player's channel dial. */
export const CHANNEL_ICONS: Record<ChannelId, ReactNode> = {
  default: <Circle />, spark: <Coffee />, explore: <Compass />, listen: <Headphones />, quick: <Zap />,
};
export const KIND_ICONS: Record<Kind, ReactNode> = { video: <CirclePlay />, book: <BookOpen />, article: <Newspaper /> };
const KIND_NAMES: Record<Kind, string> = { video: 'Video', book: 'From a book', article: 'Article' };
const RING = 2 * Math.PI * 18;
const IMAGES = [...SCENES.map((scene) => scene.clip.image), NEXT_CLIP.image];

/** The `/play` screen, drawn small: same header, same feed, same controls. The reel follows the day through `--feed`. */
export function FeedPlayer({ scene, aim, percent, awake, reelRef, hold, onStep }: FeedPlayerProps) {
  const { clip } = SCENES[scene];
  const channel = CHANNELS.find(({ id }) => id === aim)!;
  return (
    <div className={styles.player} data-awake={awake || undefined}>
      {aim !== 'default' && <span className={styles.channel} key={aim}>{CHANNEL_ICONS[aim]}{channel.label}</span>}

      <div className={styles.head} key={clip.part}>
        <div className={styles.lesson}>
          <p className={styles.title}>{clip.title}</p>
          <p className={styles.meta}>
            <span className={styles.source}>{KIND_ICONS[clip.kind]}{KIND_NAMES[clip.kind]}</span>
            <span>{clip.minutes} minutes</span>
          </p>
        </div>
        <span className={styles.rule} />
        <div className={styles.course}>
          <span className={styles.ring}>
            <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" /><circle cx="22" cy="22" r="18" strokeDasharray={RING} strokeDashoffset={RING * (1 - percent / 100)} /></svg>
            <Tv />
          </span>
          <p>from her pile<b>{COURSE.title}</b></p>
        </div>
      </div>

      <div ref={reelRef} className={styles.reel} {...hold}>
        {IMAGES.map((image, index) => {
          const own = SCENES[index];
          const playing = index === scene && index > 0;
          return (
            <div key={image} className={styles.slide} style={{ '--at': index } as CSSProperties} data-on={index === scene || undefined}>
              {own && own.clip.kind !== 'video' ? <Page clip={own.clip} reading={playing && awake} /> : <Image src={image} alt="" fill sizes="(max-width: 768px) 90vw, 50vw" draggable={false} />}
              {playing && awake && own.clip.kind === 'video' && (
                <div className={styles.captions} style={{ '--lines': own.clip.captions.length } as CSSProperties}>
                  {own.clip.captions.map((line, n) => <p key={line} style={{ '--line': n } as CSSProperties}>{line}</p>)}
                </div>
              )}
              {index === 0 && <span className={styles.stalled}>{own.clip.minutes} minutes</span>}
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

      <div className={styles.dial} aria-hidden="true">
        <div className={styles.orbit}>
          <i className={styles.spoke} />
          {CHANNELS.map(({ id, label, means }, index) => (
            <span key={id} data-aim={id === aim || undefined} data-hub={index === 0 || undefined} style={{ '--spot': `${index * 90 - 180}deg` } as CSSProperties}>
              <b>{CHANNEL_ICONS[id]}</b>{means}<small>{label}</small>
            </span>
          ))}
          <i className={styles.finger} />
        </div>
      </div>
    </div>
  );
}

/** A written piece, as the real player shows it. A book page is being read out: the line being spoken is tinted. */
function Page({ clip, reading }: { clip: Clip; reading: boolean }) {
  return (
    <div className={styles.page} data-kind={clip.kind} data-reading={reading || undefined} style={{ '--lines': clip.captions.length } as CSSProperties}>
      <p className={styles.heading}>{clip.title}</p>
      {clip.captions.map((line, n) => <p key={line} style={{ '--line': n } as CSSProperties}>{line}</p>)}
      {clip.kind === 'book' && <span><Volume2 /><i /><i /><i /><i /><i />reading to her</span>}
    </div>
  );
}
