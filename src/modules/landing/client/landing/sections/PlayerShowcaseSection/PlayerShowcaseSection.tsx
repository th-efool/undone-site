'use client';

import React, { useState } from 'react';
import clsx from 'clsx';
import styles from './PlayerShowcaseSection.module.css';

export interface PlayerShowcaseSectionProps {
  id?: string;
  className?: string;
}

interface MoodOption {
  id: string;
  ariaLabel: string;
  legendText: string;
  arcRotationDeg: number;
}

const MOOD_OPTIONS: MoodOption[] = [
  {
    id: 'bus',
    ariaLabel: 'Bus mode: Audio part',
    legendText: 'Bus \u2192 Audio part',
    arcRotationDeg: -35,
  },
  {
    id: 'break',
    ariaLabel: '10m mode: Fits break',
    legendText: '10m \u2192 Fits break',
    arcRotationDeg: 0,
  },
  {
    id: 'curious',
    ariaLabel: 'Curious mode: Explore',
    legendText: 'Curious \u2192 Explore',
    arcRotationDeg: 40,
  },
  {
    id: 'tired',
    ariaLabel: 'Tired mode: Lighter part',
    legendText: 'Tired \u2192 Lighter part',
    arcRotationDeg: 85,
  },
];

const PROGRESS_PILLS = [0, 1, 2, 3, 4, 5];
const ACTIVE_PILL_INDEX = 3;

function HeadphonesIcon({ size = 15, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 13.5V12a8 8 0 0 1 16 0v1.5"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <rect x="3" y="13" width="4.2" height="7" rx="2" fill={color} />
      <rect x="16.8" y="13" width="4.2" height="7" rx="2" fill={color} />
    </svg>
  );
}

