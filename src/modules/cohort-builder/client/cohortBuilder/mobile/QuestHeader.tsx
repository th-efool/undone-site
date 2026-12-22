import Link from 'next/link';
import { Check, ChevronLeft } from 'lucide-react';
import { ThemeToggle } from '@/src/modules/landing/client/landing/Hero/components/ThemeToggle';
import type { BuilderStage } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-view';
import styles from './QuestHeader.module.css';

const STEPS = ['Sources', 'Build', 'Review', 'Launch'];

/** Which of the four steps a stage belongs to; a live cohort has finished all of them. */
export function questStep(stage: BuilderStage): number {
  if (stage === 'published') return STEPS.length;
  if (stage === 'ready' || stage === 'review' || stage === 'curriculum') return 2;
  if (stage === 'understanding' || stage === 'chunking' || stage === 'analysis' || stage === 'assembly') return 1;
  return 0;
}

/** Phone top bar for the creation flow. The cohort is saved on every change, so leaving is always safe. */
export function QuestTopBar() {
  return (
    <header className={styles.bar} aria-label="Cohort toolbar">
      <Link href="/home" className={styles.back} aria-label="Back to home">
        <ChevronLeft size={28} strokeWidth={1.7} aria-hidden="true" />
      </Link>
      <span className={styles.wordmark}>UNDONE</span>
      <span className={styles.theme}><ThemeToggle /></span>
    </header>
  );
}

export function QuestSteps({ current }: { current: number }) {
  return (
    <ol className={styles.steps} aria-label="Cohort progress">
      {STEPS.map((label, index) => {
        const state = index < current ? 'done' : index === current ? 'now' : 'next';
        return (
          <li key={label} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
            <span className={styles.dot} aria-hidden="true">{state === 'done' && <Check size={13} strokeWidth={3} />}</span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}
