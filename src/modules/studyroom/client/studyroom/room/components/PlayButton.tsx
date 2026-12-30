'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { buzz, swallowClick } from '@/src/client/feel/still';
import type { RoomLook } from '../../hooks/useRoomLook';
import styles from '../RoomStage.module.css';

const PER_PX = 0.6;
const kept = (volume: number) => Math.max(0, Math.min(100, Math.round(volume)));

/** Plays and pauses. Pushed up or down, or with the wheel over it, it is louder or quieter; the slider for it is in Music. */
export function PlayButton({ look }: { look: RoomLook }) {
  const plays = look.soundOn || look.musicOn;
  const [turning, setTurning] = useState(false);
  const calm = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(calm.current), []);
  const rest = () => { clearTimeout(calm.current); calm.current = setTimeout(() => setTurning(false), 700); };

  const press = (event: React.PointerEvent) => {
    if (event.button) return;
    const { pointerId, clientY } = event;
    const was = look.volume;
    let [on, now] = [false, was];
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const up = clientY - next.clientY;
      if (!on) {
        if (Math.abs(up) < 10) return;
        on = true;
        clearTimeout(calm.current);
        setTurning(true);
      }
      const to = kept(was + (up - Math.sign(up) * 10) * PER_PX);
      if (to === now) return;
      if (to === 0 || to === 100) buzz(8);
      now = to;
      look.setVolume(to);
    };
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!on) return;
      swallowClick();
      if (next.type === 'pointercancel') look.setVolume(was);
      rest();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return (
    <button
      type="button" className={styles.play} onClick={look.togglePlay} aria-label={plays ? 'Pause the sound' : 'Play the sound'} data-plays={plays || undefined} data-turning={turning || undefined}
      style={{ '--volume': `${look.volume}%` } as React.CSSProperties} onPointerDown={press}
      onWheel={(event) => { look.setVolume(kept(look.volume - Math.sign(event.deltaY) * 5)); setTurning(true); rest(); }}
    >
      {plays ? <Pause size={18} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Play size={18} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
      {turning && <span className={styles.volume} aria-hidden="true"><i />{look.volume}</span>}
    </button>
  );
}
