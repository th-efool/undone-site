import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { squash } from '@/src/client/feel/bursts';
import { flickThrough } from '@/src/client/feel/flickThrough';
import { buzz } from '@/src/client/feel/still';
import { Lesson, Rails, ReadDock, WatchDock } from './FeedPlayer';
import { MOODS, SOURCES, type ClipId } from './moods';
import { PLAY_MS, type Act } from './useStory';
import styles from './FeedPreview.module.css';

const vars = (values: Record<`--${string}`, number | string>) => values as CSSProperties;

/** What a clip shows while it plays, drawn on its picture (1536 by 864) and timed with its two captions. */
function Acting({ clip }: { clip: ClipId }) {
  return (
    <svg className={styles.acting} data-of={clip} viewBox="0 0 1536 864" preserveAspectRatio="xMidYMid slice">
      {clip === 'piano' && <>
        {/* Three notes climb, there is a wait, and the last one lands. */}
        <path data-key="1" d="M636 801 1245 810 1254 864H618z" /><path data-key="2" d="M660 735 1176 750 1176 804 639 792z" />
        <path data-key="3" d="M678 678 1164 690 1176 735 663 729z" /><path data-key="4" d="M705 624 1155 639 1149 690 684 675z" />
        {[0, 1, 2].map((i) => <circle key={i} style={vars({ '--i': i })} cx="900" cy="560" r="1150" />)}
      </>}
      {clip === 'bridge' && <>
        {/* The weight of the road, up the hangers into the cable, along it to the towers, and down. */}
        <path data-part="road" pathLength="1" d="M0 300 330 375 485 410 870 510 1305 620" />
        {[[560, 432, 100], [640, 452, 185], [720, 472, 290], [800, 492, 365], [880, 513, 435], [960, 533, 492]].map(([x, from, to], i) =>
          <path key={x} data-part="hang" pathLength="1" style={vars({ '--i': i })} d={`M${x} ${from}V${to}`} />)}
        <path data-part="cable" pathLength="1" d="M1040 540Q940 500 860 420 760 335 700 265 620 175 570 115 520 50 484 0" />
        <path data-part="cable" pathLength="1" d="M1040 540Q1130 505 1195 430" />
        <path data-part="tower" pathLength="1" d="M405 0V700" /><path data-part="tower" pathLength="1" d="M1215 430V680" />
      </>}
    </svg>
  );
}

