import { ArrowLeft, ArrowRight, Bookmark, BookOpen, Camera, Check, Compass, Home, Maximize, MessageCircle, Mic, Pause, Pen, Play, SkipForward, StickyNote, Tv, Volume2 } from 'lucide-react';
import styles from './FeedPreview.module.css';

/** The parts of the feed's player that look the same wherever the landing page shows it. They sit inside `.preview`, which sets their size. */
export function Rails() {
  return (
    <>
      <div className={styles.rail}><Play fill="#8f78ff" color="#8f78ff" /><Home /><Compass /><MessageCircle /><StickyNote /></div>
      <div className={styles.rail}><Camera /><Pen /><Mic /><Bookmark /></div>
    </>
  );
}

/** `on` is the piece it is at, of eight; `watched` is how much of the whole has been seen, in percent. */
export function Lesson({ on, title, from, piece, minutes, watched, code, source, read }: {
  on: number; title: string; from: string; piece?: string; minutes: number; watched: number; code: string; source?: string; read?: boolean;
}) {
  return (
    <>
      <div className={styles.caps}>{Array.from({ length: 8 }, (_, i) => <i key={i} data-state={i < on ? 'done' : i === on ? 'now' : undefined} />)}</div>
      <div className={styles.head}>
        <div className={styles.what}>
          <h3>{title}</h3>
          <p>{read ? <BookOpen /> : <em><Play fill="currentColor" /></em>}{from}{piece && <><s />{piece}</>}<s />{minutes} min</p>
        </div>
        <hr />
        <div className={styles.show}>
          <span>
            <svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" /><circle cx="22" cy="22" r="20" strokeDasharray={`${1.257 * watched} 126`} /></svg>
            {read ? <BookOpen /> : <Tv />}
          </span>
          <p><b>{code}</b>{source}</p>
        </div>
      </div>
    </>
  );
}

export function WatchDock() {
  return (
    <div className={styles.dock}>
      <span><Maximize /></span>
      <span><Volume2 /><svg className={styles.wedge} viewBox="0 0 66 16"><path d="M0 9 66 0v16L0 11z" /><path d="M0 9 44 3v11.3L0 11z" /></svg></span>
      <span><Check /></span><span><SkipForward /></span><span>1x</span>
    </div>
  );
}

/** The bar under something you read. `aloud`: it is being read to you. */
export function ReadDock({ aloud }: { aloud?: boolean }) {
  return (
    <div className={styles.readDock}>
      <i className={styles.progress} />
      <span><ArrowLeft /></span>
      <span data-on={aloud}>{aloud ? <><Pause fill="currentColor" />Listening 1×</> : <><Volume2 />Listen</>}</span>
      <span>Aa</span><span><Bookmark /></span><span data-next><ArrowRight /></span>
    </div>
  );
}
