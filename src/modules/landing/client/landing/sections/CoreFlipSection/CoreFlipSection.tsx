import React from 'react';
import clsx from 'clsx';
import styles from './CoreFlipSection.module.css';

export interface CoreFlipSectionProps {
  id?: string;
  className?: string;
}

interface RoutingItem {
  id: string;
  condition: string;
  outcome: string;
  circleBg: string;
  pillBg: string;
  pillColor: string;
  icon: React.ReactNode;
}

const ROUTING_ITEMS: RoutingItem[] = [
  {
    id: 'tired',
    condition: 'Tired',
    outcome: 'Lighter part',
    circleBg: 'var(--lp-tint, #EFE9FE)',
    pillBg: 'var(--lp-tint, #EAE2FE)',
    pillColor: 'var(--lp-accent, #4A18D9)',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M20.354 15.354A9 9 0 0 1 8.646 3.646 9.003 9.003 0 0 0 12 21a9.003 9.003 0 0 0 8.354-5.646Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'bus',
    condition: 'On a bus',
    outcome: 'Audio-friendly part',
    circleBg: '#E6F0FD',
    pillBg: '#DCEBFE',
    pillColor: '#15439E',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 14v-2a8 8 0 1 1 16 0v2"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x="3.5"
          y="13.5"
          width="4"
          height="6"
          rx="1.5"
          stroke="currentColor"
          strokeWidth="2"
        />
        <rect
          x="16.5"
          y="13.5"
          width="4"
          height="6"
          rx="1.5"
          stroke="currentColor"
          strokeWidth="2"
        />
      </svg>
    ),
  },
  {
    id: 'ten-minutes',
    condition: '10 minutes',
    outcome: 'Piece that fits 10m',
    circleBg: '#FDF0D5',
    pillBg: '#FBE6B7',
    pillColor: '#7D4408',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="13" r="7.5" stroke="currentColor" strokeWidth="2" />
        <path
          d="M9.5 3h5M12 3v2.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M12.6 9.5 10.2 13h2.6l-.8 3.5 2.8-3.6h-2.5l.3-3.4Z"
          fill="currentColor"
        />
      </svg>
    ),
  },
  {
    id: 'curious',
    condition: 'Curious',
    outcome: 'Exploratory part',
    circleBg: 'var(--lp-tint, #F8E9FB)',
    pillBg: 'var(--lp-tint, #F1E2FC)',
    pillColor: 'var(--lp-accent, #5B13B5)',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M21 3 10 14"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="m21 3-6.5 18-4-7-7-4L21 3Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
];

