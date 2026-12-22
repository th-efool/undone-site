import clsx from 'clsx';
import styles from './FlexibleOrderSection.module.css';

export interface FlexibleOrderSectionProps {
  id?: string;
  className?: string;
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3.2 8.4L6.4 11.6L12.8 4.4"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArrowIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="22"
      height="14"
      viewBox="0 0 22 14"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2 7H19.5M19.5 7L14.5 2M19.5 7L14.5 12"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DashedArrowIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="28"
      height="14"
      viewBox="0 0 28 14"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2 7H24"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeDasharray="3.5 3.5"
      />
      <path
        d="M20 2.5L25.5 7L20 11.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3.2 3.2L10.8 10.8M10.8 3.2L3.2 10.8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="12"
      height="13"
      viewBox="0 0 12 13"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2 1.8C2 1.35 2.49 1.07 2.88 1.3L10.58 5.98C10.95 6.21 10.95 6.79 10.58 7.02L2.88 11.7C2.49 11.93 2 11.65 2 11.2V1.8Z"
        fill="currentColor"
      />
    </svg>
  );
}

function BrushUnderlineSvg() {
  return (
    <svg
      className={styles.brushUnderline}
      viewBox="0 0 360 18"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M4 14.2C88 8.4 222 4.6 354 7.8C356.5 7.9 357 9.4 353.5 9.8C234 8.2 104 11.2 7.5 16.5C3.5 16.7 1.2 14.4 4 14.2Z"
        fill="var(--lp-accent, #542CF6)"
      />
      <path
        d="M24 15.6C125 10.6 244 8.1 339 9.7"
        stroke="var(--lp-accent-soft, #7C5DFA)"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.65"
      />
    </svg>
  );
}

function JumpArcSvg() {
  return (
    <svg
      className={styles.jumpArc}
      viewBox="0 0 280 62"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 56C56 4 210 2 276 36"
        stroke="var(--lp-accent, #5324F6)"
        strokeWidth="2.5"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M267.5 36.5L277.5 37L272.5 28"
        stroke="var(--lp-accent, #5324F6)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function FlexibleOrderSection({
  id = 'flexible-order',
  className,
}: FlexibleOrderSectionProps) {
  return (
    <section id={id} className={clsx(styles.section, className)}>
      <div className={styles.container}>
        <header className={styles.header}>
          <h2 className={styles.heading}>
            Never stall out on a{' '}
            <span className={styles.highlightWrap}>
              <span className={styles.highlight}>heavy chapter</span>
              <BrushUnderlineSvg />
            </span>{' '}
            again.
          </h2>
          <p className={styles.subheading}>
            If you watched strictly in order, one dense lecture would stop you cold.
          </p>
        </header>

        <div className={styles.board}>
          {/* Top Lane: Normal Video Player */}
          <div className={styles.linearLane}>
            <h3 className={styles.linearHeader}>
              Normal Video Player · Strict Linear Order
            </h3>
            <div className={styles.flowRow}>
              <div className={styles.whitePill}>
                <span>Part 1</span>
                <CheckIcon className={styles.darkCheck} />
              </div>

              <ArrowIcon className={styles.arrow} />

              <div className={styles.whitePill}>
                <span>Part 2</span>
                <CheckIcon className={styles.darkCheck} />
              </div>

              <ArrowIcon className={styles.arrow} />

              <div className={styles.stalledPill}>
                <span>Part 3 · 45m Heavy Theory — Brain too tired, stalled here</span>
                <CloseIcon className={styles.stalledClose} />
              </div>

              <DashedArrowIcon className={styles.dashedArrow} />

              <div className={styles.fadedPill}>Part 4</div>

              <ArrowIcon className={styles.fadedArrow} />

              <div className={styles.fadedPill}>Part 5</div>
            </div>
          </div>

          {/* Bottom Lane: Undone Feed */}
          <div className={styles.undoneLane}>
            <h3 className={styles.undoneHeader}>
              Undone Feed · Adapts Across Your Playlists
            </h3>
            <div className={styles.undoneFlowRow}>
              <div className={styles.lavenderPill}>
                <span>Part 1</span>
                <CheckIcon className={styles.purpleCheck} />
              </div>

              <ArrowIcon className={styles.arrow} />

              <div className={clsx(styles.lavenderPill, styles.partTwoPill)}>
                <span>Part 2</span>
                <CheckIcon className={styles.purpleCheck} />
                <span className={styles.jumpOriginDot} aria-hidden="true" />
              </div>

              <div className={styles.skippedSlot}>
                <JumpArcSvg />
                <div className={styles.skippedPill}>
                  Part 3 · Saved for fresh focus
                </div>
              </div>

              <div className={styles.playingPill}>
                <span>Part 4 · Lighter Intuition · 6m — Playing now</span>
                <PlayIcon className={styles.playIcon} />
              </div>

              <ArrowIcon className={styles.arrow} />

              <div className={styles.nextPill}>Part 6 · Audio · 8m</div>
            </div>
          </div>

          {/* Bottom Divider & Takeaways */}
          <div className={styles.takeaways}>
            <div className={styles.takeawayItem}>
              <CheckIcon className={styles.takeawayCheck} />
              <span>Zero lost momentum</span>
            </div>
            <div className={styles.takeawayItem}>
              <CheckIcon className={styles.takeawayCheck} />
              <span>Pulls across all your playlists</span>
            </div>
            <div className={styles.takeawayItem}>
              <CheckIcon className={styles.takeawayCheck} />
              <span>Heavy parts wait until you&apos;re sharp</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
