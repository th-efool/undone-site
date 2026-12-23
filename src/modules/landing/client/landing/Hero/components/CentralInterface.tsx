'use client';

import { useEffect, useRef } from 'react';
import { LearningPromptBar, type LearningPromptBarHandle } from '@/src/client/components/global/LearningPromptBar';
import Image from 'next/image';
import { Play } from 'lucide-react';
import { WORLDS } from '../worlds';
import styles from '../Hero.module.css';

const WAVE = [30, 55, 85, 45, 100, 65, 35, 75, 50, 90, 60, 30, 70, 40];

export interface CentralInterfaceProps {
  /** The world on screen, and the goal being typed into the empty box. */
  at?: number;
  typed?: string;
  onChoose?: (world: number, button: HTMLElement) => void;
  onType?: (text: string) => void;
}

export function CentralInterface({ at = 0, typed = WORLDS[0].goal, onChoose, onType }: CentralInterfaceProps) {
  const { id, finds } = WORLDS[at];
  const prompt = useRef<LearningPromptBarHandle>(null);
  const asks = useRef<HTMLDivElement>(null);
  // While an example is still being typed, the world on screen is the one before it.
  const typing = typed.replace('|', '');
  const named = typing.length > 2 ? WORLDS.findIndex(({ goal }) => goal.startsWith(typing)) : -1;
  /** The place the box is naming. It answers at once, even while the painting of it is still on its way. */
  const asked = named < 0 ? at : named;

  // On a phone the places run off the side, so the one you are in is brought to the middle.
  useEffect(() => {
    const row = asks.current;
    const button = row?.children[asked] as HTMLElement | undefined;
    if (!row || !button || row.scrollWidth <= row.clientWidth) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollTo({ left: button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2, behavior: still ? 'instant' : 'smooth' });
  }, [asked]);

  return (
    <div className={styles.heroContent}>
      <h1 className={styles.headline}>
        What’s your <br />
        next{' '}
        <em>
          rabbit hole?
          <svg viewBox="0 0 160 16" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
            <path d="M3 10.5C28 13.2 58 14.5 88 11.5C118 8.5 142 5.5 157 7.2" strokeWidth="2.8" />
            <path d="M14 13.2C44 15 76 14.8 106 12.2C128 10.2 146 7.8 155 9.2" strokeWidth="1.6" opacity="0.75" />
          </svg>
        </em>
      </h1>
      <p className={styles.subtitle}>Drop in a book, a playlist or just an obsession. It comes back as a feed you can’t put down.</p>

      <div className={styles.prompt} onInput={(event) => onType?.((event.target as HTMLTextAreaElement).value ?? '')}>
        <LearningPromptBar ref={prompt} placeholder={typed} suggestion={WORLDS[asked].goal} />
      </div>

      <div ref={asks} className={styles.asks} role="group" aria-label="Places to start">
        {WORLDS.map(({ id, goal }, index) => (
          <button key={id} type="button" data-on={index === asked || undefined} aria-pressed={index === asked} onClick={(event) => { prompt.current?.setPrompt(goal); onChoose?.(index, event.currentTarget); }}>
            {goal}
          </button>
        ))}
      </div>

      {/* What falls out of the box: a clip, a page, a sound and a friend. */}
      <div className={styles.finds} key={at} data-world={id}>
        <p className={styles.watch}><i><Play size={18} fill="currentColor" aria-hidden="true" /></i><span>{finds.watch}</span></p>
        <p className={styles.read}>{finds.read}</p>
        <p className={styles.hear}><i aria-hidden="true">{WAVE.map((height, n) => <b key={n} style={{ height: `${height}%` }} />)}</i><span>{finds.hear}</span></p>
        <p className={styles.friend}><Image src="/mock/avatars/n.webp" alt="" width={44} height={44} /><span>{finds.friend}</span></p>
      </div>
    </div>
  );
}
