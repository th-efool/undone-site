import styles from './features.module.css';

export default function FeaturesLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.page}>{children}</div>;
}
