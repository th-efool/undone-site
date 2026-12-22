import React, { type ReactNode } from 'react';
import type { BackgroundId } from '../../types';
import RoomBackground from './RoomBackground';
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
  return (
    <main className={styles.screen} aria-busy={busy || undefined} data-testid={testId}>
      <RoomBackground backgroundId={backgroundId} />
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
