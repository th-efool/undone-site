'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Image from 'next/image';
import { pace, SETTLE, SPRING, play, still } from '@undone/notes-board/feel';
import { buzz, swallowClick } from '@/src/client/feel/still';
import type { BackgroundId } from '../../types';
import { getBackground, SCENE_BACKGROUNDS } from '../../data/backgroundCatalog';
import styles from './RoomBackground.module.css';

export interface RoomBackgroundProps {
  backgroundId: BackgroundId;
  onImageError?: (id: BackgroundId) => void;
  /** Pushing the scene aside brings the one next to it. */
  onStep?: (id: BackgroundId) => void;
  /** Words stand right on the scene. */
  dim?: boolean;
}

const RECENT_MS = 700;
const beside = (id: BackgroundId, by: number) => {
  const at = SCENE_BACKGROUNDS.findIndex((one) => one.id === id);
  const count = SCENE_BACKGROUNDS.length;
  return SCENE_BACKGROUNDS[at < 0 ? (by > 0 ? 0 : count - 1) : (at + by + count) % count].id;
};

export function RoomBackground({ backgroundId, onImageError, onStep, dim }: RoomBackgroundProps) {
  const [previousId, setPreviousId] = useState<BackgroundId | null>(null);
  const [failedIds, setFailedIds] = useState<Set<BackgroundId>>(() => new Set());
  // Stored in state to avoid reading mutable ref during render
  const [initialId] = useState<BackgroundId>(() => backgroundId);
  const [pushing, setPushing] = useState(false);
  // The ones beside it come small and early, so that there is something to see at the first push.
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setCalm(true), 2500);
    return () => clearTimeout(timer);
  }, []);
  const [shownId, setShownId] = useState(backgroundId);
  if (shownId !== backgroundId) {
    setShownId(backgroundId);
    setPreviousId(pushing ? null : shownId);
    setPushing(false);
  }
  const box = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const pressed = useRef({ x: 0, y: 0, at: -RECENT_MS });

  useEffect(() => {
    const note = (event: PointerEvent) => { pressed.current = { x: event.clientX, y: event.clientY, at: performance.now() }; };
    window.addEventListener('pointerup', note, true);
    return () => window.removeEventListener('pointerup', note, true);
  }, []);

  // The new scene opens where it was picked. One that somebody else picked just comes up.
  useLayoutEffect(() => {
    if (!previousId) return;
    const layer = strip.current?.querySelector<HTMLElement>(`[data-layer="${backgroundId}"]`);
    const { left, width, height } = box.current!.getBoundingClientRect();
    const { y, at } = pressed.current;
    const x = pressed.current.x - left;
    const here = performance.now() - at < RECENT_MS;
    const shut = here ? { clipPath: `circle(0px at ${x}px ${y}px)` } : { opacity: 0 };
    const wide = here ? { clipPath: `circle(${Math.hypot(Math.max(x, width - x), Math.max(y, height - y))}px at ${x}px ${y}px)` } : { opacity: 1 };
    let opening: Animation | undefined;
    let begun = false;
    const done = () => setPreviousId(null);
    const open = () => {
      if (begun) return;
      begun = true;
      clearTimeout(late);
      opening = play(layer, [shut, wide], here ? 640 : 420, 'cubic-bezier(0.5, 0, 0.2, 1)');
      if (layer) Object.assign(layer.style, { clipPath: '', opacity: '' });
      if (opening) opening.onfinish = done; else done();
    };
    // A picture that has not come yet would open as an empty colour.
    const late = setTimeout(open, 1500);
    const image = layer?.querySelector('img');
    if (!image || image.complete || still()) open();
    else {
      Object.assign(layer!.style, shut);
      image.addEventListener('load', open);
      image.addEventListener('error', open);
    }
    return () => {
      clearTimeout(late);
      image?.removeEventListener('load', open);
      image?.removeEventListener('error', open);
      if (opening) opening.onfinish = null;
      opening?.cancel();
      if (layer) Object.assign(layer.style, { clipPath: '', opacity: '' });
    };
  }, [backgroundId, previousId]);

  const now = useRef({ backgroundId, onStep });
  useEffect(() => { now.current = { backgroundId, onStep }; });
  const can = Boolean(onStep);
  useEffect(() => {
    const room = box.current?.parentElement;
    const film = strip.current;
    if (!can || !room || !film) return;
    let clean = () => {};
    let busy = false;
    const down = (event: PointerEvent) => {
      // Only the bare scene, and not the very edges: those are the phone's own way back.
      if (event.target !== room || event.button || busy || (event.pointerType === 'touch' && (event.clientX < 20 || event.clientX > innerWidth - 20))) return;
      const { pointerId, clientX, clientY } = event;
      const speed = pace();
      let [by, on] = [0, false];
      const move = (next: PointerEvent) => {
        if (next.pointerId !== pointerId) return;
        const x = next.clientX - clientX;
        if (!on) {
          if (Math.abs(x) < 10) return;
          if (Math.abs(x) < Math.abs(next.clientY - clientY)) { clean(); return; }
          on = true;
          setPushing(true);
        }
        by = x;
        speed.add(next.clientX, 0, next.timeStamp);
        film.style.transform = `translateX(${by}px)`;
      };
      const end = (next: PointerEvent) => {
        if (next.pointerId !== pointerId) return;
        clean();
        if (!on) return;
        swallowClick();
        const [vx] = speed.now(next.timeStamp);
        const go = next.type === 'pointerup' && (Math.abs(by) > Math.min(150, room.offsetWidth * 0.28) || (Math.abs(vx) > 0.45 && Math.sign(vx) === Math.sign(by)));
        const from = `translateX(${by}px)`;
        const way = -Math.sign(by);
        const land = () => {
          busy = false;
          if (go) flushSync(() => now.current.onStep?.(beside(now.current.backgroundId, way)));
          setPushing(false);
          film.style.transform = '';
        };
        if (go) buzz(8);
        if (still() || !film.animate) return land();
        busy = true;
        const flight = go
          ? film.animate([{ transform: from }, { transform: `translateX(${-way * 100}%)` }], { duration: 340, easing: SETTLE, fill: 'forwards' })
          : film.animate([{ transform: from }, { transform: 'none' }], { duration: 340, easing: SPRING, fill: 'forwards' });
        flight.onfinish = () => { land(); flight.cancel(); };
      };
      clean = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    };
    room.addEventListener('pointerdown', down);
    return () => { clean(); room.removeEventListener('pointerdown', down); };
  }, [can]);

  const handleImageError = (id: BackgroundId) => {
    setFailedIds((prev) => new Set(prev).add(id));
    onImageError?.(id);
  };

  const renderLayer = (id: BackgroundId, side = 0) => {
    const bg = getBackground(id);
    const look = { objectFit: 'cover', objectPosition: bg.focal || 'center', '--focal-narrow': bg.focalNarrow ?? bg.focal } as React.CSSProperties;
    return (
      <div key={id} className={styles.layer} data-layer={id} style={side ? { left: `${side * 100}%`, right: `${side * -100}%` } : undefined}>
        <div className={styles.gradientBase} style={{ background: bg.gradient }} />
        {bg.image && (
          <div className={`${styles.image} ${failedIds.has(id) ? styles.imageHidden : ''}`}>
            {/* The same small file as in the scene picker. */}
            <Image src={bg.image} alt="" fill unoptimized loading="eager" sizes="180px" className={styles.early} style={look} />
            {(!side || pushing) && <Image
              className={styles.sharp}
              onLoad={(event) => { event.currentTarget.style.opacity = '1'; }}
              src={bg.image}
              alt=""
              fill
              unoptimized
              priority={id === initialId}
              loading={id === initialId ? undefined : 'eager'}
              sizes="(max-width: 768px) 178vh, 100vw"
              style={look}
              onError={() => handleImageError(id)}
            />}
          </div>
        )}
        {side !== 0 && <span className={styles.label} data-side={side}>{bg.label}</span>}
      </div>
    );
  };

  const currentBg = getBackground(backgroundId);

  return (
    <div ref={box} className={styles.backgroundContainer} aria-hidden="true">
      <div ref={strip} className={styles.strip}>
        {previousId && previousId !== backgroundId && renderLayer(previousId)}
        {(pushing || calm) && beside(backgroundId, -1) !== previousId && renderLayer(beside(backgroundId, -1), -1)}
        {renderLayer(backgroundId)}
        {(pushing || calm) && beside(backgroundId, 1) !== previousId && renderLayer(beside(backgroundId, 1), 1)}
      </div>

      {currentBg.image && (dim || !currentBg.tone) && <div className={styles.baseScrim} />}
      {currentBg.extraScrim > 0 && (
        <div
          className={styles.extraScrim}
          style={{ backgroundColor: `rgba(0, 0, 0, ${currentBg.extraScrim})` }}
        />
      )}
    </div>
  );
}

export default React.memo(RoomBackground);
