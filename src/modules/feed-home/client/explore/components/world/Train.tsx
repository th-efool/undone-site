/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { publishedLabel, type MapCohort } from '../../lib/catalog';
import { CohortTile } from './CohortTile';
import styles from './Train.module.css';

const ART = '/images/explore/world/';
const WAGONS_SHOWN = 8;

/** Wheel centres and radius, measured on the flatcar drawing, as fractions of its width. */
const WHEELS = { x: [0.13, 0.258, 0.739, 0.868], y: 0.047, r: 0.041 };

function Spokes({ count, r }: { count: number; r: number }) {
  return (
    <>
      <circle r={r} fill="#d9a94a" />
      <circle r={r * 0.87} fill="#0d2140" />
      {Array.from({ length: count }, (_, i) => (
        <rect key={i} x={-r * 0.05} y={-r * 0.87} width={r * 0.1} height={r * 0.87} fill="#2c5177" transform={`rotate(${(360 / count) * i})`} />
      ))}
      <circle r={r * 0.2} fill="#d9a94a" /><circle r={r * 0.09} fill="#0d2140" />
    </>
  );
}

function WagonWheels() {
  const { x, y, r } = WHEELS;
  return (
    <svg className={styles.wheels} viewBox="0 0 1000 110" aria-hidden="true">
      {x.map((cx) => (
        <g key={cx} transform={`translate(${cx * 1000} ${110 - y * 1000})`}>
          <g className={styles.wheel}><Spokes count={6} r={r * 1000} /></g>
        </g>
      ))}
      {[0, 2].map((i) => (
        <rect key={i} x={x[i] * 1000} y={110 - y * 1000 - 9} width={(x[i + 1] - x[i]) * 1000} height="18" rx="6" fill="#14294b" />
      ))}
    </svg>
  );
}

/** Wheels and rods are redrawn over the painted ones so they can move. Units match the 1356-wide drawing. */
function EngineWheels() {
  return (
    <svg className={styles.engineWheels} viewBox="0 0 1356 582" aria-hidden="true">
      <rect x="430" y="425" width="90" height="62" fill="#0f2545" /><rect x="735" y="425" width="86" height="50" fill="#0f2545" />
      {[325, 625].map((x) => (
        <g key={x} transform={`translate(${x} 462)`}><g className={styles.bigWheel}><Spokes count={12} r={117} /></g></g>
      ))}
      {[868, 1078].map((x) => (
        <g key={x} transform={`translate(${x} 514)`}><g className={styles.smallWheel}><Spokes count={8} r={65} /></g></g>
      ))}
      <g transform="translate(325 462)">
        <g className={styles.bigWheel}><g transform="translate(46 0)"><g className={styles.level}>
          <rect x="-16" y="-11" width="332" height="22" rx="11" fill="#d9a94a" stroke="#8a6524" strokeWidth="3" />
          <circle r="9" fill="#0d2140" /><circle cx="300" r="9" fill="#0d2140" />
          <g transform="translate(300 0)"><g className={styles.piston}><rect x="0" y="-8" width="262" height="16" rx="8" fill="#e6bd66" stroke="#8a6524" strokeWidth="3" /></g></g>
        </g></g></g>
      </g>
    </svg>
  );
}

export function Train({ cohorts, now }: { cohorts: MapCohort[]; now: number | null }) {
  const station = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  /** 'parked' is what the server renders and what reduced motion keeps. */
  const [stage, setStage] = useState<'parked' | 'waiting' | 'running'>('parked');
  const [visible, setVisible] = useState(false);
  const [canScroll, setCanScroll] = useState(false);
  const wagons = cohorts.slice(0, WAGONS_SHOWN);

  useEffect(() => {
    const element = station.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Only hide the train off-stage when the visitor has not already seen it standing there.
    setStage(element.getBoundingClientRect().top > window.innerHeight * 0.75 ? 'waiting' : 'running');
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
      if (entry.isIntersecting) setStage('running');
    }, { rootMargin: '0px 0px -25% 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const measure = () => setCanScroll(element.scrollWidth > element.clientWidth + 4);
    measure();
    // On a phone the engine alone fills the view, so start at the newest card. The row runs right to left.
    if (window.matchMedia('(max-width: 768px)').matches) element.scrollLeft = -270;
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [wagons.length]);

  const roll = (direction: -1 | 1) => scroller.current?.scrollBy({ left: direction * 520, behavior: 'smooth' });
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !scroller.current) return;
    drag.current = { x: event.clientX, from: scroller.current.scrollLeft, moved: false };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!drag.current || !scroller.current || event.buttons !== 1) return;
    const dx = event.clientX - drag.current.x;
    if (Math.abs(dx) > 4) drag.current.moved = true;
    scroller.current.scrollLeft = drag.current.from - dx;
  };

  return (
    <section ref={station} className={styles.station} data-stage={stage} data-visible={visible || undefined} aria-labelledby="train-heading">
      <div className={styles.head}>
        <h2 id="train-heading">Just <em>pulled in</em></h2>
        {canScroll && (
          <div className={styles.arrows}>
            <button type="button" onClick={() => roll(-1)} aria-label="Older cohorts"><ChevronLeft size={22} /></button>
            <button type="button" onClick={() => roll(1)} aria-label="Newer cohorts"><ChevronRight size={22} /></button>
          </div>
        )}
      </div>

      <div className={styles.line}>
        <div className={styles.scene} aria-hidden="true">
          <div className={styles.hills} /><div className={styles.poles} />
          <div className={styles.sleepers} /><div className={styles.railTop} />
        </div>
        <div
          ref={scroller} className={styles.scroller}
          onDragStart={(event) => event.preventDefault()} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onClickCapture={(event) => {
            if (drag.current?.moved) event.preventDefault();
            drag.current = null;
          }}
        >
          <ol className={styles.train}>
            <li className={styles.engine}>
              <span className={styles.steam} aria-hidden="true">{[0, 1, 2, 3].map((i) => <img key={i} src={`${ART}o-cloud${(i % 2) + 1}.webp`} alt="" style={{ '--i': i } as CSSProperties} />)}</span>
              <span className={styles.engineArt}><img src={`${ART}t-loco.webp`} alt="" draggable={false} /><EngineWheels /></span>
            </li>
            {wagons.map((cohort, index) => (
              <li key={cohort.id} className={styles.car} style={{ '--i': index } as CSSProperties}>
                <CohortTile cohort={cohort} badge={publishedLabel(cohort.publishedAt, now)} />
                <span className={styles.flatcar}><img src={`${ART}t-flat.webp`} alt="" draggable={false} /><WagonWheels /></span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
