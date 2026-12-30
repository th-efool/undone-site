import { CircleDashed, Flame, GraduationCap, Undo2 } from 'lucide-react';
import { numeral, type Grade } from '../grades';
import styles from './Feat.module.css';

/** What a friend pulled off, as a badge: the figure is the news. */
export function Feat({ what: { kind, n = 0 }, words }: { what: { kind: string; n?: number }; words: string }) {
  const shown = kind === 'GRADE' ? <>Grade <strong>{numeral(n as Grade)}</strong></> : kind === 'STREAK' ? <><Flame data-fire />{n}</> : kind === 'WON_BACK' ? <><Undo2 />{n} days</> : kind === 'FINISHED' ? <><GraduationCap />Course</> : kind === 'BRACELET' ? <><CircleDashed />Bracelet</> : words;
  return <><span className={styles.feat} aria-hidden="true">{shown}</span><span className={styles.words}>{words}</span></>;
}
