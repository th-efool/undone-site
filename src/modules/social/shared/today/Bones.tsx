import styles from './Today.module.css';

/** The page before it is known, in its own shape. */
export function Bones({ clock }: { clock?: boolean }) {
  if (clock) return <div className={styles.clockBones} role="status" aria-label="One moment" />;
  return (
    <div className={styles.page} role="status" aria-label="One moment">
      <div className={styles.board}>
        <header className={styles.head}><i className={styles.bone} data-title /><i className={styles.bone} data-tool /></header>
        <i className={styles.bone} data-photo /><i className={styles.bone} data-bar />
        <div className={styles.boneRow}><i className={styles.bone} /><i className={styles.bone} /><i className={styles.bone} /></div>
      </div>
    </div>
  );
}
