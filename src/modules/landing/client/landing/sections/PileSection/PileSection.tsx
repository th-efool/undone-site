import clsx from 'clsx';
import { Played } from '../Played';
import { NightSky } from './NightSky';
import { FAST, READY, STEPS, TIMES } from './pile';
import styles from './NightSky.module.css';

export function PileSection({ id = 'the-pile', className }: { id?: string; className?: string }) {
  return <Played id={id} className={clsx(styles.section, className)} Stage={NightSky} ready={READY} times={TIMES} fast={FAST} steps={STEPS} what="the night" />;
}
