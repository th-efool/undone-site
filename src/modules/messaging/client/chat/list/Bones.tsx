import styles from './List.module.css';

const WIDTHS = [[34, 78], [46, 62], [30, 84], [38, 52], [52, 74], [28, 66], [42, 80], [36, 48]];

/** Rows that are on their way. */
export function RowBones() {
  return (
    <ul className={styles.bones} role="status" aria-label="Loading your chats">
      {WIDTHS.map(([name, words], index) => <li key={index}><i /><span><b style={{ width: `${name}%` }} /><b style={{ width: `${words}%` }} /></span></li>)}
    </ul>
  );
}
