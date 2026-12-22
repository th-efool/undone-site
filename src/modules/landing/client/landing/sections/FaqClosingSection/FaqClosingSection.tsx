'use client';

import React, { useId, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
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
    question: 'Do courses need to be designed as microlearning first?',
    answer:
      'No. Paste any full-length lecture, tutorial series, or multi-hour playlist — Undone breaks it into focused chapters, timestamps, and bite-sized checkpoints automatically.',
  },
  {
    question: 'Can I paste any normal YouTube video or playlist?',
    answer:
      'Yes. Drop in any public YouTube video or playlist URL, or start from a topic. Undone structures the material into a clean learning path with zero manual setup.',
  },
  {
    question: 'Do I have to watch chapters in strict order?',
    answer:
      'Not at all. Follow the recommended sequence or jump straight to the chapters you need most — your progress and notes stay synced either way.',
  },
  {
    question: 'How is Undone different from 2-minute summary apps?',
    answer:
      'Summary apps flatten nuance into bullet points you forget by tomorrow. Undone keeps the real depth of the course while giving you structured chapters, recall prompts, and momentum to actually finish.',
  },
  {
    question: 'Is Undone free to start?',
    answer:
      'Yes — you can start your first playlist and explore structured chapters for free, no credit card required.',
  },
];

export function FaqClosingSection({
  id = 'faq',
  className,
}: FaqClosingSectionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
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
        <h2 id={`${baseId}-heading`} className={styles.heading}>
          FAQ
        </h2>

        <div className={styles.accordionCard}>
          {FAQ_ITEMS.map((item, index) => {
            const isOpen = openIndex === index;
            const buttonId = `${baseId}-faq-btn-${index}`;
            const panelId = `${baseId}-faq-panel-${index}`;

            return (
              <div key={item.question} className={styles.accordionItem}>
                <button
                  id={buttonId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleItem(index)}
                  className={styles.accordionTrigger}
                >
                  <span className={styles.questionText}>{item.question}</span>
                  <span className={styles.plusIcon} aria-hidden="true">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 18 18"
                      fill="none"
                    >
                      <line
                        x1="3"
                        y1="9"
                        x2="15"
                        y2="9"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <line
                        x1="9"
                        y1="3"
                        x2="9"
                        y2="15"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        className={styles.plusBarVertical}
                      />
                    </svg>
                  </span>
                </button>

                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  hidden={!isOpen}
                  className={styles.accordionPanel}
                >
                  {item.answer}
                </div>
              </div>
            );
          })}
        </div>

        {/* Undone App Icon Mark */}
        <div className={styles.appIconMark} aria-hidden="true">
          <svg
            width="72"
            height="72"
            viewBox="0 0 1248 1248"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M483 925 A405 405 0 1 1 948 748"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="104"
              strokeLinecap="round"
            />
            <circle cx="860" cy="856" r="86" fill="#FFB000" />
          </svg>
        </div>

        {/* Closing Headline */}
        <p className={styles.closingHeadline}>
          The smart way to{' '}
          <span className={styles.highlightWrap}>
            <span className={styles.highlightText}>chip away</span>
            <svg
              className={styles.brushUnderline}
              viewBox="0 0 220 16"
              fill="none"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M3 12.5C58 6.5 148 4.8 217 9.5"
                stroke="var(--lp-accent, #5528F6)"
                strokeWidth="3.6"
                strokeLinecap="round"
              />
              <path
                d="M12 13.8C74 8.2 154 6.8 208 10.6"
                stroke="var(--lp-accent, #5528F6)"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.45"
              />
            </svg>
          </span>{' '}
          at your goals.
        </p>

        {/* Primary CTA Pill */}
        <a
          href="#main-content"
          onClick={handleStartClick}
          className={styles.ctaButton}
        >
          Start with one playlist <span aria-hidden="true">→</span>
        </a>

        {/* Semantic Footer Navigation */}
        <footer className={styles.footer}>
          <span>© 2026 Undone</span>
          <span className={styles.footerDot} aria-hidden="true">
            •
          </span>
          <a href="#how-it-works" className={styles.footerLink}>
            How it works
          </a>
          <span className={styles.footerDot} aria-hidden="true">
            •
          </span>
          <a href="#faq" className={styles.footerLink}>
            FAQ
          </a>
          <span className={styles.footerDot} aria-hidden="true">
            •
          </span>
          <Link href="/policy" className={styles.footerLink}>
            Privacy
          </Link>
          <span className={styles.footerDot} aria-hidden="true">
            •
          </span>
          <Link href="/terms" className={styles.footerLink}>
            Terms
          </Link>
        </footer>

        {/* Peeking Crow Finale */}
        <div className={styles.crowFinale} aria-hidden="true">
          <svg
            className={styles.crowSvg}
            width="96"
            height="52"
            viewBox="0 0 96 52"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Crown feather tufts */}
            <path
              d="M44 10C44 5 47 2 50 1C49 4.5 49.5 7.5 51 10Z"
              fill="#0D0E12"
            />
            <path
              d="M49 11C51 6.5 54.5 4 57.5 3.5C55.5 6.5 54.5 9 54 11.5Z"
              fill="#0D0E12"
            />
            {/* Ink-black crow head dome sitting flush on bottom edge */}
            <path
              d="M14 52C14 27 28 9 48 9C68 9 82 27 82 52H14Z"
              fill="#0D0E12"
            />
            {/* Left & Right round white eyes */}
            <circle cx="37" cy="31" r="7.2" fill="#FFFFFF" />
            <circle cx="59" cy="31" r="7.2" fill="#FFFFFF" />
            {/* Centered black pupils */}
            <circle cx="37.4" cy="31" r="3.4" fill="#0D0E12" />
            <circle cx="58.6" cy="31" r="3.4" fill="#0D0E12" />
            {/* Golden-amber beak */}
            <path
              d="M48 35L54.5 42L48 48.5L41.5 42L48 35Z"
              fill="#F59E0B"
            />
            <path
              d="M43 42L48 44.5L53 42"
              stroke="#B45309"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    </section>
  );
}
