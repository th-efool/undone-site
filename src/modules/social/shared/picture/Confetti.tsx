import styles from './Confetti.module.css';

const COLOURS = ['#ffd475', '#c0392f', '#fbf7f0', '#e9a39b', '#8fa0e8'];
const PIECES = Array.from({ length: 64 }, (_, index) => ({
  left: `${(index * 61.8) % 100}%`, '--to': `${(index * 29) % 73}%`, '--turn': `${(index * 47) % 360}deg`, '--late': `${(index % 9) * 0.09}s`,
  width: 7 + (index % 5), height: 12 + (index % 6), background: COLOURS[index % COLOURS.length],
}) as React.CSSProperties);

/** Falls once and stays in the picture, behind everybody. */
export const Confetti = () => <div className={styles.confetti} aria-hidden="true">{PIECES.map((style, index) => <i key={index} style={style} />)}</div>;
