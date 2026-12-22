'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, MoreHorizontal, Pause, Play as PlayIcon, RotateCcw, RotateCw } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import type { UsePlaybackResult } from '@/src/modules/cohort/client/play/hooks/usePlayback';
import { PlayerSurface } from '@/src/modules/cohort/client/play/components/PlayerSurface/PlayerSurface';
import { readingTitle } from '@/src/modules/cohort/client/play/components/ReadingSurface';
import type { NormalizedMediaSource } from '@/src/modules/cohort/client/play/utils/mediaSource';
import { useMomentGestures } from '../hooks/useMomentGestures';
import { clockToSeconds, spokenDuration } from '../utils/time';
import { PrimaryAction, type PrimaryActionProps } from './PrimaryAction';
import { TimelineScrubber } from './TimelineScrubber';
import styles from './VideoView.module.css';

/** Phones may refuse to autoplay; after this long the first tap goes straight to the provider's own player. */
const AUTOPLAY_GRACE_MS = 3000;
const HIDE_CONTROLS_MS = 3000;

interface VideoViewProps {
  playback: UsePlaybackResult;
  mediaSource: NormalizedMediaSource;
  providerName: string;
  primary: PrimaryActionProps;
  landscape: boolean;
  controlsHidden: boolean;
  onControlsHidden: (hidden: boolean) => void;
  sheetOpen: boolean;
  onOpenTools: () => void;
}

type Flash = { kind: 'play' | 'pause' | 'back' | 'forward'; key: number };

