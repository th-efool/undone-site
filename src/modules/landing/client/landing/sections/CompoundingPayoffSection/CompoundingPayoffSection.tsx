import React from 'react';
import clsx from 'clsx';
import styles from './CompoundingPayoffSection.module.css';

export interface CompoundingPayoffSectionProps {
  id?: string;
  className?: string;
}

function HeadphonesIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4 13V12C4 7.58172 7.58172 4 12 4C16.4183 4 20 7.58172 20 12V13"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <rect x="3" y="13" width="4.5" height="7" rx="2.25" fill="#FFFFFF" />
      <rect x="16.5" y="13" width="4.5" height="7" rx="2.25" fill="#FFFFFF" />
    </svg>
  );
}

function LightningIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M13.5 2.5L5.5 13.5H11.5L10.5 21.5L18.5 10.5H12.5L13.5 2.5Z"
        fill="#FBBF24"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M19.5 14.5C18.2 15.1 16.7 15.3 15.2 15C11.4 14.3 8.8 10.6 9.5 6.8C9.8 5.3 10.6 4 11.7 3C7.3 3.4 3.8 7.1 3.8 11.7C3.8 16.6 7.7 20.5 12.6 20.5C15.8 20.5 18.6 18.7 20.1 16C19.9 15.5 19.7 15 19.5 14.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

function CompassIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="#FFFFFF" strokeWidth="2" />
      <path
        d="M15.4 8.6L13.5 13.5L8.6 15.4L10.5 10.5L15.4 8.6Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

const SESSION_PILLS = [
  { label: 'Tue Bus · +8m', icon: <HeadphonesIcon /> },
  { label: 'Wed Break · +10m', icon: <LightningIcon /> },
  { label: 'Thu Couch · +6m', icon: <MoonIcon /> },
  { label: 'Fri Walk · +9m', icon: <CompassIcon /> },
];

export function CompoundingPayoffSection({
  id = 'compounding-payoff',
  className,
}: CompoundingPayoffSectionProps) {
  return (
    <section id={id} className={clsx(styles.section, className)}>
      <div className={styles.container}>
        <header className={styles.header}>
          <h2 className={styles.headline}>
            Finish courses you put off{' '}
            <span className={styles.headlineAccent}>
              for months.
              <svg
                className={styles.brushUnderline}
                viewBox="0 0 280 18"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M3 13.5C68 5.5 178 3.5 277 11.5C228 9.2 114 9.5 18 15.5"
                  stroke="var(--lp-accent, #481BF5)"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </h2>
          <p className={styles.subheadline}>
            Wasted pockets of time quietly stack into finished goals.
          </p>
        </header>

        <div className={styles.stage}>
          <div className={styles.stageGlowAmber} aria-hidden="true" />
          <div className={styles.stageGlowViolet} aria-hidden="true" />

          <div className={styles.stageInner}>
            <div className={styles.topRow}>
              {SESSION_PILLS.map((pill, index) => (
                <React.Fragment key={pill.label}>
                  <div className={styles.pillSlot}>
                    <div className={styles.pill}>
                      <span className={styles.pillIcon}>{pill.icon}</span>
                      <span>{pill.label}</span>
                    </div>
                    <div className={styles.tick} aria-hidden="true" />
                  </div>
                  {index < SESSION_PILLS.length - 1 && (
                    <span className={styles.plusSign} aria-hidden="true">
                      +
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>

            <div className={styles.middleRow}>
              <div
                className={styles.progressTrack}
                role="progressbar"
                aria-valuenow={100}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Course completion progress"
              >
                <span
                  className={clsx(styles.segmentDivider, styles.divider25)}
                  aria-hidden="true"
                />
                <span
                  className={clsx(styles.segmentDivider, styles.divider50)}
                  aria-hidden="true"
                />
                <span
                  className={clsx(styles.segmentDivider, styles.divider75)}
                  aria-hidden="true"
                />
              </div>

              <div className={styles.completionBadge}>
                100% — Procrastinated Course Finished ✓
              </div>
            </div>

            <div className={styles.bottomRow}>
              <span>Zero two-hour study blocks</span>
              <span className={styles.dot} aria-hidden="true">
                •
              </span>
              <span>Zero weekend cramming</span>
              <span className={styles.dot} aria-hidden="true">
                •
              </span>
              <span>Real courses completed naturally</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
