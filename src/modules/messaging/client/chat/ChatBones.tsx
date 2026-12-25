import { RowBones } from './list/Bones';
import list from './list/List.module.css';
import styles from './ChatPage.module.css';

/** The page before anything is known about it. */
export function ChatBones() {
  return (
    <div className={styles.page}>
      <div className={styles.list}>
        <section className={list.list}>
          <header className={list.head}><h1>Social</h1></header>
          <div className={list.search} />
          <div className={list.filters} style={{ height: 54 }} />
          <div className={list.scroll}><RowBones /></div>
        </section>
      </div>
      <main className={styles.pane} />
    </div>
  );
}