export function VideoView({
  playback, mediaSource, providerName, primary, landscape, controlsHidden, onControlsHidden, sheetOpen, onOpenTools,
}: VideoViewProps) {
  const { activeItem, lesson, timelineProgress, isPlaying, hasNext, hasPrevious } = playback;
  const sceneRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [activity, setActivity] = useState(0);

  const problem = mediaSource.isYouTube ? playback.ytApiError
    : mediaSource.isDirectVideo ? playback.mediaError
      : 'This moment has no video that can play here.';
  const failed = Boolean(problem);
  const [attempt, setAttempt] = useState(0);
  const totalSeconds = clockToSeconds(lesson.totalDuration);
  const title = readingTitle(activeItem);
  const nextItem = playback.feedItems[playback.currentIndex + 1];

  // usePlayback reports a YouTube moment as playing as soon as it asks for it. It has really
  // started once the clock of this moment moves.
  const [startedId, setStartedId] = useState<string | null>(null);
  const [refusedId, setRefusedId] = useState<string | null>(null);
  const clockSeen = useRef<{ id: string; progress: number } | null>(null);
  useEffect(() => {
    if (clockSeen.current?.id !== activeItem.chunkId) clockSeen.current = { id: activeItem.chunkId, progress: timelineProgress };
    else if (timelineProgress > 0 && timelineProgress !== clockSeen.current.progress) setStartedId(activeItem.chunkId);
  }, [activeItem.chunkId, timelineProgress]);
  const waiting = mediaSource.isYouTube && !failed && startedId !== activeItem.chunkId;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setRefusedId(activeItem.chunkId), AUTOPLAY_GRACE_MS);
    return () => { clearTimeout(timer); setRefusedId(null); };
  }, [waiting, activeItem.chunkId]);
  const needsTap = waiting && refusedId === activeItem.chunkId;
  const showPause = isPlaying && !waiting;

  const toggle = () => {
    if (failed || (waiting && !needsTap)) return;
    // usePlayback believes a refused player is playing, so the first toggle only corrects that; the effect below plays.
    if (needsTap && isPlaying) startAfterPause.current = true;
    playback.togglePlayback();
  };
  const startAfterPause = useRef(false);
  useEffect(() => {
    if (!startAfterPause.current || isPlaying) return;
    startAfterPause.current = false;
    playback.togglePlayback();
  }, [isPlaying, playback]);
  const skip = (seconds: number) => { triggerHaptic('light'); playback.skipSeconds(seconds); };
  const show = (kind: Flash['kind']) => setFlash({ kind, key: performance.now() });

  // Landscape: the video fills the screen and the controls leave while it plays.
  useEffect(() => {
    if (!landscape || !showPause || sheetOpen) { onControlsHidden(false); return; }
    if (controlsHidden) return;
    const timer = setTimeout(() => onControlsHidden(true), HIDE_CONTROLS_MS);
    return () => clearTimeout(timer);
  }, [landscape, showPause, sheetOpen, controlsHidden, activity, onControlsHidden]);

  const gestures = useMomentGestures({
    onNext: () => { triggerHaptic('medium'); playback.nextChunk(); },
    onPrev: () => { triggerHaptic('medium'); playback.previousChunk(); },
    onDrag: (drag) => {
      const scene = sceneRef.current;
      if (!scene) return;
      const possible = drag && (drag.distance < 0 ? hasNext : hasPrevious);
      scene.style.transform = drag ? `translate${drag.axis.toUpperCase()}(${Math.round(drag.distance * (possible ? 0.5 : 0.15))}px)` : '';
      scene.style.transition = drag ? 'none' : '';
    },
    onTap: ({ target }) => {
      if (failed || !stageRef.current?.contains(target)) return;
      if (controlsHidden) { onControlsHidden(false); return; }
      if (waiting) return;
      triggerHaptic('light');
      show(isPlaying ? 'pause' : 'play');
      toggle();
    },
    onDoubleTap: ({ x, target }) => {
      const stage = stageRef.current;
      if (failed || waiting || !stage?.contains(target)) return;
      const rect = stage.getBoundingClientRect();
      const forward = x > rect.left + rect.width / 2;
      show(forward ? 'forward' : 'back');
      skip(forward ? 10 : -10);
    },
  });

  return (
    <div
      className={`${styles.view} ${controlsHidden ? styles.controlsHidden : ''}`}
      onPointerDownCapture={() => { if (landscape) setActivity((n) => n + 1); }}
      onKeyDownCapture={() => { if (controlsHidden) onControlsHidden(false); }}
      {...gestures}
    >
      <div ref={sceneRef} className={styles.scene}>
        <section
          ref={stageRef}
          className={`${styles.stage} ${needsTap ? styles.providerTouch : ''}`}
          aria-label="Video playback area"
        >
          {/* Errors are shown over the surface: usePlayback needs its container to stay mounted to load the next video. */}
          <PlayerSurface
            key={attempt}
            containerRef={playback.playerContainerRef}
            activeItem={activeItem}
            onVideoMount={playback.registerVideoElement}
            onCompleteChunk={() => void playback.completeActiveChunk()}
          />
          {problem && (
            <div className={styles.problemNotice} role="alert">
              <p>{problem}</p>
              {mediaSource.isYouTube && (
                <a href={`https://www.youtube.com/watch?v=${mediaSource.videoId}`} target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
              )}
              {mediaSource.isDirectVideo && (
                <button type="button" onClick={() => { playback.setMediaError(null); setAttempt((n) => n + 1); }}>Retry playback</button>
              )}
            </div>
          )}
          {waiting && !needsTap && mediaSource.videoId && (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived provider poster, not worth an image proxy trip
            <img
              className={styles.poster}
              src={activeItem.lessonThumbnail || `https://i.ytimg.com/vi/${mediaSource.videoId}/hqdefault.jpg`}
              alt=""
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          )}
          {mediaSource.isDirectVideo && !isPlaying && !failed && !flash && (
            <span className={styles.paused} aria-hidden="true"><PlayIcon size={28} fill="currentColor" /></span>
          )}
          {flash && (
            <span
              key={flash.key}
              className={`${styles.flash} ${styles[flash.kind] ?? ''}`}
              onAnimationEnd={() => setFlash(null)}
              aria-hidden="true"
            >
              {flash.kind === 'play' && <PlayIcon size={30} fill="currentColor" />}
              {flash.kind === 'pause' && <Pause size={30} fill="currentColor" strokeWidth={0} />}
              {flash.kind === 'back' && '-10'}
              {flash.kind === 'forward' && '+10'}
            </span>
          )}
        </section>

        <div key={activeItem.chunkId} className={styles.info}>
          <p className={styles.eyebrow}>
            <span className={styles.course}>{lesson.cohortTitle || lesson.title}</span>
            <span className={styles.position}>
              {lesson.currentChunk} of {lesson.totalChunks}
              {primary.status === 'completed' && <Check size={16} aria-label="Completed" />}
            </span>
          </p>
          <h1 className={`${styles.title} ${title.length > 36 ? styles.longTitle : ''}`}>{title}</h1>
          <p className={styles.meta}>
            <span>{providerName}</span>
            <span>{spokenDuration(totalSeconds)}</span>
          </p>
        </div>
      </div>

      <footer className={styles.dock}>
        <div className={styles.panel}>
          <div className={styles.timeline}>
            <TimelineScrubber
              progress={timelineProgress}
              totalSeconds={totalSeconds}
              disabled={failed}
              onSeek={playback.seekToPercent}
              onSkip={playback.skipSeconds}
            />
          </div>
          <div className={styles.transport}>
            <button type="button" className={styles.skip} disabled={failed} onClick={() => skip(-10)} aria-label="Rewind 10 seconds">
              <RotateCcw size={38} strokeWidth={1.8} aria-hidden="true" /><span aria-hidden="true">10</span>
            </button>
            <button
              type="button"
              className={styles.playToggle}
              disabled={failed}
              onClick={() => { triggerHaptic('medium'); toggle(); }}
              aria-label={showPause ? 'Pause' : 'Play'}
              aria-busy={(waiting && !needsTap) || undefined}
            >
              {waiting && !needsTap ? <Loader2 size={30} className={styles.spin} aria-hidden="true" />
                : showPause ? <Pause size={34} fill="currentColor" strokeWidth={0} aria-hidden="true" />
                  : <PlayIcon size={30} fill="currentColor" className={styles.playIcon} aria-hidden="true" />}
            </button>
            <button type="button" className={styles.skip} disabled={failed} onClick={() => skip(10)} aria-label="Fast forward 10 seconds">
              <RotateCw size={38} strokeWidth={1.8} aria-hidden="true" /><span aria-hidden="true">10</span>
            </button>
          </div>
        </div>

        <div className={styles.actions}>
          <button type="button" className={styles.more} onClick={onOpenTools} aria-label="Playback tools and options" aria-haspopup="dialog">
            <MoreHorizontal size={28} aria-hidden="true" />
          </button>
          <PrimaryAction {...primary} />
        </div>

        {primary.status === 'error'
          ? <p className={`${styles.hint} ${styles.problem}`} role="alert">Your progress was not saved.</p>
          : <p className={styles.hint}>{needsTap ? 'Tap the video to start it' : nextItem ? `Next: ${readingTitle(nextItem)}` : ''}</p>}
      </footer>
    </div>
  );
}