export function CoreFlipSection({ id = 'core-flip', className }: CoreFlipSectionProps) {
  return (
    <section id={id} className={clsx(styles.section, className)}>
      <div className={styles.inner}>
        <header className={styles.header}>
          <h2 className={styles.heading}>
            Courses expect two free hours. Undone adapts to{' '}
            <span className={styles.highlight}>
              your life.
              <svg
                className={styles.underlineSvg}
                viewBox="0 0 220 16"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M3 11.5C48 5.2 138 3.8 217 8.4C144 9.1 56 10.5 3 13.5Z"
                  fill="var(--lp-accent, #510BF6)"
                />
                <path
                  d="M4 11.5C52 6.8 142 5.4 216 8.6"
                  stroke="var(--lp-accent, #510BF6)"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h2>
          <p className={styles.subtitle}>
            Bring any normal YouTube video or playlist — no pre-made microlearning needed.
          </p>
        </header>

        <div className={styles.grid}>
          {/* Left Card: Pause Your Life */}
          <div className={styles.pauseCard}>
            <div className={styles.cardHeader}>
              <svg
                className={styles.pauseHeaderIcon}
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
              >
                <rect x="3" y="2.5" width="5" height="15" rx="2" fill="currentColor" />
                <rect x="12" y="2.5" width="5" height="15" rx="2" fill="currentColor" />
              </svg>
              <h3 className={styles.pauseTitle}>Pause Your Life</h3>
            </div>

            <div className={styles.pauseVisual}>
              <div className={styles.scheduleBox}>
                <span className={styles.coralDot} aria-hidden="true" />
                <div className={styles.scheduleContent}>
                  <svg
                    className={styles.scheduleIcon}
                    width="44"
                    height="44"
                    viewBox="0 0 44 44"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect
                      x="5"
                      y="9"
                      width="26"
                      height="24"
                      rx="4"
                      stroke="currentColor"
                      strokeWidth="2.4"
                    />
                    <path
                      d="M5 16h26M12 5v6M24 5v6"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <circle
                      cx="31"
                      cy="30"
                      r="8.5"
                      fill="#F8F6F2"
                      stroke="currentColor"
                      strokeWidth="2.4"
                    />
                    <path
                      d="M31 25.8V30l2.8 1.8"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <div className={styles.scheduleText}>
                    <span>2-Hour</span>
                    <span>Study Block</span>
                  </div>
                </div>
              </div>

              <div className={styles.pillsStack}>
                <div className={styles.interruptionPill}>
                  <svg
                    className={styles.pillIcon}
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect
                      x="3"
                      y="7"
                      width="15"
                      height="11"
                      rx="2"
                      stroke="currentColor"
                      strokeWidth="1.9"
                    />
                    <path
                      d="M8 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 13 5v2"
                      stroke="currentColor"
                      strokeWidth="1.9"
                    />
                    <circle
                      cx="17.5"
                      cy="16.5"
                      r="4.5"
                      fill="#FFFFFF"
                      stroke="currentColor"
                      strokeWidth="1.9"
                    />
                    <path
                      d="M17.5 14.3v2.2l1.4 1"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span>Work ran late</span>
                </div>

                <div className={clsx(styles.interruptionPill, styles.pillShiftRight)}>
                  <svg
                    className={styles.pillIcon}
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect
                      x="5"
                      y="4"
                      width="14"
                      height="14"
                      rx="3"
                      stroke="currentColor"
                      strokeWidth="1.9"
                    />
                    <path
                      d="M5 11.5h14M8 18v2.5M16 18v2.5M8.5 14.8h.5M15 14.8h.5"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    />
                    <path
                      d="M9 7h6"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>On a bus</span>
                </div>

                <div className={clsx(styles.interruptionPill, styles.pillShiftLeft)}>
                  <svg
                    className={styles.pillIcon}
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 10.5c2.2 3 5 4.5 8 4.5s5.8-1.5 8-4.5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="m6.5 13.5-1.8 2.5M10 14.8l-.8 2.8M14 14.8l.8 2.8M17.5 13.5l1.8 2.5"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>Too tired</span>
                </div>
              </div>
            </div>

            <div className={styles.stalledBar}>
              <svg
                className={styles.stalledPauseIcon}
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <rect x="2.5" y="2" width="4" height="12" rx="1.5" fill="currentColor" />
                <rect x="9.5" y="2" width="4" height="12" rx="1.5" fill="currentColor" />
              </svg>
              <div className={styles.progressTrack} aria-hidden="true">
                <div className={styles.progressNub} />
              </div>
              <span className={styles.stalledLabel}>Saved playlist · 3%</span>
            </div>
          </div>

          {/* Right Card: Adapted to Your Life */}
          <div className={styles.adaptedCard}>
            <div className={styles.cardHeader}>
              <span className={styles.adaptedDot} aria-hidden="true" />
              <h3 className={styles.adaptedTitle}>Adapted to Your Life</h3>
            </div>

            <div className={styles.routingList}>
              {ROUTING_ITEMS.map((item) => (
                <div key={item.id} className={styles.routingRow}>
                  <span
                    className={styles.rowIconCircle}
                    style={{ backgroundColor: item.circleBg }}
                  >
                    {item.icon}
                  </span>
                  <span className={styles.rowCondition}>{item.condition}</span>
                  <span className={styles.rowArrow} aria-hidden="true">
                    <svg width="24" height="14" viewBox="0 0 24 14" fill="none">
                      <path
                        d="M2 7h19m0 0-4.8-4.8M21 7l-4.8 4.8"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span
                    className={styles.rowPill}
                    style={{ backgroundColor: item.pillBg, color: item.pillColor }}
                  >
                    {item.outcome}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
