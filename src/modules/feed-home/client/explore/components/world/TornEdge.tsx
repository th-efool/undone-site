import styles from './Night.module.css';

export function seeded(seed: number) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

/** A strip of torn paper in the page colour, drawn the same way on server and client. */
export function TornEdge({ side, seed }: { side: 'top' | 'bottom'; seed: number }) {
  const random = seeded(seed);
  const base = side === 'top' ? -8 : 54;
  let y = 22;
  let d = `M0 ${base}`;
  for (let x = 0; x <= 1440; x += 9) {
    y = Math.max(8, Math.min(38, y + (random() - 0.5) * 9));
    d += `L${x} ${y.toFixed(1)}`;
  }
  return (
    <svg className={styles.torn} data-side={side} viewBox="0 0 1440 46" preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d}L1440 ${base}Z`} />
    </svg>
  );
}
