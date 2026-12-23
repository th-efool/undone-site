'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { OPENING, whenOpen } from '../pageOpen';
import styles from './Curtain.module.css';

/** The hole, from the rim you look over down to the last layer before the light. Radii grow by the same factor, so they read as equal steps of depth. */
// Night blue, so her mustard, red and orange are the only warm things in it besides the light. `lit` is the edge the light reaches, `shade` the shadow on the layer below.
const LAYERS = [
  { r: 92, paper: '#040920', lit: '#081030', shade: '#02051a' }, { r: 74, paper: '#070f30', lit: '#0d1a4c', shade: '#02051a' },
  { r: 59, paper: '#0b1743', lit: '#15286c', shade: '#030826' }, { r: 47.5, paper: '#122460', lit: '#203f92', shade: '#050c32' },
  { r: 38, paper: '#1d3a86', lit: '#3a68bf', shade: '#0a1648' }, { r: 31, paper: '#4a78c6', lit: '#9cc3ee', shade: '#a8481c' },
  { r: 25.5, paper: '#e8982b', lit: '#ffd27c', shade: '#d79a3c' },
];

/** Stars pricked into the dark paper near the rim: layer, angle, distance, size. */
const STARS = [
  [0, 0.5, 100, 1.5], [0, 2.7, 98, 1.1], [0, 3.5, 104, 1.6], [0, 5.9, 99, 1.2], [1, 0.2, 82, 1.2], [1, 1.25, 80, 1.7], [1, 1.75, 85, 0.8], [1, 2.2, 84, 1], [1, 3.05, 81, 1.5],
  [1, 4.2, 83, 1.2], [1, 4.6, 86, 0.8], [1, 5.1, 80, 1.7], [2, 0.35, 68, 0.8], [2, 0.75, 66, 1.2], [2, 1.75, 67, 0.9], [2, 2.6, 65, 1.5], [2, 3.1, 68, 0.8], [2, 3.7, 67, 1],
  [2, 4.65, 66, 1.4], [2, 5.15, 69, 0.8], [2, 5.7, 65, 1], [3, 1.3, 53, 0.8], [3, 2.9, 52, 0.7], [3, 4.15, 53, 0.9], [3, 6, 53, 0.7],
];

/** A circle cut by hand: never quite round, and different on every layer. */
function cut(r: number, seed: number) {
  const points = Array.from({ length: 11 }, (_, n) => {
    const angle = (n / 11) * Math.PI * 2 + seed;
    const reach = r * (1 + 0.045 * Math.sin(n * 2.4 + seed * 5) + 0.03 * Math.sin(n * 4.1 + seed * 9));
    return [Math.cos(angle) * reach, Math.sin(angle) * reach];
  });
  const at = (n: number) => points[(n + points.length) % points.length];
  const mid = (n: number) => [0, 1].map((axis) => ((at(n)[axis] + at(n + 1)[axis]) / 2).toFixed(1)).join(' ');
  return `M${mid(-1)}${points.map((point, n) => `Q${point[0].toFixed(1)} ${point[1].toFixed(1)} ${mid(n)}`).join('')}Z`;
}

/** What goes down with her: a book, a clip, a song, a page, a star. */
const THINGS = [
  <><path d="M-6-4.6C-3.6-5.6-1.4-5.2 0-3.8 1.4-5.2 3.6-5.6 6-4.6V4.2C3.6 3.2 1.4 3.6 0 5-1.4 3.6-3.6 3.2-6 4.2Z" fill="#fbf3e2" /><path d="M0-3.8V5M-4.2-2.2L-1.8-1.7M-4.2 0L-1.8.5M4.2-2.2L1.8-1.7M4.2 0L1.8.5" fill="none" /></>,
  <><rect x="-6" y="-4.4" width="12" height="8.8" rx="2" fill="#d8452f" /><path d="M-1.6-2.4L2.6 0-1.6 2.4Z" fill="#fbf3e2" /></>,
  <><path d="M-2.4 3.4V-4.4L4.4-5.8V2" fill="none" strokeWidth="2.6" /><path d="M-2.4 3.4V-4.4L4.4-5.8V2" fill="none" stroke="#fbf3e2" strokeWidth="1.3" /><ellipse cx="-3.8" cy="3.8" rx="2.1" ry="1.6" fill="#fbf3e2" /><ellipse cx="3" cy="2.4" rx="2.1" ry="1.6" fill="#fbf3e2" /></>,
  <><path d="M-4-5.6H2L4.4-3.2V5.6H-4Z" fill="#fbf3e2" /><path d="M2-5.6V-3.2H4.4M-2-1H2.4M-2 1H2.4M-2 3H.8" fill="none" /></>,
  <path key="star" d="M0-5.6L1.5-1.6 5.6-1.2 2.4 1.4 3.5 5.4 0 3.1-3.5 5.4-2.4 1.4-5.6-1.2-1.5-1.6Z" fill="#ffce63" />,
];

