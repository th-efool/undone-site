'use client';

import { useId } from 'react';
import { BEADS, type Bead, type BeadKind } from '../bracelet';
import { INK } from '../creature/Creature';
import { COLOURS, type Colour } from '../look';
import styles from './Bracelet.module.css';

const TURN = Math.PI * 2;

/** One bead. `turn`: which way is out. */
function Shape({ x, y, r, kind, colour, turn }: { x: number; y: number; r: number; kind: BeadKind; colour: string; turn: number }) {
  if (kind === 'star') {
    const points = Array.from({ length: 10 }, (_, index) => { const at = (index / 10) * TURN + turn; const far = index % 2 ? r * 0.52 : r * 1.02; return `${(x + Math.cos(at) * far).toFixed(2)},${(y + Math.sin(at) * far).toFixed(2)}`; }).join(' ');
    return <polygon points={points} fill="#ffc83d" stroke="#ffc83d" strokeWidth={r * 0.34} strokeLinejoin="round" />;
  }
  if (kind === 'flower') {
    return <>{[0, 1, 2, 3, 4].map((petal) => { const at = (petal / 5) * TURN + turn; return <circle key={petal} cx={(x + Math.cos(at) * r * 0.55).toFixed(2)} cy={(y + Math.sin(at) * r * 0.55).toFixed(2)} r={r * 0.46} fill={colour} />; })}<circle cx={x} cy={y} r={r * 0.36} fill="#ffe08a" /></>;
  }
  if (kind === 'heart') {
    return <path transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${((turn * 360) / TURN + 90).toFixed(1)}) scale(${(r / 10).toFixed(3)})`} d="M0 10C-7 4-11 0-11-4.5a5.6 5.6 0 0 1 11-1.5 5.6 5.6 0 0 1 11 1.5C11 0 7 4 0 10z" fill="#d8364f" />;
  }
  return <><circle cx={x} cy={y} r={r} fill={colour} /><circle cx={x - r * 0.32} cy={y - r * 0.34} r={r * 0.24} fill="#fff" opacity="0.6" /></>;
}

/**
 * What two people make together: a bead for each day that was theirs, with their word in the middle. `half`: one of us did today, the other did not
 * yet. With `onPick` every bead can be asked what it was, also with the arrow keys.
 */
export function Bracelet({ beads, word, mine, theirs, size, half, picked, onPick, label }: {
  beads: readonly Pick<Bead, 'kind'>[]; word: string; mine: Colour; theirs: Colour; size: number; half?: 'me' | 'them' | null; picked?: number | null; onPick?: (index: number) => void; label?: string;
}) {
  const id = useId();
  const letters = [...word];
  const total = BEADS + letters.length;
  const radius = size * 0.43;
  const middle = size / 2;
  const bead = ((Math.PI * radius) / total) * 0.97;
  // The word goes in the middle, and stands at the top.
  const before = Math.floor(beads.length / 2);
  const start = -Math.PI / 2 - ((before + Math.max(0, letters.length - 1) / 2) / total) * TURN;
  const at = (place: number) => { const turn = start + (place / total) * TURN; return { turn, x: middle + Math.cos(turn) * radius, y: middle + Math.sin(turn) * radius }; };
  const placeOf = (index: number) => (index < before ? index : index + letters.length);
  const open = half && beads.length < BEADS ? at(beads.length + letters.length) : null;
  const r = bead * 0.88;
  return (
    <svg
      className={styles.bracelet} viewBox={`0 0 ${size} ${size}`} width={size} height={size} role={label ? (onPick ? 'group' : 'img') : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      tabIndex={onPick && beads.length ? 0 : undefined}
      onKeyDown={onPick && ((event) => {
        const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!by || !beads.length) return;
        event.preventDefault();
        onPick(picked == null ? beads.length - 1 : (picked + by + beads.length) % beads.length);
      })}
    >
      <circle cx={middle} cy={middle} r={radius} fill="none" stroke="var(--s-ring, #cbbca9)" strokeWidth={Math.max(1.5, bead * 0.2)} />
      {beads.map(({ kind }, index) => {
        const { x, y, turn } = at(placeOf(index));
        const colour = COLOURS[index % 2 ? theirs : mine];
        return <g key={index} className={onPick && styles.bead} data-on={picked === index || undefined} onClick={onPick && (() => onPick(index))}><Shape x={x} y={y} r={bead} kind={kind} colour={colour} turn={turn} /></g>;
      })}
      {letters.map((letter, index) => {
        const { x, y, turn } = at(before + index);
        return (
          <g key={`${letter}${index}`} transform={`rotate(${((turn * 360) / TURN + 90).toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})`}>
            <rect x={x - bead} y={y - bead} width={bead * 2} height={bead * 2} rx={bead * 0.42} fill="var(--s-letter-bg, #fff)" stroke="var(--s-ring, #d8cdbb)" strokeWidth={bead * 0.12} />
            <text x={x} y={y + bead * 0.5} textAnchor="middle" fontWeight="800" fontSize={bead * 1.4} fill={INK}>{letter}</text>
          </g>
        );
      })}
      {open && (
        <g className={styles.half}>
          <clipPath id={id}><rect x={half === 'me' ? open.x - r * 2 : open.x} y={open.y - r * 2} width={r * 2} height={r * 4} /></clipPath>
          <circle cx={open.x} cy={open.y} r={r} fill="var(--s-sheet, #fff)" stroke={COLOURS[half === 'me' ? mine : theirs]} strokeWidth={bead * 0.24} />
          <circle cx={open.x} cy={open.y} r={r} fill={COLOURS[half === 'me' ? mine : theirs]} clipPath={`url(#${id})`} />
        </g>
      )}
    </svg>
  );
}
/** One bead by itself, for saying what it means. */
export const OneBead = ({ kind, colour = 'pink' }: { kind: BeadKind; colour?: Colour }) => <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><Shape x={10} y={10} r={7.6} kind={kind} colour={COLOURS[colour]} turn={-Math.PI / 2} /></svg>;
