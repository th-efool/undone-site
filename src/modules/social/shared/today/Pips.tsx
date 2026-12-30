import styles from './Pips.module.css';

/** My day so far, one dot for every piece it takes. */
export const Pips = ({ done, goal, large }: { done: number; goal: number; large?: boolean }) => (
  <span className={styles.pips} data-large={large || undefined} aria-hidden="true">{Array.from({ length: goal }, (_, index) => <i key={index} data-done={index < done || undefined} />)}</span>
);
