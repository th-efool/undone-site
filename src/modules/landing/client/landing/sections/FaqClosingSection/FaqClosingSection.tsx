'use client';

import React, { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { m, useMotionValue, useSpring } from 'framer-motion';
import {
  Crow,
  Reveal,
  useFinePointer,
  useInViewOnce,
  useReducedMotionPref,
} from '@/src/modules/landing/client/landing/system';
import { FAQ_ITEMS } from './faqItems';
import styles from './FaqClosingSection.module.css';

export interface FaqClosingSectionProps {
  id?: string;
  className?: string;
}

const CHIP_WORDS = ['chip', 'away'];
const MAGNET_RANGE = 6;

/** "chip away", letter by letter, each revealed with a chiselled cut. Accessible text stays intact. */
function ChiselledPhrase({ active }: { active: boolean }) {
  let letterIndex = 0;
  return (
    <span className={styles.chip} data-in={active ? 'true' : 'false'}>
      <span className={styles.srOnly}>chip away</span>
      <span aria-hidden="true" className={styles.chipLetters}>
        {CHIP_WORDS.map((word, wordIndex) => (
          <React.Fragment key={word}>
            {wordIndex > 0 && ' '}
            <span className={styles.chipWord}>
              {Array.from(word).map((letter) => {
                const index = letterIndex++;
                return (
                  <span key={`${word}-${index}`} className={styles.chipLetter} style={{ ['--k' as string]: index }}>
                    {letter}
                  </span>
                );
              })}
            </span>
          </React.Fragment>
        ))}
      </span>
    </span>
  );
}

export function FaqClosingSection({ id = 'faq', className }: FaqClosingSectionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const baseId = useId();
  const router = useRouter();
  const reduced = useReducedMotionPref();
  const closingRef = useRef<HTMLDivElement>(null);
  const closingInView = useInViewOnce(closingRef, { threshold: 0.35 });

  // Magnetic CTA: follows the pointer by up to 6px with a spring. Off for touch and reduced motion.
  const finePointer = useFinePointer();
  const magnetic = finePointer && !reduced;
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 260, damping: 18 });
  const y = useSpring(rawY, { stiffness: 260, damping: 18 });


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

  const handlePointerMove = (event: React.PointerEvent<HTMLAnchorElement>) => {
    if (!magnetic) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const dy = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    rawX.set(Math.max(-1, Math.min(1, dx)) * MAGNET_RANGE);
    rawY.set(Math.max(-1, Math.min(1, dy)) * MAGNET_RANGE);
  };

  const resetMagnet = () => {
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <section id={id} aria-labelledby={`${baseId}-heading`} className={clsx(styles.section, className)} data-sky="night">
      <div className={clsx('lx-container', styles.faqGrid)}>
        <div className={styles.faqAside}>
          <div className={styles.asideSticky}>
            <p className="lx-eyebrow">Questions, answered</p>
            <h2 id={`${baseId}-heading`} className={styles.heading}>
              FAQ
            </h2>
            <Crow pose="peek" width={84} className={styles.asideCrow} />
          </div>
        </div>

        <div className={styles.accordion}>
          {FAQ_ITEMS.map((item, index) => {
            const isOpen = openIndex === index;
            const buttonId = `${baseId}-faq-btn-${index}`;
            const panelId = `${baseId}-faq-panel-${index}`;

            return (
              <Reveal key={item.question} index={index} className={styles.item}>
                <div className={styles.itemInner} data-open={isOpen ? 'true' : 'false'}>
                  <h3 className={styles.questionHeading}>
                    <button
                      type="button"
                      id={buttonId}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleItem(index)}
                      className={styles.question}
                    >
                      <span className={clsx('lx-mono', styles.questionIndex)} aria-hidden="true">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className={styles.questionText}>{item.question}</span>
                      <span className={styles.toggleIcon} aria-hidden="true">
                        <span className={styles.toggleBarH} />
                        <span className={styles.toggleBarV} />
                      </span>
                    </button>
                  </h3>

                  <div className={styles.panelShell}>
                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={buttonId}
                      hidden={!isOpen}
                      className={styles.panel}
                    >
                      <p className={styles.answer}>{item.answer}</p>
                    </div>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>

      <div ref={closingRef} className={styles.closing} data-sky="dawn" data-in={closingInView ? 'true' : 'false'}>
        <div className={clsx('lx-container', styles.closingInner)}>
          <div className={styles.appIconMark} aria-hidden="true">
            <svg width="64" height="64" viewBox="0 0 1248 1248" fill="none">
              <path
                className={styles.appIconArc}
                pathLength={1}
                d="M483 925 A405 405 0 1 1 948 748"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="104"
                strokeLinecap="round"
              />
              <circle className={styles.appIconDot} cx="860" cy="856" r="86" fill="#FFB000" />
            </svg>
          </div>

          <p className={styles.closingHeadline}>
            The smart way to <ChiselledPhrase active={closingInView} /> at your goals.
          </p>

          <m.a
            href="#main-content"
            onClick={handleStartClick}
            onPointerMove={handlePointerMove}
            onPointerLeave={resetMagnet}
            onBlur={resetMagnet}
            className={clsx('lx-cta', styles.cta)}
            style={{ x, y }}
          >
            Start with one playlist <span aria-hidden="true">→</span>
          </m.a>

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
        </div>

        <div className={styles.crowFinale} aria-hidden="true">
          <svg className={styles.crowSvg} width="96" height="52" viewBox="0 0 96 52" fill="none">
            <path d="M44 10C44 5 47 2 50 1C49 4.5 49.5 7.5 51 10Z" fill="#0D0E12" />
            <path d="M49 11C51 6.5 54.5 4 57.5 3.5C55.5 6.5 54.5 9 54 11.5Z" fill="#0D0E12" />
            <path d="M14 52C14 27 28 9 48 9C68 9 82 27 82 52H14Z" fill="#0D0E12" />
            <g className={styles.crowEyes}>
              <circle cx="37" cy="31" r="7.2" fill="#FFFFFF" />
              <circle cx="59" cy="31" r="7.2" fill="#FFFFFF" />
              <circle cx="37.4" cy="31" r="3.4" fill="#0D0E12" />
              <circle cx="58.6" cy="31" r="3.4" fill="#0D0E12" />
            </g>
            <path d="M48 35L54.5 42L48 48.5L41.5 42L48 35Z" fill="#F59E0B" />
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
