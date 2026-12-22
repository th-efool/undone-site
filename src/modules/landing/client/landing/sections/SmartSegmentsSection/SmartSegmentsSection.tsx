import clsx from 'clsx';
import styles from './SmartSegmentsSection.module.css';

export interface SmartSegmentsSectionProps {
  id?: string;
  className?: string;
}

interface SituationCapsule {
  id: string;
  title: string;
  detail: string;
  duration: string;
  highlighted?: boolean;
  icon: 'headphones' | 'bolt' | 'plane' | 'moon';
  targetY: number;
}

const SITUATION_CAPSULES: SituationCapsule[] = [
  {
    id: 'bus',
    title: 'On a bus',
    detail: 'Audio-friendly part',
    duration: '8m',
    icon: 'headphones',
    targetY: 35,
  },
  {
    id: 'break',
    title: 'Have 10 minutes',
    detail: 'Fits your break',
    duration: '6m',
    highlighted: true,
    icon: 'bolt',
    targetY: 119,
  },
  {
    id: 'curious',
    title: 'Feeling curious',
    detail: 'Exploratory part',
    duration: '7m',
    icon: 'plane',
    targetY: 203,
  },
  {
    id: 'tired',
    title: 'Tired tonight',
    detail: 'Lighter intuition',
    duration: '5m',
    icon: 'moon',
    targetY: 287,
  },
];

function CapsuleIcon({ icon }: { icon: SituationCapsule['icon'] }) {
  switch (icon) {
    case 'headphones':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 13V12C4 7.58172 7.58172 4 12 4C16.4183 4 20 7.58172 20 12V13"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <rect x="3.5" y="13" width="4.5" height="7" rx="2.25" fill="#FFFFFF" />
          <rect x="16" y="13" width="4.5" height="7" rx="2.25" fill="#FFFFFF" />
        </svg>
      );
    case 'bolt':
      return (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M13.5 2.5L5.5 13.5H12L10.5 21.5L18.5 10.5H12L13.5 2.5Z"
            fill="#FBBF24"
          />
        </svg>
      );
    case 'plane':
      return (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M21 3L3 10.5L10.2 13.4L13.1 20.6L21 3Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'moon':
      return (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M19.5 14.5C18.2 15.1 16.7 15.4 15.1 15.3C10.5 14.9 7.1 10.9 7.5 6.3C7.6 5.1 8 4 8.6 3C5.1 4.1 2.7 7.4 2.7 11.3C2.7 16.1 6.6 20 11.4 20C15 20 18.1 17.7 19.5 14.5Z"
            fill="#FFFFFF"
          />
        </svg>
      );
  }
}

export function SmartSegmentsSection({
  id = 'how-it-works',
  className,
}: SmartSegmentsSectionProps) {
  return (
    <section
      id={id}
      className={clsx(styles.section, className)}
      aria-labelledby={`${id}-heading`}
    >
      <div className={styles.container}>
        <span className={styles.eyebrow}>HOW IT WORKS</span>

        <h2 id={`${id}-heading`} className={styles.heading}>
          <span className={styles.headingLine}>
            Your material doesn&apos;t need to be short.
          </span>
          <span className={styles.headingLine}>
            Undone{' '}
            <span className={styles.accentWrap}>
              <span className={styles.accent}>makes it fit.</span>
              <svg
                className={styles.brushUnderline}
                viewBox="0 0 280 14"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M3 10.5C68 4.2 192 2.6 277 5.8"
                  stroke="var(--lp-accent, #4D15F8)"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </span>
        </h2>

        <p className={styles.subtitle}>
          Paste any normal YouTube video, lecture, or playlist you already saved.
        </p>

        <div className={styles.board}>
          <div className={styles.courseCard}>
            <div className={styles.cardTopRow}>
              <span className={styles.courseBadge}>Normal Long-Form Course</span>
              <span className={styles.youtubeBadge} aria-label="YouTube">
                <svg width="14" height="12" viewBox="0 0 14 12" fill="none" aria-hidden="true">
                  <path d="M12.2 6L3.2 10.8V1.2L12.2 6Z" fill="#FFFFFF" />
                </svg>
              </span>
            </div>

            <div className={styles.previewBox} aria-hidden="true">
              <div className={styles.diagramRow}>
                <div className={styles.diagramBox} />
                <div className={styles.diagramConnector} />
                <div className={styles.diagramCenterNode}>
                  <svg width="30" height="28" viewBox="0 0 30 28" fill="none">
                    <circle cx="15" cy="6.5" r="3.2" stroke="var(--lp-accent, #4D15F8)" strokeWidth="2.1" />
                    <circle cx="8" cy="21" r="3.2" stroke="var(--lp-accent, #4D15F8)" strokeWidth="2.1" />
                    <circle cx="22" cy="21" r="3.2" stroke="var(--lp-accent, #4D15F8)" strokeWidth="2.1" />
                    <path
                      d="M13.4 9.3L9.4 18.1M16.6 9.3L20.6 18.1"
                      stroke="var(--lp-accent, #4D15F8)"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
                <div className={styles.diagramConnector} />
                <div className={styles.diagramBox} />
              </div>

              <div className={styles.progressTrack}>
                <div className={styles.progressFill} />
              </div>
            </div>

            <h3 className={styles.courseTitle}>Distributed Systems Full Course</h3>

            <span className={styles.courseMetaPill}>2h 14m &bull; 18 Videos</span>
          </div>

          <div className={styles.fanOutWrap} aria-hidden="true">
            <svg
              className={styles.fanOutSvg}
              viewBox="0 0 220 322"
              preserveAspectRatio="none"
            >
              <path
                d="M 0 178 C 96 178, 108 35, 220 35"
                fill="none"
                stroke="var(--lp-accent-soft, #8B6EF9)"
                strokeWidth="1.8"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M 0 178 C 98 178, 114 119, 220 119"
                fill="none"
                stroke="var(--lp-accent, #5222F6)"
                strokeWidth="3.2"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M 0 178 C 98 178, 114 203, 220 203"
                fill="none"
                stroke="var(--lp-accent-soft, #8B6EF9)"
                strokeWidth="1.8"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M 0 178 C 96 178, 108 287, 220 287"
                fill="none"
                stroke="var(--lp-accent-soft, #8B6EF9)"
                strokeWidth="1.8"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            <span className={styles.originDot} />

            {SITUATION_CAPSULES.map((capsule) => (
              <span
                key={capsule.id}
                className={clsx(
                  styles.targetDot,
                  capsule.highlighted && styles.targetDotActive
                )}
                style={{ top: `${capsule.targetY}px` }}
              />
            ))}
          </div>

          <div className={styles.capsulesList}>
            {SITUATION_CAPSULES.map((capsule) => (
              <div
                key={capsule.id}
                className={clsx(
                  styles.capsule,
                  capsule.highlighted && styles.capsuleHighlighted
                )}
              >
                <span className={styles.iconBadge}>
                  <CapsuleIcon icon={capsule.icon} />
                </span>
                <span className={styles.capsuleText}>
                  <strong className={styles.capsuleLead}>{capsule.title}</strong>{' '}
                  <span
                    className={
                      capsule.highlighted
                        ? styles.capsuleMetaAccent
                        : styles.capsuleMeta
                    }
                  >
                    &middot; {capsule.detail} &middot; {capsule.duration}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
