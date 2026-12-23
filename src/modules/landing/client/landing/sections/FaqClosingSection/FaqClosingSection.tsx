'use client';

import React, { useId, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { ArrowRight, Plus } from 'lucide-react';
import styles from './FaqClosingSection.module.css';

export interface FaqClosingSectionProps {
  id?: string;
  className?: string;
}

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What do I have to do?',
    answer: 'Add a link, a file or some text. Undone breaks it into pieces that take a few minutes and lines them up. You just start.',
  },
  {
    question: 'What can I bring?',
    answer: 'Videos and playlists from YouTube, PDFs, books saved as a PDF, articles, web pages and your own notes. Nothing in mind? Type what you want to learn.',
  },
  {
    question: 'Can my friends join?',
    answer: 'Yes. Share the link and they get the same pieces and a group chat with you. You can also meet in a study room.',
  },
  {
    question: 'Do I have to go in order?',
    answer: 'No. Follow the order Undone suggests or jump to what you feel like. It remembers what you’ve done.',
  },
  {
    question: 'Is it free?',
    answer: 'Yes, you can start for free. No credit card needed.',
  },
];

export function FaqClosingSection({
  id = 'faq',
  className,
}: FaqClosingSectionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const baseId = useId();
  const router = useRouter();

  const toggleItem = (index: number) => {
    setOpenIndex((prev) => (prev === index ? null : index));
  };

  const handleStartClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const mainEl = document.getElementById('main-content');
    const heroInput = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      '#main-content input:not([type="hidden"]), #main-content textarea, [data-hero-input]'
    );

    if (mainEl || heroInput) {
      if (mainEl) {
        mainEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      if (heroInput) {
        window.setTimeout(() => {
          heroInput.focus({ preventScroll: true });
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

        <div className={styles.questions}>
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