/**
 * The rabbit hole, shown until section 1 has all its pictures. She drifts down it inside the ring of the logo, the ring
 * closes as the pictures arrive, and then the page itself is what is at the bottom. See pageOpen.ts.
 */
export function Curtain() {
  const [gone, setGone] = useState(false);
  // Arriving from another page, React adds the script tag but the browser does not run it, so it is run here.
  useEffect(() => {
    const script = document.createElement('script');
    script.textContent = OPENING;
    document.body.append(script);
    script.remove();
    let timer = 0;
    const undo = whenOpen(() => { timer = window.setTimeout(() => setGone(true), 2600); });
    return () => { undo(); window.clearTimeout(timer); };
  }, []);
  if (gone) return null;

  return (
    <>
      <div className={styles.curtain} data-curtain="" role="status" aria-label="Loading Undone">
        <div className={styles.light} />
        {LAYERS.map(({ r, paper, lit, shade }, index) => (
          <div key={r} className={styles.layer} style={{ '--n': index, '--far': (150 / r + index * 0.25).toFixed(2) } as CSSProperties}>
            <svg viewBox="-50 -50 100 100" aria-hidden="true">
              <radialGradient id={`hole-${index}`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={r * 1.42}><stop offset="0.66" stopColor={lit} /><stop offset="1" stopColor={paper} /></radialGradient>
              <path d={cut(r, index * 1.7)} fill="none" stroke={shade} strokeOpacity={index > 4 ? 0.34 : 0.5} strokeWidth={r * 0.11} />
              <path d={`M-200-200H200V200H-200Z${cut(r, index * 1.7)}`} fill={`url(#hole-${index})`} fillRule="evenodd" stroke={index < 4 ? '#03071c' : '#0b1640'} strokeWidth="0.45" />
              <path d={cut(r * 1.035, index * 1.7)} fill="none" stroke="#fff" strokeOpacity={index > 3 ? 0.4 : 0.16} strokeWidth="0.35" />
              {STARS.map(([on, angle, far, size]) => on === index && <path key={angle} transform={`translate(${(Math.cos(angle) * far).toFixed(1)} ${(Math.sin(angle) * far).toFixed(1)}) scale(${size})`} d="M0-1.6L.3-.3 1.6 0 .3.3 0 1.6-.3.3-1.6 0-.3-.3Z" fill="#ffe6a6" />)}
            </svg>
          </div>
        )).reverse()}
        <div className={styles.things} aria-hidden="true">
          {THINGS.map((thing, index) => <i key={index} style={{ '--n': index } as CSSProperties}><svg viewBox="-7 -7 14 14"><g stroke="#0b1640" strokeWidth="0.7" strokeLinejoin="round" strokeLinecap="round">{thing}</g></svg></i>)}
        </div>
        <div className={styles.fall} aria-hidden="true">
          <svg className={styles.ring} viewBox="-25 -25 50 50"><circle r="21.6" /><circle r="21.6" pathLength={1} /><g><circle cx="21.6" r="2.1" /></g></svg>
          {['her', 'cat'].map((name) => (
            <picture key={name} className={styles[name]}>
              <source type="image/avif" srcSet={`/images/landing/fall/${name}.avif`} />
              {/* eslint-disable-next-line @next/next/no-img-element -- must be the very first picture, straight from the page */}
              <img src={`/images/landing/fall/${name}.webp`} alt="" fetchPriority="high" decoding="async" />
            </picture>
          ))}
        </div>
        <strong>UNDONE</strong>
      </div>
      <script dangerouslySetInnerHTML={{ __html: OPENING }} />
    </>
  );
}
