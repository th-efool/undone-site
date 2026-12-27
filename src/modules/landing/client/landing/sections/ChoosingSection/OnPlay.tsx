import type { CSSProperties } from 'react';
import { Lesson, Rails, ReadDock, WatchDock } from '../../Hero/FeedPlayer';
import feed from '../../Hero/FeedPreview.module.css';
import { PAGE, pieceFor, type Moment } from './pieces';
import styles from './OnPlay.module.css';

const vars = (values: Record<string, string | number>) => values as CSSProperties;

/** The player of /play with the piece for this moment in it. Whoever holds it gives it its size, and `--p`: one pixel of a player 1000 wide. */
export function OnPlay({ moment, on }: { moment: Moment; on: boolean }) {
  const { title, kind, minutes } = pieceFor(moment);
  const read = kind !== 'Video';
  return (
    <div className={`${feed.preview} ${styles.player}`} data-on={on || undefined}>
      <i className={styles.next} /><i className={styles.next} />
      <Rails />
      <Lesson on={3} title={title} from={read ? kind : 'YouTube'} minutes={minutes} watched={40} code="Space" source="From her pile" read={read} />
      {read ? (
        <div className={styles.page}>
          <h4>{PAGE.title}</h4>
          {PAGE.text.map((text, index) => <p key={text}><mark style={vars({ '--i': index })}>{text}</mark></p>)}
        </div>
      ) : <div className={styles.film}><i style={{ backgroundImage: `url(/images/landing/after/pick-${moment.id}.webp)` }} /><b /></div>}
      {read ? <ReadDock aloud /> : <WatchDock />}
    </div>
  );
}
