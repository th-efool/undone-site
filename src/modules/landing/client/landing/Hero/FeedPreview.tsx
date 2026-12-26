import type { CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, BookOpen, Camera, Check, Compass, Home, Maximize, MessageCircle, Mic, Pause, Pen, Play, SkipForward, StickyNote, Tv, Volume2 } from 'lucide-react';
import { MOODS, SOURCES } from './moods';
import styles from './FeedPreview.module.css';

const PAGE = 'What a price is really telling you. A price looks like a number on a tag. It is closer to a message, sent by thousands of people who never meet. When frost ruins a harvest in one country, nobody has to telephone every café. The price of beans goes up, and everyone hears it at once. Farmers plant more. Drinkers buy less.';
const vars = (values: Record<`--${string}`, number>) => values as CSSProperties;

/** Long things on top, cut up. One piece drops out and plays in the feed, which looks the way /play looks. */
export function FeedPreview({ at }: { at: number }) {
  const { id, source, piece, lesson, watch, read } = MOODS[at];
  return (
    <div className={styles.preview} role="img" aria-label={`An example. A playlist, a video, an article and a PDF are cut into short pieces. Playing now, ${lesson.minutes} minutes: ${lesson.title}, from ${SOURCES[source].title}.`}>
      <div className={styles.sources}>
        {SOURCES.map(({ kind, size, title, pieces, clip }, c) => (
          <div key={kind} className={styles.source}>
            <small><b>{kind}</b><span> · {size}</span></small>
            <strong>{title}</strong>
            <div className={styles.strip} style={vars({ '--n': pieces })}>
              {Array.from({ length: pieces }, (_, i) => (
                <i key={i} data-clip={clip} data-lit={c === source && i === piece || undefined} style={vars({ '--i': i })}>
                  {clip ? null : <u>{PAGE}</u>}
                </i>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div key={id} className={styles.drop} style={vars({ '--c': source, '--i': piece, '--n': SOURCES[source].pieces })}>
        <i />
        <b>Playing now · {lesson.minutes} min</b>
      </div>

      <div className={styles.player}>
        <div className={styles.lesson} key={id}>
          <span className={styles.neighbour} data-clip="bridge" /><span className={styles.neighbour} data-clip="coffee" />
          <div className={styles.caps}>{Array.from({ length: 8 }, (_, i) => <i key={i} data-state={i < 2 ? 'done' : i === 2 ? 'now' : undefined} />)}</div>
          <div className={styles.head}>
            <div className={styles.what}>
              <h3>{lesson.title}</h3>
              <p>{watch ? <em><Play fill="currentColor" /></em> : <BookOpen />}{lesson.from}<s />{lesson.piece}<s />{lesson.minutes} min</p>
            </div>
            <hr />
            <div className={styles.show}>
              <span>
                <svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" /><circle cx="22" cy="22" r="20" strokeDasharray={`${1.257 * lesson.watched} 126`} /></svg>
                {watch ? <Tv /> : <BookOpen />}
              </span>
              <p><b>{lesson.code}</b>{SOURCES[source].title}</p>
            </div>
          </div>
          {watch && <>
            <div className={styles.film} data-clip={watch.clip}><p>{watch.caption}</p><i style={{ width: `${lesson.watched}%` }} /></div>
            <div className={styles.dock}>
              <span><Maximize /></span>
              <span><Volume2 /><svg className={styles.wedge} viewBox="0 0 66 16"><path d="M0 9 66 0v16L0 11z" /><path d="M0 9 44 3v11.3L0 11z" /></svg></span>
              <span><Check /></span><span><SkipForward /></span><span>1x</span>
            </div>
          </>}
          {read && <>
            <div className={styles.page}>
              <h4>{read.heading}</h4>
              {read.text.map((line, i) => <p key={line}>{i === read.marked ? <mark>{line}</mark> : line}</p>)}
            </div>
            <div className={styles.readDock}>
              <i style={{ width: `${lesson.watched}%` }} />
              <span><ArrowLeft /></span>
              <span data-on={read.aloud}>{read.aloud ? <><Pause fill="currentColor" />Listening 1×</> : <><Volume2 />Listen</>}</span>
              <span>Aa</span><span><Bookmark /></span><span data-next><ArrowRight /></span>
            </div>
          </>}
        </div>
        <div className={styles.rail}><Play fill="#8f78ff" color="#8f78ff" /><Home /><Compass /><MessageCircle /><StickyNote /></div>
        <div className={styles.rail}><Camera /><Pen /><Mic /><Bookmark /></div>
      </div>
    </div>
  );
}
