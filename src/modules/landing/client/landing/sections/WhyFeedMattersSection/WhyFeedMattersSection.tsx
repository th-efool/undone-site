import React from 'react';
import clsx from 'clsx';
import styles from './WhyFeedMattersSection.module.css';

export interface WhyFeedMattersSectionProps {
  id?: string;
  className?: string;
}

const SLIDE_COUNT = 12;
const DEPTH_ROWS = [0, 1, 2] as const;

export function WhyFeedMattersSection({
  id = 'why-the-feed',
  className,
}: WhyFeedMattersSectionProps) {
  const headingId = `${id}-heading`;

  return (
    <section
      id={id}
      className={clsx(styles.section, className)}
      aria-labelledby={headingId}
    >
      <div className={styles.container}>
        <header className={styles.header}>
          <h2 id={headingId} className={styles.heading}>
            The secret wasn’t shorter videos.{' '}
            <span className={styles.headingAccent}>
              It was the feed.
              <svg
                className={styles.brushUnderline}
                viewBox="0 0 320 14"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M4 8.5C72 4.2 214 3.4 316 9.2C264 10.8 118 11.2 4 8.5Z"
                  fill="var(--lp-accent, #5123F5)"
                />
                <path
                  d="M10 8.5C82 5.2 216 4.8 312 9.4"
                  stroke="var(--lp-accent, #5123F5)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h2>
          <p className={styles.subtitle}>
            Feeds won by adapting to your attention — not shrinking real depth.
          </p>
        </header>

        <div className={styles.grid}>
          {/* Card 1: 2-Hour Rigid Courses */}
          <article className={styles.card}>
            <span className={clsx(styles.pill, styles.pillRigid)}>
              2-Hour Rigid Courses
            </span>

            <div className={styles.rigidBox}>
              <div className={styles.slideGrid} aria-hidden="true">
                {Array.from({ length: SLIDE_COUNT }).map((_, index) => (
                  <div key={index} className={styles.slideThumb}>
                    <div className={styles.slideLines}>
                      <span className={styles.slideLineLong} />
                      <span className={styles.slideLineShort} />
                    </div>
                    <div className={styles.slideIconRow}>
                      <svg
                        width="18"
                        height="12"
                        viewBox="0 0 18 12"
                        fill="none"
                        aria-hidden="true"
                      >
                        <circle cx="13.5" cy="3" r="1.8" fill="#BFC1C7" />
                        <path
                          d="M2 11L7.2 5L11.2 9.2L13.6 6.8L16.5 11H2Z"
                          fill="#BFC1C7"
                        />
                      </svg>
                    </div>
                  </div>
                ))}
              </div>

              <span className={styles.stalledPill}>Stalled at 3%</span>

              <div className={styles.playerBar}>
                <div className={styles.playerIcons} aria-hidden="true">
                  <svg width="10" height="12" viewBox="0 0 10 12" fill="none">
                    <rect x="1" y="1" width="2.8" height="10" rx="1" fill="currentColor" />
                    <rect x="6.2" y="1" width="2.8" height="10" rx="1" fill="currentColor" />
                  </svg>
                  <svg width="12" height="13" viewBox="0 0 12 13" fill="none">
                    <rect
                      x="1.5"
                      y="5.5"
                      width="9"
                      height="6.2"
                      rx="1.6"
                      stroke="currentColor"
                      strokeWidth="1.4"
                    />
                    <path
                      d="M3.6 5.5V3.8C3.6 2.47 4.67 1.4 6 1.4C7.33 1.4 8.4 2.47 8.4 3.8V5.5"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <circle cx="6" cy="8.5" r="0.9" fill="currentColor" />
                  </svg>
                </div>

                <div className={styles.playerTrack} aria-hidden="true">
                  <div className={styles.playerFill} />
                  <span className={styles.playerDot} />
                </div>

                <span className={styles.playerTime}>2:45:00</span>
              </div>
            </div>

            <p className={styles.cardCaption}>
              Demands two free hours you never have.
            </p>
          </article>

          {/* Card 2: 2-Minute Summary Apps */}
          <article className={styles.card}>
            <span className={clsx(styles.pill, styles.pillSummary)}>
              2-Minute Summary Apps
            </span>

            <div className={styles.summaryBox}>
              <div className={styles.cutGuide}>
                <svg
                  className={styles.scissorsIcon}
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    cx="7.5"
                    cy="5.5"
                    r="2.6"
                    stroke="#854D0E"
                    strokeWidth="1.8"
                  />
                  <circle
                    cx="16.5"
                    cy="5.5"
                    r="2.6"
                    stroke="#854D0E"
                    strokeWidth="1.8"
                  />
                  <path
                    d="M9.1 7.6L14.8 18.2M14.9 7.6L9.2 18.2"
                    stroke="#854D0E"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>

                <div className={styles.cutLine} aria-hidden="true" />

                <div className={styles.depthBars}>
                  {DEPTH_ROWS.map((row) => (
                    <div key={row} className={styles.depthBarRow}>
                      <div className={styles.depthBarLeft}>Real Depth</div>
                      <div className={styles.depthBarRight} aria-hidden="true" />
                    </div>
                  ))}
                </div>
              </div>

              <div className={styles.scrapsCluster} aria-hidden="true">
                <svg width="200" height="34" viewBox="0 0 200 34" fill="none">
                  <path
                    d="M28 18L42 15L46 24L30 26L26 21Z"
                    fill="#F3E5C8"
                    stroke="#E2CFA8"
                    strokeWidth="1"
                  />
                  <path
                    d="M58 6L74 4L78 16L62 18L56 12Z"
                    fill="#F3E5C8"
                    stroke="#E2CFA8"
                    strokeWidth="1"
                  />
                  <path
                    d="M78 21L96 19L100 30L80 31L75 25Z"
                    fill="#F3E5C8"
                    stroke="#E2CFA8"
                    strokeWidth="1"
                  />
                  <path
                    d="M110 13L122 10L125 20L112 22L108 17Z"
                    fill="#F3E5C8"
                    stroke="#E2CFA8"
                    strokeWidth="1"
                  />
                  <path
                    d="M138 6L154 7L152 19L136 18L135 11Z"
                    fill="#F3E5C8"
                    stroke="#E2CFA8"
                    strokeWidth="1"
                  />
                  <path
                    d="M156 22L173 20L176 29L159 31L154 26Z"
                    fill="#F3E5C8"
                    stroke="#E2CFA8"
                    strokeWidth="1"
                  />
                </svg>
              </div>

              <span className={styles.triviaPill}>
                <span>Watered-down trivia</span>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </div>

            <p className={styles.cardCaption}>
              Shrinks courses by stripping out depth.
            </p>
          </article>

          {/* Card 3: Undone Adaptive Feed */}
          <article className={clsx(styles.card, styles.cardFeatured)}>
            <span className={clsx(styles.pill, styles.pillUndone)}>
              Undone Adaptive Feed
            </span>

            <div className={styles.undoneBox}>
              <div className={styles.playlistCard}>
                <p className={styles.playlistTitle}>
                  Your Real Playlists · 100% Depth
                </p>
                <div className={styles.playlistBars} aria-hidden="true">
                  <span className={styles.playlistBar} />
                  <span className={styles.playlistBar} />
                  <span className={styles.playlistBar} />
                </div>
              </div>

              <div className={styles.stemConnector} aria-hidden="true" />

              <span className={styles.matchedPill}>Matched to right now</span>

              <svg
                className={styles.branchSvg}
                viewBox="0 0 240 36"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M120 0V10C120 13.3137 117.314 16 114 16H64C60.6863 16 58 18.6863 58 22V33"
                  stroke="var(--lp-accent, #5528F6)"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M53.5 28.5L58 33.5L62.5 28.5"
                  stroke="var(--lp-accent, #5528F6)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M120 0V10C120 13.3137 122.686 16 126 16H176C179.314 16 182 18.6863 182 22V33"
                  stroke="var(--lp-accent, #5528F6)"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M177.5 28.5L182 33.5L186.5 28.5"
                  stroke="var(--lp-accent, #5528F6)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>

              <div className={styles.durationRow}>
                <div className={styles.durationCard}>
                  <svg
                    width="12"
                    height="14"
                    viewBox="0 0 12 14"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path d="M1 1.5L11 7L1 12.5V1.5Z" fill="var(--lp-accent, #5528F6)" />
                  </svg>
                  <span>7 min</span>
                </div>

                <div className={styles.durationCard}>
                  <svg
                    width="12"
                    height="14"
                    viewBox="0 0 12 14"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path d="M1 1.5L11 7L1 12.5V1.5Z" fill="var(--lp-accent, #5528F6)" />
                  </svg>
                  <span>9 min</span>
                </div>
              </div>
            </div>

            <p className={styles.cardCaption}>
              Full-depth courses you chose, adapted live to you.
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
