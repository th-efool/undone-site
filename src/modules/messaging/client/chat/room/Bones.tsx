import styles from './Room.module.css';

const BUBBLES = [[210, 0], [320, 0], [170, 1], [260, 1], [380, 0], [150, 0], [290, 1]];

/** Messages that are on their way. */
export function TalkBones() {
  return <div className={styles.bones} role="status" aria-label="Loading messages">{BUBBLES.map(([width, mine], index) => <i key={index} data-mine={mine || undefined} style={{ width }} />)}</div>;
}
