'use client';

import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { Creature } from '../creature/Creature';
import { Frame } from '../creature/Frame';
import { ALL_GRADES, GRADES, gradeName, nextGrade, numeral, wearsAt, type Rank } from '../grades';
import { WEAR_NAMES, type Look } from '../look';
import styles from './Grades.module.css';

const count = (value: number) => value.toLocaleString('en');

/** How far along I am. Only on my own page and behind my own button. */
export function GradeBar({ xp }: { xp: number }) {
  const next = nextGrade(xp);
  return (
    <div className={styles.bar}>
      <span role="progressbar" aria-label={next ? `On the way to grade ${numeral(next.grade)}` : 'The last grade'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((next?.share ?? 1) * 100)}><i style={{ width: `${Math.max(3, (next?.share ?? 1) * 100)}%` }} /></span>
      <p><b>{count(xp)} XP</b>{next ? <span>{count(next.left)} to grade {numeral(next.grade)}</span> : <span>A gold berry every 2,500 more</span>}</p>
    </div>
  );
}

/** The seven grades and what each brings. With `xp` it is mine; of others nobody learns a number. */
export function GradesSheet({ look, rank, name, xp, onCreature, onClose }: { look: Look; rank: Rank; /** Whose, when not mine. */ name?: string; xp?: number; onCreature?: () => void; onClose: () => void }) {
  const { grade } = rank;
  return (
    <PaperSheet title={name ? `${name} is at grade ${numeral(grade)}` : `Grade ${numeral(grade)}, ${gradeName(grade)}`} onClose={onClose} footer={onCreature && <button type="button" className={paper.main} onClick={onCreature}>Dress your creature</button>}>
      {xp !== undefined && <GradeBar xp={xp} />}
      <p className={paper.lead}>{name ? 'Grades grow with every day of learning, and never go back.' : 'You get XP for doing your day, for studying next to a friend, for high fives and for promises you keep. The first three days of each week count double. A grade never goes back.'}</p>
      <ol className={styles.grades}>
        {ALL_GRADES.map((one) => {
          const wears = wearsAt(one);
          return (
            <li key={one} data-now={one === grade || undefined} data-far={one > grade || undefined} aria-current={one === grade || undefined}>
              <Frame look={{ ...look, wear: one <= grade ? look.wear : undefined, frame: undefined }} rank={{ grade: one, berries: one === grade ? rank.berries : 0 }} mood="awake" className={styles.frame} />
              <span className={styles.words}><b>{numeral(one)} · {gradeName(one)}</b><small>{wears.length ? wears.map((wear) => WEAR_NAMES[wear]).join(' and ') : 'Where everybody starts'}{xp !== undefined && one > grade && `, from ${count(GRADES[one - 1].from)} XP`}</small></span>
              {wears.map((wear) => <span key={wear} className={styles.wear}><Creature look={{ ...look, wear }} /></span>)}
            </li>
          );
        })}
      </ol>
    </PaperSheet>
  );
}
