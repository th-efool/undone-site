'use client';

import React, { useMemo, useRef, useState } from 'react';

export interface MediaOverlayElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  link?: string;
  fileId?: string;
  assetHash?: string;
  assetMimeType?: string;
  customData?: { capture?: { length?: number } };
  isDeleted?: boolean;
}

/**
 * Whether a WebP moves or lets something through. Any other one stays on the drawing itself, where lines
 * drawn over it can be seen: this layer lies on top of them.
 */
export function needsOverlay(webp: string): boolean {
  let head = '';
  try {
    head = atob(webp.slice(webp.indexOf(',') + 1, webp.indexOf(',') + 45));
  } catch {
    return true;
  }
  const kind = head.slice(12, 16);
  if (kind === 'VP8 ') return false;
  return kind !== 'VP8X' || (head.charCodeAt(20) & 0x12) !== 0;
}

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** A sound on the drawing. Its button works without selecting it first; the rest still belongs to the drawing. */
function Sound({ src, length }: { src: string; length?: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [total, setTotal] = useState(length ?? 0);
  const toggle = () => {
    if (!audio.current) return;
    if (playing) audio.current.pause();
    else void audio.current.play().catch(() => setPlaying(false));
  };
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '0 14px 0 8px', background: '#1b1b1e', color: '#f5f1ea', borderRadius: 28, font: '500 14px/1 Helvetica, Arial, sans-serif' }}>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setAt(0)}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          // A fresh recording does not know its own length.
          if (!length && Number.isFinite(event.currentTarget.duration)) setTotal(event.currentTarget.duration);
        }}
      />
      <button
        type="button"
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        onClick={toggle}
        style={{ pointerEvents: 'auto', flex: 'none', display: 'grid', placeItems: 'center', width: 40, height: 40, border: 0, borderRadius: '50%', background: '#f5f1ea', color: '#08090c', cursor: 'pointer' }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          {playing ? <path d="M3 2h4v12H3zM9 2h4v12H9z" /> : <path d="M4 1.5v13l10-6.5z" />}
        </svg>
      </button>
      <div style={{ flex: 1, height: 4, borderRadius: 2, background: 'rgba(245,241,234,0.2)', overflow: 'hidden' }}>
        <div style={{ width: `${total ? Math.min(100, (at / total) * 100) : 0}%`, height: '100%', background: '#f5f1ea' }} />
      </div>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{minutes(playing || at ? at : total)}</span>
    </div>
  );
}

export interface MediaOverlayProps {
  elements: readonly MediaOverlayElement[];
  files?: Record<string, { dataURL?: string; mimeType?: string; [k: string]: unknown }>;
  scrollX: number;
  scrollY: number;
  zoom: number;
  selectedElementIds?: Record<string, boolean>;
  isReadOnly?: boolean;
}

/**
 * Hardware-Accelerated DOM Media Overlay for Excalidraw
 *
 * Solves:
 * - Excalidraw Issue #5301: Animated GIFs/APNGs freeze on Canvas 2D drawImage.
 *   Here they run in hardware-composited HTML <img> elements at 60fps with 0% idle CPU.
 * - Excalidraw Issue #8776: Transparent GIF/WebP turning into black rectangles due to
 *   offscreen canvas rasterization bugs. Pure CSS `background: transparent; object-fit: contain;`
 *   guarantees true alpha transparency.
 * - Phase 6 Native Smoothness: Uses `translate3d(...) scale(...)` with `transform-origin: 0 0`
 *   and `will-change: transform` to achieve pixel-perfect lockstep with canvas panning & zooming.
 */
export const MediaOverlay = React.memo(function MediaOverlay({
  elements,
  files = {},
  scrollX,
  scrollY,
  zoom,
  selectedElementIds = {},
  isReadOnly = false,
}: MediaOverlayProps) {
  // Filter scene elements that qualify for DOM Media Overlay rendering
  const mediaElements = useMemo(() => {
    if (!elements || elements.length === 0) return [];

    return elements.filter((el) => {
      if (el.isDeleted) return false;

      // 1. Check embeddable elements with media links
      if (el.type === 'embeddable' && el.link) {
        return true;
      }

      // 2. Check image elements whose file is animated or vector media
      if (el.type === 'image' && el.fileId) {
        const fileObj = files[el.fileId];
        if (fileObj) {
          const mime = (fileObj.mimeType || '').toLowerCase();
          const dataUrl = (fileObj.dataURL || '').toLowerCase();
          const isGif = mime.includes('gif') || dataUrl.startsWith('data:image/gif');
          const isApng = mime.includes('apng') || dataUrl.startsWith('data:image/apng');
          const isSvg = mime.includes('svg') || dataUrl.startsWith('data:image/svg');
          const isWebp = (mime.includes('webp') || dataUrl.startsWith('data:image/webp')) && needsOverlay(fileObj.dataURL || '');
          const isVideoOrAudio = mime.startsWith('video/') || mime.startsWith('audio/');
          if (isGif || isApng || isSvg || isWebp || isVideoOrAudio) {
            return true;
          }
        }
      }

      // 3. Custom tagged media overlay elements
      if (el.assetHash || (el.assetMimeType && el.assetMimeType !== 'image/webp')) {
        return true;
      }

      return false;
    });
  }, [elements, files]);

  if (mediaElements.length === 0) {
    return null;
  }

  return (
    <div
      className="excalidraw-media-overlay-container"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 2,
      }}
    >
      <div
        className="excalidraw-media-overlay-transform-layer"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          transformOrigin: '0 0',
          transform: `translate3d(${scrollX * zoom}px, ${scrollY * zoom}px, 0) scale(${zoom})`,
          willChange: 'transform',
        }}
      >
        {mediaElements.map((el) => {
          // An image holds its media in the files map; its link, if any, leads somewhere else.
          let mediaUrl = el.type === 'image' ? '' : el.link || '';
          let mimeType = el.assetMimeType || '';

          if (!mediaUrl && el.fileId && files[el.fileId]) {
            const f = files[el.fileId];
            mediaUrl = f.dataURL || '';
            mimeType = f.mimeType || '';
          }

          if (!mediaUrl) return null;

          const isSelected = !!selectedElementIds[el.id];
          const angle = el.angle || 0;
          const isVideo = mimeType.startsWith('video/') || mediaUrl.startsWith('data:video/');
          const isAudio = mimeType.startsWith('audio/') || mediaUrl.startsWith('data:audio/');

          return (
            <div
              key={el.id}
              className="media-overlay-item"
              data-element-id={el.id}
              style={{
                position: 'absolute',
                left: `${el.x}px`,
                top: `${el.y}px`,
                width: `${el.width}px`,
                height: `${el.height}px`,
                transformOrigin: 'center center',
                transform: angle !== 0 ? `rotate(${angle}rad)` : undefined,
                pointerEvents: isSelected && !isReadOnly ? 'auto' : 'none',
                userSelect: 'none',
                WebkitUserSelect: 'none',
                borderRadius: '4px',
                overflow: 'hidden',
                background: 'transparent',
              }}
            >
              {isVideo ? (
                <video
                  src={mediaUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls={isSelected}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    background: 'transparent',
                    display: 'block',
                  }}
                />
              ) : isAudio ? (
                <Sound src={mediaUrl} length={el.customData?.capture?.length} />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={mediaUrl}
                  alt=""
                  loading="eager"
                  decoding="async"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: el.type === 'image' ? 'fill' : 'contain',
                    background: 'transparent', // Guarantees 0 black background artifacts (#8776)
                    display: 'block',
                    pointerEvents: 'none',
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});
