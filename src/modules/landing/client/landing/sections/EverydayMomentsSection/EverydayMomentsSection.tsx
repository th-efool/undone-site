'use client';

import React from 'react';
import clsx from 'clsx';
import styles from './EverydayMomentsSection.module.css';

export interface EverydayMomentsSectionProps {
  id?: string;
  className?: string;
}

const WAVEFORM_BARS: ReadonlyArray<{ height: number; color: string }> = [
  { height: 10, color: 'var(--lp-line, #C5BBFA)' },
  { height: 18, color: 'var(--lp-line, #B4A6F9)' },
  { height: 34, color: 'var(--lp-accent-soft, #9E8DF8)' },
  { height: 14, color: 'var(--lp-line, #B8AAF9)' },
  { height: 24, color: 'var(--lp-accent-soft, #9A87F7)' },
  { height: 40, color: 'var(--lp-accent-soft, #7D63F6)' },
  { height: 30, color: 'var(--lp-accent, #6947F6)' },
  { height: 64, color: 'var(--lp-accent, #4F20F5)' },
  { height: 48, color: 'var(--lp-accent, #4F20F5)' },
  { height: 36, color: 'var(--lp-accent, #6E4DF6)' },
  { height: 18, color: 'var(--lp-accent-soft, #9E8CF8)' },
  { height: 28, color: 'var(--lp-accent-soft, #9784F7)' },
  { height: 38, color: 'var(--lp-accent-soft, #9582F7)' },
  { height: 22, color: 'var(--lp-line, #B3A5F9)' },
  { height: 12, color: 'var(--lp-line, #C7BDFB)' },
];

const RING_RADIUS = 66;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const RING_PROGRESS = 0.8;
const RING_DASHARRAY = `${(RING_CIRCUMFERENCE * RING_PROGRESS).toFixed(2)} ${RING_CIRCUMFERENCE.toFixed(2)}`;

