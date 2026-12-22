import styles from './Home.module.css';

const Block = ({ height }: { height: number }) => <div className={styles.block} style={{ height }} />;

export function HomeLoading() {
  return (
    <div className={styles.home} role="status" aria-label="Loading dashboard">
      <div className={styles.pageGrid}>
        <div className={styles.leftCol}>
          <Block height={72} />
          <Block height={68} />
          <div className={styles.blockRow}><Block height={340} /><Block height={340} /></div>
          <Block height={300} />
        </div>
        <div className={styles.rightRail}><Block height={360} /><Block height={440} /><Block height={124} /></div>
      </div>
    </div>
  );
}
