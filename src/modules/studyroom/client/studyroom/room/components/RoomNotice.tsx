import React, { type ReactNode } from 'react';
import type { BackgroundId } from '../../types';
import RoomBackground from './RoomBackground';
import { getBackground } from '../../data/backgroundCatalog';
import ui from '../../components/ui.module.css';
import styles from './RoomNotice.module.css';

export interface RoomNoticeProps {
  backgroundId: BackgroundId;
  title: string;
  text?: string;
  /** The first action is the main one unless the screen is only waiting. */
  actions?: { label: string; onPress: () => void }[];
  busy?: boolean;
  testId?: string;
  children?: ReactNode;
}

/** Every moment outside the room itself: arriving, leaving, not being let in. */
export function RoomNotice({ backgroundId, title, text, actions = [], busy = false, testId, children }: RoomNoticeProps) {
  // Dark words on a pale scene, light ones on every other.
  const pale = getBackground(backgroundId).tone === 'day';
  return (
    <main className={styles.screen} aria-busy={busy || undefined} data-pale={pale || undefined} data-testid={testId}>
      <RoomBackground backgroundId={backgroundId} dim={!pale} />
      <div className={styles.content} role={busy ? 'status' : 'alert'}>
        <h1 className={styles.title}>{title}</h1>
        {text && <p className={styles.text}>{text}</p>}
      </div>
      {actions.length > 0 && (
        <div className={styles.actions}>
          {actions.map(({ label, onPress }, i) => (
            <button key={label} type="button" className={i === 0 && !busy ? ui.primary : ui.secondary} onClick={onPress}>
              {label}
            </button>
          ))}
        </div>
      )}
      {children}
    </main>
  );
}

export default RoomNotice;
