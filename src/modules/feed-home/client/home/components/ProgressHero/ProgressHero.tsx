'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { HomeProgress } from '../../models';
import { MilestoneBoard, getMilestone } from './MilestoneBoard';
import { SCENES, pickLook, type Look, type Weather } from './progressLook';
import styles from './ProgressHero.module.css';

const WORLD = '/images/explore/world';
const WIDTH = 1000;
const HEIGHT = 400;
/** Below this, a count of lessons says more than a handful of minutes. */
const MIN_SECONDS = 600;

/** A smooth line through the points that never dips between them. */
export function hillPath(hill: number[], tipX: number, tipY: number, base: number) {
  const points: Array<[number, number]> = [
    [0, base],
    ...hill.map((share, index): [number, number] => [
      60 + ((tipX - 60) * index) / Math.max(1, hill.length - 1),
      base - (base - tipY) * share,
    ]),
  ];
  const rise = (index: number) => (points[index + 1][1] - points[index][1]) / (points[index + 1][0] - points[index][0]);
  const slope = (index: number) => {
    if (index === 0 || index === points.length - 1) return 0;
    const [before, after] = [rise(index - 1), rise(index)];
    return Math.max((before + after) / 2, 3 * Math.max(before, after));
  };
  let path = `M0,${base}`;
  for (let index = 1; index < points.length; index += 1) {
    const [[x0, y0], [x1, y1]] = [points[index - 1], points[index]];
    const third = (x1 - x0) / 3;
    path += ` C${x0 + third},${y0 + slope(index - 1) * third} ${x1 - third},${y1 - slope(index) * third} ${x1},${y1}`;
  }
  return `${path} C${tipX + 60},${tipY} ${WIDTH - 60},${tipY + 14} ${WIDTH},${tipY + 18} V${HEIGHT} H0Z`;
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
const vars = (values: Record<string, string | number>) => values as CSSProperties;
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

const STARS = [[44, 12], [51, 30], [57, 8], [63, 22], [69, 36], [74, 10], [81, 26], [87, 7], [93, 19], [97, 38], [48, 46], [60, 48]];
const FALLING: Weather[] = ['snow', 'petals', 'leaves', 'confetti'];

function Sky({ night, weather }: { night?: boolean; weather: Weather | null }) {
  return (
    <div className={styles.sky} aria-hidden="true">
      {night ? (
        <>
          {STARS.map(([x, y], index) => <i key={index} className={styles.star} style={vars({ left: `${x}%`, top: `${y}%`, '--i': index })} />)}
          <i className={styles.shooting} />
        </>
      ) : (
        <>
          <Image data-essential className={styles.cloudRight} src={`${WORLD}/o-cloud1.webp`} alt="" width={112} height={72} unoptimized />
          <Image data-essential className={styles.cloudLeft} src={`${WORLD}/o-cloud2.webp`} alt="" width={128} height={72} unoptimized />
        </>
      )}
      {weather === 'sun' && <i className={styles.sun} />}
      {weather === 'fireworks' && [[56, 24], [76, 14], [92, 30]].map(([x, y], index) => (
        <svg key={index} className={styles.burst} viewBox="-50 -50 100 100" style={vars({ left: `${x}%`, top: `${y}%`, '--i': index })}>
          {Array.from({ length: 12 }, (_, ray) => <path key={ray} d="M0,-18V-44" transform={`rotate(${ray * 30})`} />)}
        </svg>
      ))}
    </div>
  );
}

interface ProgressHeroProps {
  progress: HomeProgress;
  hasCohorts: boolean;
  /** Defaults to today's look. */
  look?: Look;
}

export function ProgressHero({ progress, hasCohorts, look: givenLook }: ProgressHeroProps) {
  const { seconds, days, lessons, pieces, startedAt } = progress;
  const noun = pieces > 0 ? 'piece' : 'lesson';
  const count = pieces || lessons;
  const started = count > 0 || seconds >= MIN_SECONDS;
  const isLong = seconds >= MIN_SECONDS;
  const look = givenLook ?? pickLook(progress, { count, isLong, boardFull: count > 0 && getMilestone(count).left === 0 });
  const scene = SCENES[look.scene];

  const [tipX, tipY, base] = isLong ? [770, 196, 372] : [680, 286, 366];
  const hill = progress.hill.length > 0 ? progress.hill : [0.05, 0.25, 0.6, 1];
  const ground = hillPath(hill, tipX, tipY, base);
  const surface = ground.slice(0, ground.indexOf(' V'));
  // The balloon hangs over today; everything else stands on the flat ground just past it.
  const flies = look.scene === 'balloon';
  const standX = (tipX + WIDTH) / 2;

  const surfaceRef = useRef<SVGPathElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  // The train drives up the learner's own hill, from the first day to today.
  useEffect(() => {
    const [path, art] = [surfaceRef.current, artRef.current];
    if (look.scene !== 'train' || !path || !art?.parentElement || !('getPointAtLength' in path)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { width, height } = art.parentElement.getBoundingClientRect();
    const length = path.getTotalLength();
    const stops = [];
    for (let step = 0; step <= 60; step += 1) {
      const [at, ahead] = [path.getPointAtLength((length * step) / 60), path.getPointAtLength((length * step) / 60 + 4)];
      if (at.x > standX) break;
      const angle = Math.atan2((ahead.y - at.y) * (height / HEIGHT), (ahead.x - at.x) * (width / WIDTH));
      stops.push({ left: `${at.x / 10}%`, bottom: `${100 - at.y / 4}%`, rotate: `${angle}rad` });
    }
    const drive = art.animate(stops, { duration: 3200, easing: 'cubic-bezier(0.35, 0, 0.2, 1)' });
    return () => drive.cancel();
  }, [look.scene, surface, standX]);

  return (
    <div className={styles.row}>
      <section
        className={styles.hero}
        aria-label="Your progress"
        data-scene={look.scene}
        data-night={scene.night || undefined}
        style={vars({ '--sky': scene.sky, '--ground': scene.ground, '--on-ground': scene.onGround })}
      >
        <Sky night={scene.night} weather={look.weather} />
        <div className={styles.scene} aria-hidden="true">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
            <path className={styles.ground} d={ground} />
            <path ref={surfaceRef} className={styles.surface} data-snow={look.weather === 'snow' || undefined} d={surface} />
          </svg>
          <i className={styles.tip} style={{ left: `${tipX / 10}%`, top: `${tipY / 4}%` }} />
          <div
            ref={artRef}
            className={flies ? styles.flying : styles.standing}
            style={vars({
              '--h': `${scene.height}px`,
              aspectRatio: scene.size.join(' / '),
              left: flies ? `${tipX / 10}%` : `min(${standX / 10}%, 100% - 60px)`,
              bottom: flies ? `${100 - tipY / 4 + 3.5}%` : `${100 - (tipY + 13) / 4}%`,
            })}
          >
            {look.scene === 'lighthouse' && <i className={styles.beam} />}
            <Image data-essential className={styles.art} src={`${WORLD}/${scene.art}.webp`} alt="" width={scene.size[0]} height={scene.size[1]} unoptimized />
            {scene.rising?.signs.map((sign, index) => (
              <span
                key={index}
                className={styles.rising}
                data-smoke={sign === '' || undefined}
                style={vars({ left: `${scene.rising!.from[0]}%`, top: `${scene.rising!.from[1]}%`, '--i': index })}
              >
                {sign}
              </span>
            ))}
          </div>
          {isLong && startedAt && (
            <div className={styles.dates} style={{ width: `${tipX / 10}%` }}>
              <span>{new Date(startedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}</span>
              <span>Today</span>
            </div>
          )}
        </div>
        {look.weather && FALLING.includes(look.weather) && (
          <div className={styles.falling} data-kind={look.weather} aria-hidden="true">
            {Array.from({ length: 16 }, (_, index) => (
              <i key={index} style={vars({ left: `${(index * 61 + 7) % 100}%`, '--i': index, '--size': 0.7 + ((index * 7) % 5) / 8, '--time': `${7 + ((index * 5) % 6)}s` })} />
            ))}
          </div>
        )}
        <div className={styles.text}>
          {!started ? (
            <>
              <h2>It all starts <em>small.</em></h2>
              <p>Finish one piece and this hill begins to grow.</p>
              <Link href={hasCohorts ? '/play' : '/explore'} className={styles.action}>
                {hasCohorts ? 'Open your feed' : 'Find something to learn'}
              </Link>
            </>
          ) : isLong ? (
            <>
              <h2>{look.line[0]} <em>{look.line[1]}</em></h2>
              <strong>{formatTime(seconds)}</strong>
              <p>{days > 1 ? `learned in small pockets, on ${days} different days` : 'learned already. From here it only goes up.'}</p>
            </>
          ) : (
            <>
              <h2>{look.line[0]} <em>{look.line[1]}</em></h2>
              <strong>{lessons > 0 ? plural(lessons, 'lesson') : plural(count, noun)}</strong>
              <p>done already. From here it only goes up.</p>
            </>
          )}
        </div>
      </section>

      <MilestoneBoard board={look.board} count={count} noun={noun} />
    </div>
  );
}
