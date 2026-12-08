import React from 'react';

export type CrowPose = 'peek' | 'sleep' | 'look-up' | 'cheer';

export interface CrowProps {
  pose?: CrowPose;
  className?: string;
  /** Rendered width in px; height follows the 92:58 artwork ratio. */
  width?: number;
}

const BODY = '#121318';

/** The Undone crow mascot. Decorative only. */
export function Crow({ pose = 'peek', className, width = 92 }: CrowProps) {
  const height = Math.round((width * 58) / 92);
  const eyesClosed = pose === 'sleep';
  const lookUp = pose === 'look-up';

  return (
    <svg className={className} width={width} height={height} viewBox="0 0 92 58" fill="none" aria-hidden="true">
      {pose === 'cheer' && (
        <g stroke="#FFB000" strokeWidth="2.4" strokeLinecap="round">
          <path d="M66 13L67.5 4.5" />
          <path d="M72 16L78 9.5" />
          <path d="M75.5 21L83 18.5" />
        </g>
      )}
      {pose === 'peek' && (
        <g stroke="#510BF6" strokeWidth="2.4" strokeLinecap="round">
          <path d="M66 13L67.5 4.5" />
          <path d="M72 16L78 9.5" />
          <path d="M75.5 21L83 18.5" />
        </g>
      )}
      {pose === 'sleep' && (
        <g fill="#6B7189" fontFamily="ui-monospace, monospace" fontSize="9" fontWeight="700">
          <text x="66" y="16">z</text>
          <text x="74" y="9">z</text>
        </g>
      )}
      <path d="M27 19C24 14 23 11 26.5 11.5C29 12 31 15 32 18Z" fill={BODY} />
      <path d="M32 17C31.5 11.5 32.5 8.5 35.5 10C37.5 11 37.5 14.5 36.5 17.5Z" fill={BODY} />
      <path d="M15 48C15 30 25.5 16 40.5 16C52 16 61.5 23.5 64 36.5C65 41.5 65.5 45.5 65.5 48H15Z" fill={BODY} />
      {eyesClosed ? (
        <>
          <path d="M60 31L72 30L61 34Z" fill={BODY} />
          <path d="M39.5 29.5Q43.5 32 47.5 29.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M49 27.5Q52.5 30 56 27.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M60 28L74 26L63 32.5Z" fill={BODY} />
          <path d="M62.5 33L72.5 36L61 36.5Z" fill={BODY} />
          <circle cx="43.5" cy="28.5" r="5.2" fill="#fff" />
          <circle cx={lookUp ? 44.6 : 45.6} cy={lookUp ? 26.4 : 28.2} r="2.3" fill={BODY} />
          <circle cx="52.5" cy="26.5" r="4.6" fill="#fff" />
          <circle cx={lookUp ? 53.4 : 54.4} cy={lookUp ? 24.4 : 26.2} r="2.1" fill={BODY} />
        </>
      )}
      <path
        d="M5 49.5C5 46 7.5 44 10.5 44C12 44 13 44.5 13.8 45.2C14.8 44 16.5 43.5 18 44C19.5 44.5 20.5 45.5 21 46.5C22.2 46.5 23.5 47.8 23.5 49.5C23.5 51.5 21.8 53 19.5 53H9C6.8 53 5 51.5 5 49.5Z"
        fill={BODY}
      />
      <path
        d="M58 49.5C58 46.2 60.2 44.2 63 44.2C64.4 44.2 65.5 44.7 66.2 45.4C67.2 44.2 69 43.8 70.6 44.3C72 44.8 73 45.8 73.5 46.8C74.8 46.8 76 48 76 49.6C76 51.5 74.4 53 72.2 53H61.8C59.6 53 58 51.5 58 49.5Z"
        fill={BODY}
      />
    </svg>
  );
}
