import Image from 'next/image';
import Link from 'next/link';
import type { HomeProgress } from '../../models';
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

export function getMilestone(count: number) {
  const target = [5, 10].find((step) => count <= step) ?? Math.ceil(count / 25) * 25;
  const from = target > 25 ? target - 25 : 0;
  return { target, dots: target - from, filled: count - from, left: target - count };
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

interface ProgressHeroProps {
  progress: HomeProgress;
  hasCohorts: boolean;
}

export function ProgressHero({ progress, hasCohorts }: ProgressHeroProps) {
  const { seconds, days, lessons, pieces, startedAt } = progress;
  const noun = pieces > 0 ? 'piece' : 'lesson';
  const count = pieces || lessons;
  const started = count > 0 || seconds >= MIN_SECONDS;
  const isLong = seconds >= MIN_SECONDS;
  const milestone = getMilestone(count);

  const [tipX, tipY, base] = isLong ? [770, 196, 372] : [680, 286, 366];
  const hill = progress.hill.length > 0 ? progress.hill : [0.05, 0.25, 0.6, 1];

  return (
    <div className={styles.row}>
      <section className={styles.hero} aria-label="Your progress">
        <Image className={styles.cloudRight} src={`${WORLD}/o-cloud1.webp`} alt="" width={112} height={72} unoptimized />
        <Image className={styles.cloudLeft} src={`${WORLD}/o-cloud2.webp`} alt="" width={128} height={72} unoptimized />
        <div className={styles.scene} aria-hidden="true">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
            <path d={hillPath(hill, tipX, tipY, base)} />
          </svg>
          <i className={styles.tip} style={{ left: `${tipX / 10}%`, top: `${tipY / 4}%` }} />
          <Image
            className={styles.balloon}
            src={`${WORLD}/o-balloon.webp`}
            alt=""
            width={100}
            height={156}
            unoptimized
            style={{ left: `${tipX / 10}%`, bottom: `${100 - tipY / 4 + 3.5}%` }}
          />
          {isLong && startedAt && (
            <div className={styles.dates} style={{ width: `${tipX / 10}%` }}>
              <span>{new Date(startedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}</span>
              <span>Today</span>
            </div>
          )}
        </div>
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
              <h2>It’s quietly <em>adding up.</em></h2>
              <strong>{formatTime(seconds)}</strong>
              <p>{days > 1 ? `learned in small pockets, on ${days} different days` : 'learned already. From here it only goes up.'}</p>
            </>
          ) : (
            <>
              <h2>You’ve <em>started.</em></h2>
              <strong>{lessons > 0 ? plural(lessons, 'lesson') : plural(count, noun)}</strong>
              <p>done already. From here it only goes up.</p>
            </>
          )}
        </div>
      </section>

      <section className={styles.milestone} aria-label="Next milestone">
        <div className={styles.dots} aria-hidden="true">
          {Array.from({ length: milestone.dots }, (_, index) => (
            <i key={index} data-filled={index < milestone.filled || undefined} />
          ))}
        </div>
        <div>
          <h2>
            {count === 0 ? 'Five dots to light up.'
              : milestone.left === 0 ? `That’s ${milestone.target}!`
              : `${milestone.left} more and you’re at ${milestone.target}.`}
          </h2>
          <p>
            {count === 0 ? 'Your first finished piece lights the first one.'
              : milestone.left === 0 ? `Every dot is lit. Your next ${noun} starts a new board.`
              : `Every dot is a ${noun} you finished.`}
          </p>
        </div>
      </section>
    </div>
  );
}