export function EverydayMomentsSection({
  id = 'everyday-moments',
  className,
}: EverydayMomentsSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={clsx(styles.section, className)}
    >
      <div className={styles.inner}>
        <header className={styles.header}>
          <h2 id={`${id}-heading`} className={styles.heading}>
            Four moments that used to{' '}
            <span className={styles.highlightWrap}>
              go to waste.
              <svg
                className={styles.brushUnderline}
                viewBox="0 0 280 14"
                fill="none"
                aria-hidden="true"
                preserveAspectRatio="none"
              >
                <path
                  d="M3 10.5C68 5.2 178 4.4 276 8.8"
                  stroke="var(--lp-accent, #4D1DF5)"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />
                <path
                  d="M16 11.4C92 7.2 195 6.8 268 10.1"
                  stroke="var(--lp-accent, #4D1DF5)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  opacity="0.7"
                />
              </svg>
            </span>
          </h2>
          <p className={styles.subheading}>
            Undone fits your saved courses into the day you already live.
          </p>
        </header>

        <div className={styles.tray}>
          {/* Peeking Crow Mascot perched on top-left border */}
          <svg
            className={styles.crowMascot}
            viewBox="0 0 92 58"
            fill="none"
            aria-hidden="true"
          >
            {/* 3 purple spark / chirp lines above-right */}
            <path
              d="M66 13L67.5 4.5"
              stroke="var(--lp-accent, #5222F6)"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M72 16L78 9.5"
              stroke="var(--lp-accent, #5222F6)"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M75.5 21L83 18.5"
              stroke="var(--lp-accent, #5222F6)"
              strokeWidth="2.4"
              strokeLinecap="round"
            />

            {/* Head-tuft feathers */}
            <path
              d="M27 19C24 14 23 11 26.5 11.5C29 12 31 15 32 18Z"
              fill="#121318"
            />
            <path
              d="M32 17C31.5 11.5 32.5 8.5 35.5 10C37.5 11 37.5 14.5 36.5 17.5Z"
              fill="#121318"
            />

            {/* Crow dome body & head */}
            <path
              d="M15 48C15 30 25.5 16 40.5 16C52 16 61.5 23.5 64 36.5C65 41.5 65.5 45.5 65.5 48H15Z"
              fill="#121318"
            />

            {/* Open beak pointing right */}
            <path d="M60 28L74 26L63 32.5Z" fill="#121318" />
            <path d="M62.5 33L72.5 36L61 36.5Z" fill="#121318" />

            {/* Wide white eyes looking right */}
            <circle cx="43.5" cy="28.5" r="5.2" fill="#FFFFFF" />
            <circle cx="45.6" cy="28.2" r="2.3" fill="#121318" />
            <circle cx="52.5" cy="26.5" r="4.6" fill="#FFFFFF" />
            <circle cx="54.4" cy="26.2" r="2.1" fill="#121318" />

            {/* Left & right rounded paws gripping tray top border */}
            <path
              d="M5 49.5C5 46 7.5 44 10.5 44C12 44 13 44.5 13.8 45.2C14.8 44 16.5 43.5 18 44C19.5 44.5 20.5 45.5 21 46.5C22.2 46.5 23.5 47.8 23.5 49.5C23.5 51.5 21.8 53 19.5 53H9C6.8 53 5 51.5 5 49.5Z"
              fill="#121318"
            />
            <path
              d="M58 49.5C58 46.2 60.2 44.2 63 44.2C64.4 44.2 65.5 44.7 66.2 45.4C67.2 44.2 69 43.8 70.6 44.3C72 44.8 73 45.8 73.5 46.8C74.8 46.8 76 48 76 49.6C76 51.5 74.4 53 72.2 53H61.8C59.6 53 58 51.5 58 49.5Z"
              fill="#121318"
            />
          </svg>

          <div className={styles.grid}>
            {/* Card 1: Top-left */}
            <article className={styles.card}>
              <div className={styles.copyCol}>
                <span className={clsx(styles.pill, styles.pillTired)}>
                  <svg
                    className={styles.pillIcon}
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M11.8 10.4A5.4 5.4 0 0 1 5.6 4.2a5.4 5.4 0 1 0 6.2 6.2Z"
                      fill="#ECC029"
                      stroke="#D8A712"
                      strokeWidth="0.9"
                      strokeLinejoin="round"
                    />
                  </svg>
                  When you&apos;re tired
                </span>
                <p className={styles.cardTitle}>
                  Gives a lighter, low-effort concept tonight.
                </p>
              </div>

              <div className={clsx(styles.visualPanel, styles.panelTired)}>
                <div className={styles.segmentBars} aria-hidden="true">
                  <span className={clsx(styles.segmentBar, styles.segmentBarActive)} />
                  <span className={clsx(styles.segmentBar, styles.segmentBarActive)} />
                  <span className={styles.segmentBar} />
                  <span className={styles.segmentBar} />
                </div>

                <svg
                  className={styles.orbsGraphic}
                  viewBox="0 0 196 82"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle cx="48" cy="41" r="26" fill="var(--lp-accent, #542CF6)" fillOpacity="0.18" />
                  <circle cx="148" cy="41" r="26" fill="#F5A623" fillOpacity="0.24" />
                  <path
                    d="M48 41C78 24 114 64 148 41"
                    stroke="var(--lp-accent, #6133F6)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <circle cx="48" cy="41" r="5.5" fill="var(--lp-accent, #542CF6)" />
                  <circle cx="148" cy="41" r="4.5" fill="#F5A623" fillOpacity="0.8" />
                </svg>

                <span className={styles.bottomPill}>Light part · 6 min</span>
              </div>
            </article>

            {/* Card 2: Top-right */}
            <article className={styles.card}>
              <div className={styles.copyCol}>
                <span className={clsx(styles.pill, styles.pillBus)}>
                  <svg
                    className={styles.pillIcon}
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M3 9.5V8a5 5 0 0 1 10 0v1.5"
                      stroke="#2B4068"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                    <rect x="2.2" y="8.6" width="2.6" height="4.2" rx="1.2" fill="#2B4068" />
                    <rect x="11.2" y="8.6" width="2.6" height="4.2" rx="1.2" fill="#2B4068" />
                  </svg>
                  When you&apos;re on a bus
                </span>
                <p className={styles.cardTitle}>
                  Plays an audio-friendly segment hands-free.
                </p>
              </div>

              <div className={clsx(styles.visualPanel, styles.panelBus)}>
                <svg
                  className={styles.earbudsGraphic}
                  viewBox="0 0 52 44"
                  fill="none"
                  aria-hidden="true"
                >
                  {/* Soundwave arcs */}
                  <path
                    d="M38 9.5C41.8 10 44.5 12.8 45 16.5"
                    stroke="var(--lp-accent, #5B35F5)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M38.5 5.5C44.5 6.2 48.5 10.4 49 16.5"
                    stroke="var(--lp-accent, #5B35F5)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  {/* Left earbud */}
                  <path
                    d="M17.5 14C14.5 14 12.5 16.2 12.5 19C12.5 21.3 14 23.2 16 23.7V34.5C16 35.6 16.9 36.5 18 36.5C19.1 36.5 20 35.6 20 34.5V22C21.2 21.1 22 19.7 22 18C22 15.8 20 14 17.5 14Z"
                    fill="#FFFFFF"
                    stroke="#2E2B4F"
                    strokeWidth="1.5"
                  />
                  <circle cx="16.5" cy="18.6" r="1.2" fill="#2E2B4F" />
                  {/* Right earbud */}
                  <path
                    d="M31 15.5C28.2 15.5 26 17.7 26 20.5C26 22.3 26.9 23.8 28.2 24.7L25.5 34.8C25.2 35.9 25.9 37 27 37.2C28 37.5 29.1 36.8 29.3 35.7L32.1 25.3C34.3 24.8 36 22.8 36 20.5C36 17.7 33.8 15.5 31 15.5Z"
                    fill="#FFFFFF"
                    stroke="#2E2B4F"
                    strokeWidth="1.5"
                  />
                  <circle cx="31.5" cy="20" r="1.2" fill="#2E2B4F" />
                </svg>

                <div className={styles.waveform} aria-hidden="true">
                  {WAVEFORM_BARS.map((bar, index) => (
                    <span
                      key={index}
                      className={styles.waveBar}
                      style={{
                        height: `${bar.height}px`,
                        backgroundColor: bar.color,
                      }}
                    />
                  ))}
                </div>

                <span className={styles.bottomPill}>Audio part · 8 min</span>
              </div>
            </article>

            {/* Card 3: Bottom-left */}
            <article className={styles.card}>
              <div className={styles.copyCol}>
                <span className={clsx(styles.pill, styles.pillTenMin)}>
                  <svg
                    className={styles.pillIcon}
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M9.4 1.8L3.6 9h4.2l-1.2 5.2L12.4 7H8.2l1.2-5.2Z"
                      fill="#F4C424"
                      stroke="#DFAD10"
                      strokeWidth="0.8"
                      strokeLinejoin="round"
                    />
                  </svg>
                  Have 10 minutes
                </span>
                <p className={styles.cardTitle}>
                  Starts and finishes one complete 10-minute idea.
                </p>
              </div>

              <div className={clsx(styles.visualPanel, styles.panelTenMin)}>
                <div className={styles.ringWrap}>
                  <svg
                    className={styles.ringSvg}
                    viewBox="0 0 154 154"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle
                      cx="77"
                      cy="77"
                      r={RING_RADIUS}
                      stroke="#DEDAD2"
                      strokeWidth="11"
                    />
                    <circle
                      cx="77"
                      cy="77"
                      r={RING_RADIUS}
                      stroke="var(--lp-accent, #501DF5)"
                      strokeWidth="11"
                      strokeLinecap="round"
                      strokeDasharray={RING_DASHARRAY}
                      transform="rotate(-90 77 77)"
                    />
                  </svg>

                  <div className={styles.ringCenter}>
                    <span className={styles.ringPillPrimary}>
                      10m break
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 14 14"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M2.5 7.4L5.6 10.5L11.5 3.8"
                          stroke="var(--lp-accent, #501DF5)"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span className={styles.ringPillSecondary}>9 min</span>
                  </div>
                </div>
              </div>
            </article>

            {/* Card 4: Bottom-right */}
            <article className={styles.card}>
              <div className={styles.copyCol}>
                <span className={clsx(styles.pill, styles.pillExplore)}>
                  <svg
                    className={styles.pillIcon}
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle
                      cx="8"
                      cy="8"
                      r="5.8"
                      stroke="#D96B27"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M10.4 5.6L8.9 8.9L5.6 10.4L7.1 7.1L10.4 5.6Z"
                      fill="#D96B27"
                    />
                  </svg>
                  Mood to explore
                </span>
                <p className={styles.cardTitle}>
                  Opens a curious side-quest from saves.
                </p>
              </div>

              <div className={clsx(styles.visualPanel, styles.panelExplore)}>
                <div className={styles.exploreStage}>
                  <svg
                    className={styles.exploreArrow}
                    viewBox="0 0 98 54"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle
                      cx="10"
                      cy="38"
                      r="4.2"
                      fill="#FFFFFF"
                      stroke="var(--lp-accent, #501DF5)"
                      strokeWidth="2"
                    />
                    <path
                      d="M18 39C31 39 42 36 53 29"
                      stroke="var(--lp-accent-soft, #9F8DF7)"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeDasharray="1 7"
                    />
                    <path
                      d="M57 26C66 20 75 18 89 19"
                      stroke="var(--lp-accent, #501DF5)"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M83 14L90.5 19.2L82.5 23.8"
                      stroke="var(--lp-accent, #501DF5)"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>

                  <div className={styles.exploreTile} aria-hidden="true">
                    <svg
                      className={styles.compassStarSvg}
                      viewBox="0 0 56 56"
                      fill="none"
                    >
                      {/* 8 radial rays */}
                      <path
                        d="M28 5V10M28 46V51M5 28H10M46 28H51M12 12L15.5 15.5M40.5 40.5L44 44M44 12L40.5 15.5M15.5 40.5L12 44"
                        stroke="var(--lp-accent-soft, #9D84F7)"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                      {/* 4-point compass star */}
                      <path
                        d="M28 13L31.8 24.2L43 28L31.8 31.8L28 43L24.2 31.8L13 28L24.2 24.2L28 13Z"
                        fill="var(--lp-accent, #5A2DF6)"
                      />
                      <path
                        d="M28 13L31.8 24.2L28 28V13Z"
                        fill="var(--lp-accent-soft, #8464FA)"
                      />
                    </svg>
                  </div>
                </div>

                <span className={styles.bottomPill}>Explore · 7 min</span>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
