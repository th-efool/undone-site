import Link from 'next/link';
import { ArrowRight, Presentation } from 'lucide-react';
import { managePath, type HomeDoor } from '../manage';
import styles from './CohortDoor.module.css';

export const doorPath = ({ runs }: HomeDoor) => (runs.length === 1 ? managePath(runs[0]) : '/cohort/manage');
export const doorName = ({ runs }: HomeDoor) => (runs.length === 1 ? 'The cohort you run' : 'Cohorts you run');

/** One line on Home for people who run cohorts. It only speaks up when something needs them, and those words lead straight there. */
export function CohortDoor({ door }: { door: HomeDoor }) {
  const { one, needs, learning } = door;
  return (
    <nav className={styles.door} aria-label={doorName(door)}>
      <Link className={styles.all} href={doorPath(door)}>
        <Presentation aria-hidden="true" />
        <b>{doorName(door)}</b>
        {!needs && learning > 0 && <span>{learning.toLocaleString('en')} people learned this week</span>}
        {needs > 1 && <strong>{needs} need you</strong>}
      </Link>
      {one && <Link className={styles.one} href={one.to}><span>{one.title}</span><strong>{one.line}</strong><ArrowRight aria-hidden="true" /></Link>}
    </nav>
  );
}
