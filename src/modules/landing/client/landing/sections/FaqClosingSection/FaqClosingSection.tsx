'use client';

import React, { useId, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { ArrowRight, Plus } from 'lucide-react';
import { buzz } from '@/src/client/feel/still';
import { FAQ_ITEMS } from '@/src/modules/landing/shared/faq';
import styles from './FaqClosingSection.module.css';

export interface FaqClosingSectionProps {
  id?: string;
  className?: string;
}

export function FaqClosingSection({
  id = 'faq',
  className,
}: FaqClosingSectionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const baseId = useId();
  const router = useRouter();

  const toggleItem = (index: number) => {
    buzz(8);
    setOpenIndex((prev) => (prev === index ? null : index));
  };

  const onFaqKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (idx < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (idx + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  const handleStartClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const mainEl = document.getElementById('main-content');
    const heroTarget = document.querySelector<HTMLElement>(
      '#main-content input:not([type="hidden"]), #main-content textarea, [data-hero-input], #hero a, #hero button'
    );

    if (mainEl || heroTarget) {
      if (mainEl) {
        mainEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      if (heroTarget) {
        window.setTimeout(() => {
          heroTarget.focus({ preventScroll: true });
        }, 350);
      }
      return;
    }

    router.push('/quest/start');
  };

  return (
    <section
      id={id}
      aria-labelledby={`${baseId}-heading`}
      className={clsx(styles.section, className)}
    >
      <div className={styles.inner}>
        <div className={styles.start}>
          <p className={styles.ask}>How do I start?</p>
          <p className={styles.closing}>Bring the thing <em>you never finished.</em></p>
          <a href="#main-content" onClick={handleStartClick} className={styles.cta}>
            Add a link or a file <ArrowRight aria-hidden="true" />
          </a>
          <p className={styles.free}>Free to start. No credit card.</p>
          <Image src="/images/landing/day/her-curious.webp" alt="" width={504} height={998} sizes="300px" className={styles.her} />
        </div>

        <div className={styles.questions} onKeyDown={onFaqKeyDown}>
          <h2 id={`${baseId}-heading`}>Good to know</h2>
          {FAQ_ITEMS.map((item, index) => {
            const isOpen = openIndex === index;
            const buttonId = `${baseId}-faq-btn-${index}`;
            const panelId = `${baseId}-faq-panel-${index}`;
            return (
              <div key={item.question} className={styles.item} data-open={isOpen || undefined}>
                <button id={buttonId} type="button" aria-expanded={isOpen} aria-controls={panelId} onClick={() => toggleItem(index)}>
                  {item.question}
                  <Plus aria-hidden="true" />
                </button>
                <div className={styles.panel}>
                  <div id={panelId} role="region" aria-labelledby={buttonId} aria-hidden={!isOpen}><p>{item.answer}</p></div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <footer className={styles.footer}>
        <span>© 2026 Undone</span>
        <a href="#how-it-works">How it works</a>
        <a href="#faq">FAQ</a>
        <Link href="/policy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </footer>
    </section>
  );
}
