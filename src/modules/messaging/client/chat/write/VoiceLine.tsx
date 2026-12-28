'use client';

import { ArrowUp, ChevronLeft, Square, Trash2 } from 'lucide-react';
import { Voice } from '../room/Voice';
import { minutes } from '../words';
import type { useRecorder } from '@/src/client/hooks/useRecorder';
import styles from './WriteLine.module.css';

/** The writing line while I speak. Held: let go to send, slide away to throw it away. Locked: stop to listen first, or send. */
export function VoiceLine({ recorder, held, slide, onSend }: { recorder: ReturnType<typeof useRecorder>; held: boolean; slide: number; onSend: () => void }) {
  const { state, levels, seconds, recorded, stop, cancel } = recorder;
  return (
    <div className={styles.speaking} role="group" aria-label="Voice message">
      {!held && <button type="button" className={styles.icon} aria-label="Throw it away" title="Throw it away" onClick={cancel}><Trash2 aria-hidden="true" /></button>}
      {recorded ? <div className={styles.listen}><Voice url={recorded.url} seconds={recorded.seconds} wave={recorded.wave} /></div> : (
        <>
          <i className={styles.red} data-on={state === 'on' || undefined} />
          <span className={styles.clock} role="timer">{state === 'asking' ? 'One moment…' : minutes(seconds)}</span>
          <span className={styles.live} aria-hidden="true">{levels.map((level, index) => <i key={index} style={{ height: `${10 + level * 90}%` }} />)}</span>
          {held && <span className={styles.slide} style={{ transform: `translateX(${Math.min(0, slide / 2)}px)` }}><ChevronLeft aria-hidden="true" />Slide to cancel</span>}
        </>
      )}
      {!held && state === 'on' && <button type="button" className={styles.icon} aria-label="Stop and listen" title="Stop and listen" onClick={() => void stop()}><Square aria-hidden="true" fill="currentColor" /></button>}
      {!held && <button type="button" className={styles.send} aria-label="Send voice message" disabled={state === 'asking'} onClick={onSend}><ArrowUp aria-hidden="true" /></button>}
    </div>
  );
}