/** Where a box is laid out inside `root`, whatever it is moving through. */
function place(el: HTMLElement, root: HTMLElement) {
  let x = 0, y = 0;
  for (let e: HTMLElement | null = el; e && e !== root; e = e.offsetParent as HTMLElement | null) { x += e.offsetLeft; y += e.offsetTop; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** The piece is the film: the same picture, seen through a slit where it sits in its strip, that opens up on its way to the player. */
function fly(root: HTMLElement, film: HTMLElement, slot: HTMLElement, pieces: number, home: boolean) {
  // Of a small strip only a band across the middle of the picture shows; --t is what is hidden above and below it.
  const hidden = Number(getComputedStyle(root).getPropertyValue('--t'));
  const f = place(film, root), s = place(slot, root);
  s.w -= 1; // A piece reaches 1px under the next one.
  if (!film.animate || !f.w || !s.w) return;
  const strip = s.w * pieces, gap = strip / 32, wide = Math.max(f.w, (f.h * 16) / 9), k = strip / wide;
  const left = place(slot.parentElement!, root).x - ((f.w - wide) / 2) * k;
  const top = s.y - ((f.h - (wide * 9) / 16) / 2) * k;
  const slit = [(s.y + s.h * hidden - top) / k, f.w - (s.x + s.w - gap - left) / k, f.h - (s.y + s.h * (1 - hidden) - top) / k, (s.x - left) / k];
  const clip = `inset(${slit.map((n) => `${n.toFixed(1)}px`).join(' ')} round ${(gap / k).toFixed(1)}px)`;
  const at = (scale: number, drop: number) => {
    const cx = (slit[3] + f.w - slit[1]) / 2, cy = (slit[0] + f.h - slit[2]) / 2;
    return `translate(${left - f.x + cx * (k - scale)}px, ${top - f.y + cy * (k - scale) + drop}px) scale(${scale})`;
  };
  const inStrip = { transform: at(k, 0), clipPath: clip };
  const lifted = { transform: at(k * 1.45, s.h * 0.28), clipPath: clip };
  const playing = { transform: 'translate(0px, 0px) scale(1)', clipPath: `inset(0px 0px 0px 0px round ${getComputedStyle(film).borderRadius})` };
  return film.animate(home
    ? [{ ...playing, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' }, { ...lifted, offset: 0.78, easing: 'ease-in' }, inStrip]
    : [{ ...inStrip, easing: 'ease-out' }, { ...lifted, offset: 0.34, easing: 'cubic-bezier(0.6, 0, 0.15, 1)' }, playing],
  { duration: home ? 460 : 720, fill: home ? 'forwards' : 'none' });
}

/** The four things, the cut, and the feed, which looks the way /play looks. `act` says how far the story is, `at` whose turn it is. */
export function FeedPreview({
  act,
  at,
  wait,
  paused = false,
  onPickMood,
  onStepMood,
  onToggle,
}: {
  act: Act;
  at?: number;
  wait: boolean;
  paused?: boolean;
  onPickMood?: (index: number) => void;
  onStepMood?: (by: number) => void;
  onToggle?: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const flyAnim = useRef<Animation | null>(null);
  const mood = at === undefined ? undefined : MOODS[at];
  const finished = act === 'sum' || act === 'whole' || act === 'clear' || act === 'open';

  useLayoutEffect(() => {
    if (at === undefined || (act !== 'pick' && act !== 'back') || !root.current) return;
    const film = root.current.querySelector<HTMLElement>('[data-film]'), slot = root.current.querySelector<HTMLElement>('[data-out]');
    if (film && slot) {
      flyAnim.current?.cancel();
      const anim = fly(root.current, film, slot, SOURCES[MOODS[at].source].pieces, act === 'back') ?? null;
      flyAnim.current = anim;
      if (paused) anim?.pause();
    }
  }, [act, at, paused]);

  useEffect(() => {
    const anim = flyAnim.current;
    if (!anim || anim.playState === 'finished') return;
    if (paused) anim.pause();
    else anim.play();
  }, [paused]);

  return (
    <div
      ref={root} className={styles.preview} data-act={act} data-wait={wait || undefined} style={vars({ '--ms': `${PLAY_MS}ms` })} role="img"
      data-big={mood || act === 'fold' ? undefined : ''} data-cut={act === 'pile' || act === 'whole' || act === 'clear' ? undefined : ''}
      aria-label={`An example. A playlist, a video, an article and a PDF are cut into short pieces.${mood ? ` Playing now, ${mood.lesson.minutes} minutes: ${mood.lesson.title}, from ${SOURCES[mood.source].title}.` : ''}`}
    >
      <div className={styles.sources}>
        {SOURCES.map(({ kind, size, title, pieces, clip }, c) => {
          const moodIdx = MOODS.findIndex(({ source }) => source === c);
          return (
          <div
            key={kind}
            className={styles.source}
            style={vars({ '--c': c, '--col': c % 2, '--line': c >> 1, '--n': pieces })}
            onClick={(e) => {
              if (moodIdx < 0) return;
              squash(e.currentTarget);
              buzz(8);
              onPickMood?.(moodIdx);
            }}
          >
            <div className={styles.strip}>
              {Array.from({ length: pieces }, (_, i) => {
                const turn = MOODS.findIndex(({ source, piece }) => source === c && piece === i);
                const out = turn >= 0 && turn === at;
                const done = (finished && (act !== 'open' || turn >= 0)) || (at !== undefined && turn >= 0 && turn < at);
                return (
                  <i key={i} data-clip={clip} data-out={out || undefined} data-done={done || undefined} style={vars({ '--i': i, '--late': (i * 5 + c * 3) % 11 })} />
                );
              })}
            </div>
            <div className={styles.name}>
              <small><b>{kind}</b><span> · {size}</span></small>
              <strong>{title}</strong>
            </div>
            <span className={styles.finished}><Check />Finished</span>
          </div>
          );
        })}
      </div>
      <b className={styles.blade} />

      <div
        ref={playerRef}
        className={styles.player}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch' || !onStepMood) return;
          flickThrough(e, playerRef.current, onStepMood);
        }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button, a')) return;
          onToggle?.();
        }}
      >
        <div className={styles.sides}><span className={styles.neighbour} data-clip="bridge" /><span className={styles.neighbour} data-clip="coffee" /></div>
        <Rails />
        {mood && <Playing key={mood.id} {...mood} />}
      </div>
      {mood && (
        <div key={mood.id} className={styles.drop} style={vars({ '--c': mood.source, '--i': mood.piece, '--n': SOURCES[mood.source].pieces })}>
          <i />
          <b>Playing now · {mood.lesson.minutes} min</b>
        </div>
      )}
    </div>
  );
}

function Playing({ source, lesson, watch, read }: (typeof MOODS)[number]) {
  const clip = SOURCES[source].clip;
  return (
    <>
      <div className={styles.lesson}>
        <Lesson on={2} title={lesson.title} from={lesson.from} piece={lesson.piece} minutes={lesson.minutes} watched={lesson.watched} code={lesson.code} source={SOURCES[source].title} read={!watch} />
        {watch ? <WatchDock /> : <ReadDock aloud={read?.aloud} />}
      </div>
      <div className={styles.film} data-film={watch ? 'watch' : 'read'}>
        <div className={styles.art} data-clip={clip}>{watch && <Acting clip={clip} />}</div>
        {watch?.captions.map((caption, i) => <p key={caption} style={vars({ '--i': i })}>{caption}</p>)}
        {watch && <i className={styles.progress} />}
      </div>
      {read && (
        <div className={styles.page} data-aloud={read.aloud || undefined}>
          <div>
            <h4>{read.heading}</h4>
            {read.text.map((line, i) => <p key={line}><mark style={vars({ '--i': i })}>{line}</mark></p>)}
          </div>
        </div>
      )}
    </>
  );
}