function LightningIcon({ size = 15, color = '#FBBF24' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M13.2 2.5L5.5 13.2h5.8l-1 8.3 8.2-11h-5.8l.5-8Z"
        fill={color}
        stroke={color}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PaperPlaneIcon({ size = 14, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M21 3L3.5 10.6l6.7 2.8L13 20.1 21 3Z"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M10.2 13.4L21 3" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function CrescentMoonIcon({ size = 14, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20.2 14.8A8.5 8.5 0 0 1 9.2 3.8a8.5 8.5 0 1 0 11 11Z"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function renderMoodIcon(index: number, size: number) {
  switch (index) {
    case 0:
      return <HeadphonesIcon size={size} color="currentColor" />;
    case 1:
      return <LightningIcon size={size} color="#FBBF24" />;
    case 2:
      return <PaperPlaneIcon size={size} color="currentColor" />;
    case 3:
    default:
      return <CrescentMoonIcon size={size} color="currentColor" />;
  }
}

// Deterministic 3D wireframe mountain ridge lines for the left peek card
const WIREFRAME_ROWS = Array.from({ length: 18 }, (_, rowIdx) => {
  const baseY = 58 + rowIdx * 10.5;
  const points: string[] = [];
  for (let col = 0; col <= 16; col += 1) {
    const x = col * 7.5;
    const normX = col / 16;
    const peak1 = Math.exp(-Math.pow((normX - 0.34) * 3.8, 2)) * 34;
    const peak2 = Math.exp(-Math.pow((normX - 0.72) * 4.5, 2)) * 18;
    const wave = Math.sin(normX * Math.PI * 3 + rowIdx * 0.45) * 4.5;
    const attenuation = 1 - rowIdx * 0.032;
    const y = baseY - (peak1 + peak2 + wave) * Math.max(0.25, attenuation);
    points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return {
    id: rowIdx,
    d: `M${points.join(' L')}`,
    opacity: (0.16 + Math.sin((rowIdx / 17) * Math.PI) * 0.42).toFixed(2),
  };
});

// Muted blurred code line widths for the right peek card
const CODE_LINES = [
  { y: 20, x: 18, w: 38, color: '#64748B', o: 0.45 },
  { y: 31, x: 26, w: 54, color: 'var(--lp-accent-soft, #818CF8)', o: 0.35 },
  { y: 42, x: 26, w: 42, color: '#94A3B8', o: 0.3 },
  { y: 53, x: 34, w: 62, color: 'var(--lp-accent-soft, #A78BFA)', o: 0.38 },
  { y: 64, x: 34, w: 48, color: '#94A3B8', o: 0.28 },
  { y: 75, x: 26, w: 28, color: '#64748B', o: 0.32 },
  { y: 92, x: 18, w: 46, color: 'var(--lp-accent-soft, #818CF8)', o: 0.4 },
  { y: 103, x: 26, w: 68, color: '#94A3B8', o: 0.34 },
  { y: 114, x: 26, w: 52, color: '#60A5FA', o: 0.3 },
  { y: 125, x: 34, w: 60, color: '#94A3B8', o: 0.36 },
  { y: 136, x: 34, w: 36, color: 'var(--lp-accent-soft, #A78BFA)', o: 0.32 },
  { y: 147, x: 26, w: 44, color: '#64748B', o: 0.28 },
  { y: 164, x: 18, w: 56, color: 'var(--lp-accent-soft, #818CF8)', o: 0.35 },
  { y: 175, x: 26, w: 64, color: '#94A3B8', o: 0.3 },
  { y: 186, x: 26, w: 40, color: '#64748B', o: 0.26 },
  { y: 197, x: 18, w: 32, color: '#94A3B8', o: 0.24 },
];

export function PlayerShowcaseSection({
  id = 'player-showcase',
  className,
}: PlayerShowcaseSectionProps) {
  const [activeMood, setActiveMood] = useState<number>(1);
  const currentMood = MOOD_OPTIONS[activeMood] ?? MOOD_OPTIONS[1];

  return (
    <section id={id} className={clsx(styles.section, className)} aria-labelledby={`${id}-heading`}>
      <div className={styles.inner}>
        <header className={styles.header}>
          <h2 id={`${id}-heading`} className={styles.headline}>
            Match your moment.{' '}
            <span className={styles.headlineAccent}>Skip strict order.</span>
          </h2>
          <p className={styles.subtitle}>
            Normal players stall on heavy chapters — Undone jumps to what fits now.
          </p>
        </header>

        <div className={styles.stageWrapper}>
          {/* Floating Callout + Curved Arrow */}
          <div className={styles.calloutAnchor}>
            <span className={styles.calloutPill}>Spin for your mood or time</span>
            <svg
              className={styles.calloutArrow}
              viewBox="0 0 48 64"
              fill="none"
              aria-hidden="true"
            >
              {/* White halo stroke where arrow crosses onto the dark stage */}
              <path
                d="M12 2C5 22 10 42 36 53"
                stroke="#FFFFFF"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
              <path
                d="M28 45L38 54L25 58"
                stroke="#FFFFFF"
                strokeWidth="6.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Crisp purple arrow */}
              <path
                d="M12 2C5 22 10 42 36 53"
                stroke="var(--lp-accent, #4D19F6)"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <path
                d="M28 45L38 54L25 58"
                stroke="var(--lp-accent, #4D19F6)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {/* Dark /play Stage */}
          <div className={styles.stage}>
            {/* Small Upper-Left Corner Wheel */}
            <div className={styles.moodWheel} role="group" aria-label="Mood and time selector">
              <svg className={styles.wheelRingSvg} viewBox="0 0 78 78" fill="none" aria-hidden="true">
                <circle
                  cx="39"
                  cy="39"
                  r="33.5"
                  stroke="var(--lp-accent, #5D3BF6)"
                  strokeWidth="11"
                />
                {/* Bottom-left active white arc (~115deg) */}
                <circle
                  className={styles.wheelActiveArc}
                  cx="39"
                  cy="39"
                  r="33.5"
                  stroke="#FFFFFF"
                  strokeWidth="11"
                  strokeLinecap="butt"
                  strokeDasharray="68 211"
                  strokeDashoffset="-88"
                  style={{ transform: `rotate(${currentMood.arcRotationDeg}deg)` }}
                />
              </svg>

              {MOOD_OPTIONS.map((option, idx) => {
                const isActive = activeMood === idx;
                const btnPosClass =
                  idx === 0
                    ? styles.moodBtn0
                    : idx === 1
                      ? styles.moodBtn1
                      : idx === 2
                        ? styles.moodBtn2
                        : styles.moodBtn3;

                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isActive}
                    aria-label={option.ariaLabel}
                    onClick={() => setActiveMood(idx)}
                    className={clsx(
                      styles.moodBtn,
                      btnPosClass,
                      isActive && styles.moodBtnActive
                    )}
                  >
                    {renderMoodIcon(idx, 14)}
                  </button>
                );
              })}
            </div>

            {/* Top Center Progress Pills */}
            <div className={styles.progressPills} aria-hidden="true">
              {PROGRESS_PILLS.map((pillIdx) => (
                <span
                  key={pillIdx}
                  className={clsx(
                    styles.progressPill,
                    pillIdx === ACTIVE_PILL_INDEX && styles.progressPillActive
                  )}
                />
              ))}
            </div>

            {/* Stage Title */}
            <h3 className={styles.stageTitle}>Core Idea: How Distributed Systems Scale</h3>

            {/* Metadata Row */}
            <div className={styles.metaRow}>
              <span className={styles.ytGroup}>
                <span className={styles.ytBadge} aria-hidden="true">
                  <svg width="9" height="10" viewBox="0 0 10 12" fill="none">
                    <path d="M1.5 1.5L8.5 6L1.5 10.5V1.5Z" fill="#FFFFFF" />
                  </svg>
                </span>
                <span>YouTube</span>
              </span>

              <span className={styles.metaDot} aria-hidden="true">
                &bull;
              </span>

              <span className={styles.scorePill}>94% Channel / 89% Overall</span>

              <span className={styles.metaDot} aria-hidden="true">
                &bull;
              </span>

              <span className={styles.chunkText}>Chunk 4 of 9 &middot; 00:00 &ndash; 06:40</span>

              <span className={styles.metaDivider} aria-hidden="true">
                |
              </span>

              <span className={styles.episodeGroup}>
                <span className={styles.tvCircle} aria-hidden="true">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M8.5 4.5L12 8l3.5-3.5"
                      stroke="#FFFFFF"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="4.5"
                      y="8"
                      width="15"
                      height="11"
                      rx="2"
                      stroke="#FFFFFF"
                      strokeWidth="1.7"
                    />
                  </svg>
                </span>
                <span>S1:E2</span>
              </span>
            </div>

            {/* Left Side Peek: 3D Wireframe Mountain Mesh */}
            <div className={clsx(styles.sidePeek, styles.sidePeekLeft)} aria-hidden="true">
              <svg className={styles.sidePeekSvg} viewBox="0 0 114 248" fill="none">
                <defs>
                  <linearGradient id={`${id}-peek-left-fade`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#151824" stopOpacity="0.9" />
                    <stop offset="35%" stopColor="#151824" stopOpacity="0" />
                    <stop offset="85%" stopColor="#151824" stopOpacity="0" />
                    <stop offset="100%" stopColor="#151824" stopOpacity="0.95" />
                  </linearGradient>
                </defs>
                {WIREFRAME_ROWS.map((row) => (
                  <path
                    key={row.id}
                    d={row.d}
                    stroke="var(--lp-accent-soft, #8B7AF8)"
                    strokeWidth="1"
                    strokeOpacity={row.opacity}
                    fill="none"
                  />
                ))}
                <rect width="114" height="248" fill={`url(#${id}-peek-left-fade)`} />
              </svg>
            </div>

            {/* Right Side Peek: Muted Blurred Code Lines */}
            <div className={clsx(styles.sidePeek, styles.sidePeekRight)} aria-hidden="true">
              <svg className={styles.sidePeekSvg} viewBox="0 0 114 248" fill="none">
                <defs>
                  <filter id={`${id}-code-blur`} x="-10%" y="-10%" width="120%" height="120%">
                    <feGaussianBlur stdDeviation="1.3" />
                  </filter>
                </defs>
                <g filter={`url(#${id}-code-blur)`}>
                  {CODE_LINES.map((line, i) => (
                    <React.Fragment key={i}>
                      <circle cx="10" cy={line.y + 2.5} r="1.4" fill="#475569" fillOpacity="0.45" />
                      <rect
                        x={line.x}
                        y={line.y}
                        width={line.w}
                        height="5"
                        rx="2.5"
                        fill={line.color}
                        fillOpacity={line.o}
                      />
                    </React.Fragment>
                  ))}
                </g>
              </svg>
            </div>

            {/* Centered White Technical Slide */}
            <div className={styles.slideCard}>
              <div className={styles.diagramWrap}>
                <svg
                  className={styles.diagramSvg}
                  viewBox="0 0 740 245"
                  fill="none"
                  role="img"
                  aria-label="Distributed systems scaling architecture diagram: three clients connect through a load balancer to three application server replicas sharing one database"
                >
                  {/* Left Column: 3 Client Cards */}
                  {[24, 96, 168].map((yPos, idx) => (
                    <g key={idx} transform={`translate(22, ${yPos})`}>
                      <rect width="128" height="50" rx="10" fill="var(--lp-tint, #ECE8FC)" />
                      {/* Laptop Icon */}
                      <rect
                        x="20"
                        y="15"
                        width="22"
                        height="14"
                        rx="2"
                        stroke="#14161D"
                        strokeWidth="1.9"
                        fill="#FFFFFF"
                      />
                      <path
                        d="M16 32h30"
                        stroke="#14161D"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                      <text
                        x="58"
                        y="30"
                        fill="#14161D"
                        fontSize="14.5"
                        fontWeight="600"
                        fontFamily="var(--ud-font-sans), sans-serif"
                      >
                        Client
                      </text>
                    </g>
                  ))}

                  {/* Orthogonal Merge Arrow: Clients -> Load Balancer */}
                  <path
                    d="M150 49 H172 V193 H150"
                    stroke="#14161D"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path d="M150 121 H198" stroke="#14161D" strokeWidth="2" />
                  <path
                    d="M192 115.5 L199 121 L192 126.5"
                    stroke="#14161D"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {/* Load Balancer Card */}
                  <g transform="translate(202, 74)">
                    <rect
                      width="112"
                      height="94"
                      rx="12"
                      fill="var(--lp-tint, #EFEAFE)"
                      stroke="var(--lp-accent-soft, #7C5CFA)"
                      strokeWidth="2"
                    />
                    {/* 3-Node Network Icon */}
                    <path
                      d="M56 26 L45 40 M56 26 L67 40 M48 42 H64"
                      stroke="var(--lp-accent, #5D3BF6)"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <circle cx="56" cy="23" r="4" fill="var(--lp-tint, #EFEAFE)" stroke="var(--lp-accent, #5D3BF6)" strokeWidth="2" />
                    <circle cx="44" cy="42" r="4" fill="var(--lp-tint, #EFEAFE)" stroke="var(--lp-accent, #5D3BF6)" strokeWidth="2" />
                    <circle cx="68" cy="42" r="4" fill="var(--lp-tint, #EFEAFE)" stroke="var(--lp-accent, #5D3BF6)" strokeWidth="2" />
                    <text
                      x="56"
                      y="64"
                      textAnchor="middle"
                      fill="#14161D"
                      fontSize="14"
                      fontWeight="700"
                      fontFamily="var(--ud-font-sans), sans-serif"
                    >
                      Load
                    </text>
                    <text
                      x="56"
                      y="81"
                      textAnchor="middle"
                      fill="#14161D"
                      fontSize="14"
                      fontWeight="700"
                      fontFamily="var(--ud-font-sans), sans-serif"
                    >
                      Balancer
                    </text>
                  </g>

                  {/* Application Servers Group Box */}
                  <rect x="358" y="8" width="210" height="229" rx="14" fill="#F1F1F5" />
                  <text
                    x="463"
                    y="34"
                    textAnchor="middle"
                    fill="#14161D"
                    fontSize="14.5"
                    fontWeight="700"
                    fontFamily="var(--ud-font-sans), sans-serif"
                  >
                    Application Servers
                  </text>

                  {/* Orthogonal 3-Way Split Arrows: Load Balancer -> Replicas */}
                  <path d="M314 121 H342" stroke="#14161D" strokeWidth="2" />
                  <path
                    d="M388 73 H342 V193 H388"
                    stroke="#14161D"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path d="M342 133 H388" stroke="#14161D" strokeWidth="2" />
                  {[73, 133, 193].map((arrowY) => (
                    <path
                      key={arrowY}
                      d={`M382 ${arrowY - 5.5} L389 ${arrowY} L382 ${arrowY + 5.5}`}
                      stroke="#14161D"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ))}

                  {/* 3 Replica Cards */}
                  {[
                    { label: 'Replica 1', y: 49 },
                    { label: 'Replica 2', y: 109 },
                    { label: 'Replica 3', y: 169 },
                  ].map((replica) => (
                    <g key={replica.label} transform={`translate(392, ${replica.y})`}>
                      <rect width="148" height="48" rx="10" fill="var(--lp-tint, #E5E0FA)" />
                      {/* Server Rack Icon */}
                      <rect
                        x="18"
                        y="13"
                        width="22"
                        height="9.5"
                        rx="2"
                        fill="#FFFFFF"
                        stroke="#14161D"
                        strokeWidth="1.7"
                      />
                      <circle cx="22.5" cy="17.7" r="1.2" fill="#14161D" />
                      <rect
                        x="18"
                        y="25.5"
                        width="22"
                        height="9.5"
                        rx="2"
                        fill="#FFFFFF"
                        stroke="#14161D"
                        strokeWidth="1.7"
                      />
                      <circle cx="22.5" cy="30.2" r="1.2" fill="#14161D" />
                      <text
                        x="53"
                        y="29"
                        fill="#14161D"
                        fontSize="14"
                        fontWeight="600"
                        fontFamily="var(--ud-font-sans), sans-serif"
                      >
                        {replica.label}
                      </text>
                    </g>
                  ))}

                  {/* Orthogonal 3-Way Merge Arrow: Replicas -> Shared Database */}
                  <path
                    d="M540 73 H586 V193 H540"
                    stroke="#14161D"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path d="M540 133 H622" stroke="#14161D" strokeWidth="2" />
                  <path
                    d="M616 127.5 L623 133 L616 138.5"
                    stroke="#14161D"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {/* Shared Database Cylinder */}
                  <g transform="translate(628, 78)">
                    {/* Cylinder Body */}
                    <path
                      d="M4 15 V63 C4 70 20 75 38 75 C56 75 72 70 72 63 V15"
                      fill="#FFFFFF"
                      stroke="#14161D"
                      strokeWidth="2"
                    />
                    {/* Two Lavender Bands */}
                    <path
                      d="M5 31 C5 37.5 20.5 42 38 42 C55.5 42 71 37.5 71 31 V40 C71 46.5 55.5 51 38 51 C20.5 51 5 46.5 5 40 Z"
                      fill="var(--lp-line, #CFC4FC)"
                    />
                    <path
                      d="M5 49 C5 55.5 20.5 60 38 60 C55.5 60 71 55.5 71 49 V58 C71 64.5 55.5 69 38 69 C20.5 69 5 64.5 5 58 Z"
                      fill="var(--lp-line, #CFC4FC)"
                    />
                    {/* Re-stroke cylinder outline on top of bands */}
                    <path
                      d="M4 15 V63 C4 70 20 75 38 75 C56 75 72 70 72 63 V15"
                      fill="none"
                      stroke="#14161D"
                      strokeWidth="2"
                    />
                    {/* Top Ellipse */}
                    <ellipse
                      cx="38"
                      cy="15"
                      rx="34"
                      ry="11"
                      fill="#FFFFFF"
                      stroke="#14161D"
                      strokeWidth="2"
                    />
                    <text
                      x="38"
                      y="98"
                      textAnchor="middle"
                      fill="#14161D"
                      fontSize="14"
                      fontWeight="700"
                      fontFamily="var(--ud-font-sans), sans-serif"
                    >
                      Shared
                    </text>
                    <text
                      x="38"
                      y="115"
                      textAnchor="middle"
                      fill="#14161D"
                      fontSize="14"
                      fontWeight="700"
                      fontFamily="var(--ud-font-sans), sans-serif"
                    >
                      Database
                    </text>
                  </g>
                </svg>
              </div>

              {/* Bottom Slide Progress Bar (45%) */}
              <div className={styles.slideProgressTrack} aria-hidden="true">
                <div className={styles.slideProgressFill} />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Legend Row */}
        <div className={styles.legendRow} role="list" aria-label="Mood and time mode legend">
          {MOOD_OPTIONS.map((option, idx) => (
            <React.Fragment key={option.id}>
              {idx > 0 && (
                <span className={styles.legendDot} aria-hidden="true">
                  &bull;
                </span>
              )}
              <div className={styles.legendPill} role="listitem">
                {renderMoodIcon(idx, 16)}
                <span>{option.legendText}</span>
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
    </section>
  );
}
