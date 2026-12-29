'use client';

import { useEffect } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { focusTimer, useCountdown, useFocus, type Focus } from '../tasks/focusTimer';
import styles from './TasksPanel.module.css';

function Running({ focus, onOpen }: { focus: Focus; onOpen: () => void }) {
  const left = useCountdown(focus);
  const paused = focus.endsAt === null;
  useEffect(() => {
    const title = document.title;
    return () => { document.title = title; };
  }, []);
  useEffect(() => {
    if (!paused) document.title = `${left}  ${focus.title}`;
  }, [left, paused, focus.title]);
  return (
    <div className={styles.focus} data-paused={paused || undefined}>
      <button type="button" className={styles.focusTask} title={focus.title} onClick={onOpen}>
        <b role="timer">{left}</b>
        <span>{focus.title}</span>
      </button>
      <button type="button" aria-label={paused ? 'Go on' : 'Pause'} title={paused ? 'Go on' : 'Pause'} onClick={focusTimer.toggle}>
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </button>
      <button type="button" aria-label="Stop the timer" title="Stop" onClick={focusTimer.stop}>
        <X size={14} />
      </button>
    </div>
  );
}

/** The timer of the task being worked on, wherever one is in Notes. */
export function FocusPill({ onOpen }: { onOpen: () => void }) {
  const focus = useFocus();
  return focus && <Running focus={focus} onOpen={onOpen} />;
}
