'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Loader2, Maximize, Pause, Play as PlayIcon, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { play, SETTLE, still } from '@undone/notes-board/feel';
import { triggerHaptic } from '@/src/client/utils/haptics';
import type { UsePlaybackResult } from '@/src/modules/cohort/client/play/hooks/usePlayback';
import type { FeedItem } from '@/src/modules/feed-home/shared/feed/feedEngine.types';
import { PlayerSurface } from '@/src/modules/cohort/client/play/components/PlayerSurface/PlayerSurface';
import { readingTitle } from '@/src/modules/cohort/client/play/components/ReadingSurface';
import type { NormalizedMediaSource } from '@/src/modules/cohort/client/play/utils/mediaSource';
import { isReadingItem } from '@/src/modules/cohort/client/play/utils/playMeta';
import { resolveItemThumbnail } from '@/src/modules/cohort/client/play/utils/thumbnailResolver';
import { useMomentGestures, type Axis } from '../hooks/useMomentGestures';
import { across, useTurned } from '../utils/frame';
import { clockToSeconds } from '../utils/time';
import { channelOf } from './ChannelView';
import { PrimaryAction, type PrimaryActionProps } from './PrimaryAction';
import { TimelineScrubber } from './TimelineScrubber';
import styles from './VideoView.module.css';

/** Phones may refuse to autoplay; after this long the first tap goes straight to the provider's own player. */
const AUTOPLAY_GRACE_MS = 3000;
const HIDE_CONTROLS_MS = 3000;
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

interface VideoViewProps {
  playback: UsePlaybackResult;
  mediaSource: NormalizedMediaSource;
  primary: PrimaryActionProps;
  controlsHidden: boolean;
  onControlsHidden: (hidden: boolean) => void;
  /** Closes whatever is open next to the video; absent when nothing is. */
  onClosePanel?: () => void;
  onOpenChannels: () => void;
  /** Only where the browser can fill the screen and does not yet. */
  onFullscreen?: () => void;
}

type Flash = { side: 'back' | 'forward'; seconds: number; key: number };

const posterOf = (item: FeedItem, index: number) => item.lessonThumbnail || resolveItemThumbnail(item, index);

/** What waits above or below: it comes along with the finger. */
function Neighbour({ item, index, way }: { item: FeedItem; index: number; way: 'next' | 'previous' }) {
  return (
    <div className={styles.neighbour} data-way={way} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- the still that the video itself starts with */}
      {!isReadingItem(item) && <img src={posterOf(item, index)} alt="" draggable={false} />}
      <p><small>{way === 'next' ? 'Up next' : 'Before this'}</small>{readingTitle(item)}</p>
    </div>
  );
}

