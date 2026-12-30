import clsx from 'clsx';
import { COLOURS, type Look } from '../look';
import type { Grade, Rank } from '../grades';
import { Creature, type Mood } from './Creature';
import styles from './Frame.module.css';

const round = (count: number, radius = 70) => Array.from({ length: count }, (_, index) => { const turn = (index / count) * 360; const at = ((turn - 90) * Math.PI) / 180; return { index, turn, x: Number((80 + Math.cos(at) * radius).toFixed(2)), y: Number((80 + Math.sin(at) * radius).toFixed(2)) }; });
const GOLD = '#f3c33d';

/** Each grade has an outline of its own, so they differ without their colour too. */
function Ring({ grade, colour, berries }: { grade: Grade; colour: string; berries: number }) {
  const line = (r: number, width: number, stroke = colour) => <circle cx="80" cy="80" r={r} fill="none" stroke={stroke} strokeWidth={width} />;
  switch (grade) {
    case 1: return line(70, 2.5, '#aebcd0');
    case 2: return line(70, 5);
    case 3: return <g fill={colour}>{round(30).map(({ index, x, y }) => <circle key={index} cx={x} cy={y} r="3.6" />)}</g>;
    case 4: return <>{line(65, 3)}{line(74, 5)}</>;
    case 5: return <><g fill={colour}>{round(20).map(({ index, x, y }) => <circle key={index} cx={x} cy={y} r="11.5" />)}</g><circle cx="80" cy="80" r="70" className={styles.ground} /></>;
    case 6: return <>{line(70, 4)}{round(12).map(({ index, x, y }) => (index % 3 ? <circle key={index} cx={x} cy={y} r="5.5" fill={colour} /> : <circle key={index} cx={x} cy={y} r="8" fill={GOLD} stroke="#fff" strokeWidth="2" />))}</>;
    case 7: return (
      <>
        {line(70, 3, '#3f7d4e')}
        {round(24).map(({ index, turn, x, y }) => <ellipse key={index} rx="10" ry="5" fill={index % 2 ? '#3f7d4e' : '#5fa06a'} transform={`translate(${x} ${y}) rotate(${turn + (index % 2 ? 32 : -32)})`} />)}
        {round(4).map(({ index, x, y }) => <circle key={index} cx={x} cy={y} r="5" fill="#d9503f" />)}
        {round(12).filter(({ index }) => index < berries).map(({ index, turn }) => { const at = ((turn - 75) * Math.PI) / 180; return <circle key={index} cx={80 + Math.cos(at) * 70} cy={80 + Math.sin(at) * 70} r="4" fill={GOLD} />; })}
      </>
    );
  }
}

/** Somebody inside the frame of their grade. Its size is `--frame`. At the last grade an earlier frame may be worn (`look.frame`). */
export function Frame({ look, rank: { grade, berries }, mood, className, children }: { look: Look; rank: Rank; mood?: Mood; className?: string; /** In place of the creature. */ children?: React.ReactNode }) {
  const shown = grade === 7 && look.frame ? look.frame : grade;
  return (
    <span className={clsx(styles.frame, className)} aria-hidden="true">
      <svg viewBox="0 0 160 160"><Ring grade={shown} colour={COLOURS[look.color]} berries={berries} /></svg>
      <span className={styles.inside}>{children ?? <Creature look={look} mood={mood} />}</span>
    </span>
  );
}
