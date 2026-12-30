import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { COLOURS, type Look, type Shape } from '../look';
import { Wear } from './Wear';
import styles from './Creature.module.css';

export const INK = '#0b1445';
/** `peek`: asleep with one eye open, because somebody came by. `away`: not coming today, with a suitcase. */
export type Mood = 'awake' | 'sleep' | 'read' | 'happy' | 'peek' | 'away';

/** Width, height, where the eyes are, and where the middle of the face is. */
const BODIES: Readonly<Record<Shape, { w: number; h: number; eyes: number; body: React.ReactNode }>> = {
  round: { w: 120, h: 120, eyes: 58, body: <circle cx="60" cy="60" r="60" /> },
  bean: { w: 116, h: 132, eyes: 50, body: <path d="M4 132C-6 62 2 0 52 0c58 0 70 58 60 132z" /> },
  box: { w: 112, h: 112, eyes: 48, body: <rect width="112" height="112" rx="38" /> },
  tall: { w: 92, h: 152, eyes: 52, body: <rect width="92" height="152" rx="46" /> },
  hill: { w: 136, h: 108, eyes: 50, body: <path d="M0 108C4 28 36 0 68 0s64 28 68 108z" /> },
  ear: { w: 112, h: 140, eyes: 72, body: <path d="M4 52V10q0-10 10-6l20 20h44L98 4q10-4 10 6v106q0 24-24 24H28Q4 140 4 116z" /> },
  drop: { w: 112, h: 136, eyes: 74, body: <path d="M56 0c10 26 56 44 56 84a56 52 0 0 1-112 0C0 44 46 26 56 0z" /> },
};
const Line = ({ d }: { d: string }) => <path d={d} fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />;
const Eye = ({ x }: { x: number }) => <><circle cx={x} r="7" /><circle cx={x + 2.4} cy="-2.6" r="2.3" fill="#fff" /></>;

function Expression({ mood }: { mood: Mood }) {
  if (mood === 'sleep') return <><Line d="M-27 0q8 8 16 0M11 0q8 8 16 0" /><circle cy="17" r="4.5" /></>;
  if (mood === 'happy') return <Line d="M-27 4q8-11 16 0M11 4q8-11 16 0M-9 13q9 11 18 0" />;
  if (mood === 'peek') return <><Line d="M-27 0q8 8 16 0M-6 16h12" /><Eye x={19} /></>;
  if (mood === 'away') return <Line d="M-27 0h16M11 0h16M-6 16h12" />;
  return <><g className={styles.look}><g className={styles.blink}><Eye x={-19} /><Eye x={19} /></g></g><Line d={mood === 'read' ? 'M-5 16h10' : 'M-8 13q8 9 16 0'} /></>;
}

/** Somebody. `--u` around it says how large: 1px is about 120px tall. `outline`: a free place, or somebody who has not said yes. */
export function Creature({ look, mood = 'awake', outline, plus, className }: { look: Look; mood?: Mood; outline?: boolean; plus?: boolean; className?: string }) {
  const { w, h, eyes, body } = BODIES[look.shape];
  const middle = w / 2;
  const late = ([...look.shape + look.color].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 50) / 10;
  return (
    <svg className={clsx(styles.creature, className)} data-mood={mood} viewBox={`-4 -4 ${w + 8} ${h + 8}`} style={{ '--w': w + 8, '--h': h + 8, '--late': `${late}s` } as CSSProperties} aria-hidden="true">
      {outline ? (
        <g fill="var(--s-outline-fill, rgb(255 255 255 / 42%))" stroke="var(--s-ink, #0b1445)" strokeWidth="4" strokeDasharray="3 11" strokeLinecap="round">{body}{plus && <path d={`M${middle} ${h / 2 - 12}v32M${middle - 16} ${h / 2 + 4}h32`} strokeDasharray="none" strokeWidth="5" />}</g>
      ) : (
        <g className={styles.body} fill={COLOURS[look.color]}>
          {body}
          <g transform={`translate(${middle} ${eyes})`} fill={INK}>
            <g fill="#fff" opacity="0.36"><ellipse cx="-34" cy="13" rx="8" ry="5" /><ellipse cx="34" cy="13" rx="8" ry="5" /></g>
            <Expression mood={mood} />
          </g>
          {look.wear && <Wear kind={look.wear} shape={look.shape} middle={middle} eyes={eyes} />}
        </g>
      )}
      {mood === 'away' && !outline && (
        <g transform={`translate(${middle + 10} ${h})`} stroke={INK} strokeWidth="4" strokeLinejoin="round"><path d="M14-33v-7q0-3 3-3h12q3 0 3 3v7" fill="none" /><rect y="-33" width="46" height="33" rx="7" fill="#fff" /><path d="M12-33V0M34-33V0" /></g>
      )}
      {mood === 'read' && !outline && (
        <g transform={`translate(${middle} ${h - 6})`} stroke={INK} strokeWidth="4" strokeLinejoin="round"><path d="M-42-36L0-27l42-9V-3L0 6l-42-9z" fill="#fff" /><path d="M0-27V6" /></g>
      )}
    </svg>
  );
}

/** What somebody looks like today. */
export const moodOf = (one: { in: boolean; room?: unknown; excuse?: string | null }): Mood => (one.room ? 'read' : one.in ? 'awake' : one.excuse ? 'away' : 'sleep');

/** A few of them in a row, standing on the same ground. Its parent sets `--u`. */
export function Row({ people, label, className }: { people: { id: string; look: Look; mood?: Mood }[]; label?: string; className?: string }) {
  return <span className={clsx(styles.row, className)} role={label ? 'img' : undefined} aria-label={label}>{people.map(({ id, look, mood }) => <Creature key={id} look={look} mood={mood} />)}</span>;
}