export function VideoView({
  playback, mediaSource, primary, controlsHidden, onControlsHidden, onClosePanel, onOpenChannels, onFullscreen,
}: VideoViewProps) {
  const { activeItem, lesson, timelineProgress, isPlaying, hasNext, hasPrevious, feedItems, currentIndex, playbackSpeed } = playback;
  const turned = useTurned();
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

  const startAfterPause = useRef(false);
  const toggle = () => {
    if (failed || (waiting && !needsTap)) return;
    // usePlayback believes a refused player is playing, so the first toggle only corrects that; the effect below plays.
    if (needsTap && isPlaying) startAfterPause.current = true;
    playback.togglePlayback();
  };
  useEffect(() => {
    if (!startAfterPause.current || isPlaying) return;
    startAfterPause.current = false;
    playback.togglePlayback();
  }, [isPlaying, playback]);
  const skip = (seconds: number) => { triggerHaptic('light'); playback.skipSeconds(seconds); };

  // The controls leave while the video plays, except when something next to it is being used.
  const panelOpen = Boolean(onClosePanel);
  useEffect(() => {
    if (!showPause) { onControlsHidden(false); return; }
    if (controlsHidden) return;
    const timer = setTimeout(() => onControlsHidden(true), HIDE_CONTROLS_MS);
    return () => clearTimeout(timer);
  }, [showPause, panelOpen, controlsHidden, activity, onControlsHidden]);

  // Throwing: the scene flies off with the speed of the finger, and the next one is already behind it.
  const flying = useRef<Animation | undefined>(undefined);
  const shown = useRef({ id: activeItem.chunkId, index: currentIndex });
  const move = (axis: Axis, distance: number) => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.dataset.axis = axis;
    scene.style.transition = 'none';
    scene.style.transform = `translate${axis.toUpperCase()}(${distance}px)`;
  };
  const settle = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.style.transition = '';
    scene.style.transform = '';
  }, []);
  useLayoutEffect(() => {
    const before = shown.current;
    if (before.id === activeItem.chunkId) return;
    shown.current = { id: activeItem.chunkId, index: currentIndex };
    const thrown = flying.current;
    flying.current = undefined;
    thrown?.cancel();
    const scene = sceneRef.current;
    if (!scene) return;
    scene.style.transition = 'none';
    scene.style.transform = '';
    // Not thrown, but finished or chosen: it slides in from where it was in the row.
    if (!thrown) play(scene, [{ transform: `translateY(${currentIndex >= before.index ? 100 : -100}%)` }, { transform: 'none' }], 420);
  }, [activeItem.chunkId, currentIndex]);
  const go = (way: 1 | -1, axis: Axis, speed: number) => {
    const possible = way > 0 ? hasNext : hasPrevious;
    const change = way > 0 ? playback.nextChunk : playback.previousChunk;
    const scene = sceneRef.current;
    if (!possible || !scene || still() || typeof scene.animate !== 'function') { settle(); change(); return; }
    triggerHaptic('medium');
    const size = axis === 'x' ? scene.offsetWidth : scene.offsetHeight;
    const along = `translate${axis.toUpperCase()}`;
    const left = size - Math.abs(Number(/\((-?[\d.]+)/.exec(scene.style.transform)?.[1] ?? 0));
    const flight = scene.animate(
      [{ transform: scene.style.transform || 'none' }, { transform: `${along}(${-way * 100}%)` }],
      { duration: Math.min(300, Math.max(130, left / Math.max(1.2, speed))), easing: SETTLE, fill: 'forwards' },
    );
    flying.current = flight;
    flight.onfinish = () => {
      change();
      // The feed may not have moved after all.
      setTimeout(() => { if (flying.current === flight) { flying.current = undefined; flight.cancel(); settle(); } }, 500);
    };
  };

  // Holding a finger on the video plays it twice as fast, for as long as it stays there.
  const [fast, setFast] = useState(false);
  const before = useRef(1);
  const holdFast = (on: boolean) => {
    if (on) {
      if (!showPause || failed) return;
      triggerHaptic('medium');
      before.current = playbackSpeed;
      playback.setPlaybackSpeed(2);
      setFast(true);
    } else if (fast) {
      playback.setPlaybackSpeed(before.current);
      setFast(false);
    }
  };

  const gestures = useMomentGestures({
    onThrow: go,
    onDrag: (drag) => {
      if (!drag) { settle(); return; }
      const possible = drag.distance < 0 ? hasNext : hasPrevious;
      move(drag.axis, drag.distance * (possible ? 1 : 0.18));
    },
    onTap: () => {
      if (onClosePanel) onClosePanel();
      else onControlsHidden(!controlsHidden);
    },
    onDoubleTap: ({ x }) => {
      const stage = stageRef.current;
      if (failed || waiting || !stage) return;
      const { left, width } = across(turned, stage);
      const side = x > left + width / 2 ? 'forward' : 'back';
      setFlash((now) => ({ side, seconds: now?.side === side ? now.seconds + 10 : 10, key: performance.now() }));
      skip(side === 'forward' ? 10 : -10);
    },
    onHold: holdFast,
  });

  const { label: channel, Icon: ChannelIcon } = channelOf(playback.activeChannel);
  const [next, previous] = [feedItems[currentIndex + 1], feedItems[currentIndex - 1]];

  return (
    <div
      className={`${styles.view} ${controlsHidden ? styles.controlsHidden : ''}`}
      onPointerDownCapture={() => setActivity((n) => n + 1)}
      onKeyDownCapture={() => { if (controlsHidden) onControlsHidden(false); }}
      onContextMenu={(e) => e.preventDefault()}
      {...gestures}
    >
      <div ref={sceneRef} className={styles.scene} data-axis="y">
        {hasPrevious && previous && <Neighbour item={previous} index={currentIndex - 1} way="previous" />}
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
              src={posterOf(activeItem, currentIndex)}
              alt=""
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          )}
        </section>
        {hasNext && next && <Neighbour item={next} index={currentIndex + 1} way="next" />}
      </div>

      {flash && (
        <span key={flash.key} className={styles.flash} data-side={flash.side} onAnimationEnd={() => setFlash(null)} aria-hidden="true">
          {flash.side === 'back' ? '−' : '+'}{flash.seconds}s
        </span>
      )}
      {fast && <span className={styles.fast} role="status">2x while you hold</span>}
      {needsTap && !failed && <p className={styles.tapHint}>Tap the video to start it</p>}

      <div className={styles.dim} aria-hidden="true" />
      {!failed && (
        <div className={styles.transport}>
          <button type="button" className={styles.skip} onClick={() => skip(-10)} aria-label="Rewind 10 seconds">
            <RotateCcw size={40} strokeWidth={1.7} aria-hidden="true" /><span aria-hidden="true">10</span>
          </button>
          {!needsTap && (
            <button
              type="button" className={styles.playToggle}
              onClick={() => { triggerHaptic('medium'); toggle(); }}
              aria-label={showPause ? 'Pause' : 'Play'}
              aria-busy={waiting || undefined}
            >
              {waiting ? <Loader2 size={32} className={styles.spin} aria-hidden="true" />
                : showPause ? <Pause size={36} fill="currentColor" strokeWidth={0} aria-hidden="true" />
                  : <PlayIcon size={32} fill="currentColor" className={styles.playIcon} aria-hidden="true" />}
            </button>
          )}
          {needsTap && <button type="button" className="sr-only" onClick={toggle}>Play</button>}
          <button type="button" className={styles.skip} onClick={() => skip(10)} aria-label="Fast forward 10 seconds">
            <RotateCw size={40} strokeWidth={1.7} aria-hidden="true" /><span aria-hidden="true">10</span>
          </button>
        </div>
      )}

      <footer className={styles.dock}>
        {!failed && (
          <TimelineScrubber progress={timelineProgress} totalSeconds={totalSeconds} onSeek={playback.seekToPercent} onSkip={playback.skipSeconds} />
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.chip} onClick={onOpenChannels} aria-haspopup="dialog" aria-label={`Channel: ${channel}`}>
            <ChannelIcon size={18} strokeWidth={1.9} /><span>{channel}</span>
          </button>
          {!failed && (
            <button
              type="button" className={styles.chip} aria-label={`Playback speed ${playbackSpeed}x`}
              onClick={(e) => {
                triggerHaptic('light');
                play(e.currentTarget.firstElementChild, [{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], 220);
                playback.setPlaybackSpeed(SPEEDS[(SPEEDS.indexOf(playbackSpeed) + 1) % SPEEDS.length]);
              }}
            >
              <b>{playbackSpeed}x</b>
            </button>
          )}
          {!failed && (
            <button type="button" className={styles.chip} aria-pressed={playback.muted} aria-label={playback.muted ? 'Unmute volume' : 'Mute volume'} onClick={() => { triggerHaptic('light'); playback.toggleMute(); }}>
              {playback.muted ? <VolumeX size={19} aria-hidden="true" /> : <Volume2 size={19} aria-hidden="true" />}
            </button>
          )}
          {onFullscreen && (
            <button type="button" className={styles.chip} aria-label="Enter fullscreen" onClick={onFullscreen}><Maximize size={18} aria-hidden="true" /></button>
          )}
          {primary.status === 'error' && <p className={styles.problem} role="alert">Your progress was not saved.</p>}
          <PrimaryAction {...primary} />
        </div>
      </footer>
      <div className={styles.thin} aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, timelineProgress / 100)})` }} /></div>
    </div>
  );
}
