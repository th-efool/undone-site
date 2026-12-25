/* eslint-disable @next/next/no-img-element */
import type { Topic } from '@/src/modules/feed-home/shared/explore/topics';
import styles from './Label.module.css';

/** The curves the words follow. Rendered once per page. */
export function LabelDefs() {
  return (
    <svg width="0" height="0" className={styles.defs} aria-hidden="true">
      <defs>
        <path id="label-top" d="M100 100m-73 0a73 73 0 0 1 146 0" />
        <path id="label-bottom" d="M100 100m-84 0a84 84 0 0 0 168 0" />
      </defs>
    </svg>
  );
}

/** A luggage label: the place's landmark inside a ring with its name. `pressed` is the empty spot waiting for it. */
export function Label({ topic, note, pressed = false, progress = 0 }: { topic: Topic; note?: string; pressed?: boolean; progress?: number }) {
  return (
    <span className={pressed ? styles.pressed : styles.label}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle className={styles.paper} cx="100" cy="100" r="98" />
        <circle className={styles.ring} cx="100" cy="100" r="92" />
        <circle className={styles.window} cx="100" cy="100" r="65" />
        <text className={styles.name}><textPath href="#label-top" startOffset="50%">{topic.label}</textPath></text>
        {note && <text className={styles.note}><textPath href="#label-bottom" startOffset="50%">{note}</textPath></text>}
        {progress > 0 && <circle className={styles.progress} cx="100" cy="100" r="95" pathLength={100} strokeDasharray={`${progress * 100} 100`} transform="rotate(-90 100 100)" />}
      </svg>
      <img src={topic.landmark} alt="" loading="lazy" draggable={false} />
    </span>
  );
}
