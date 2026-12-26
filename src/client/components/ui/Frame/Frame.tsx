'use client';

import { useState } from 'react';
import clsx from 'clsx';
import styles from './Frame.module.css';

const WIDEST = 3;
const TALLEST = 0.55;

/** Whether a picture somebody brought is good enough to show at all. YouTube sends a grey 120px one for sizes it does not have. */
export const usable = (width: number, height: number) => width >= 320 && height > 0 && width / height <= WIDEST && width / height >= TALLEST;

/**
 * The one 16:9 frame for pictures people bring: stills, slides, Shorts, squares, banners. The whole picture is always shown, never cropped
 * or stretched; what is left of the frame is filled with a blurred copy of it. Tries `sources` in order. When none is usable, `onEmpty`
 * puts one of our painted pictures in its place.
 */
export function Frame({ sources, onEmpty, alt = '', eager, className }: { sources: string[]; onEmpty?: () => void; alt?: string; eager?: boolean; className?: string }) {
  const [step, setStep] = useState(0);
  const [fills, setFills] = useState(true);
  const src = sources[step];
  const next = () => (step + 1 < sources.length ? setStep(step + 1) : onEmpty?.());
  const check = ({ naturalWidth, naturalHeight }: HTMLImageElement) => {
    if (!usable(naturalWidth, naturalHeight)) next();
    else setFills(Math.abs(naturalWidth / naturalHeight - 16 / 9) < 0.03);
  };
  return (
    <span className={clsx(styles.frame, className)}>
      {/* eslint-disable @next/next/no-img-element -- pictures live on whatever host the source had */}
      {!fills && <img className={styles.behind} src={src} alt="" aria-hidden="true" />}
      <img
        // A picture that was there before the page woke up never says so, so it is asked once.
        key={src} ref={(image) => { if (image?.complete && !image.dataset.seen) { image.dataset.seen = '1'; check(image); } }}
        src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} referrerPolicy="no-referrer"
        onLoad={(event) => { const image = event.currentTarget; if (!image.dataset.seen) { image.dataset.seen = '1'; check(image); } }} onError={next}
      />
    </span>
  );
}
