import Image from 'next/image';

import styles from './sections.module.css';

export function EmptyTab({ art, title, children }: { art: string; title: string; children: React.ReactNode }) {
  return (
    <div className={styles.empty} role="status">
      <Image src={`/images/home/${art}.webp`} alt="" width={350} height={175} sizes="100vw" priority />
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
