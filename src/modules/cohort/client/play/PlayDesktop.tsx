'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import { useUserPreferences } from '@/src/shared/preferences/useUserPreferences';
import { FeedSettingsDialog } from '@/src/modules/feed-home/shared/feed/FeedSettingsDialog';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PlayHeader,
  PlayStage,
  PlayDock,
  PlayToolsRail,
  PlaySkeleton,
  ChannelSelector,
  ShortcutsDialog,
} from './components';
import { QueuePanel } from './components/QueuePanel/QueuePanel';
import type { UsePlaybackResult } from './hooks/usePlayback';
import { usePlayCapture } from './hooks/usePlayCapture';
import { use1DGesture } from './hooks/use1DGesture';
import { resolveMediaSource } from './utils/mediaSource';
import { ReadingMode } from './components/ReadingMode/ReadingMode';
import styles from './Play.module.css';

interface PlayDesktopProps {
  playback: UsePlaybackResult;
  /** A friend learning next to this person; inside, so that fullscreen keeps them. */
}

export function PlayDesktop({ playback }: PlayDesktopProps) {
  const playContainerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenFeedback, setFullscreenFeedback] = useState<string | null>(null);
  useFailureToast(fullscreenFeedback, 'Fullscreen was blocked by your browser. Playback remains available here.', 'Fullscreen');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [channelSelectorOpen, setChannelSelectorOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [feedDialogOpen, setFeedDialogOpen] = useState(false);
  const { prefs, update } = useUserPreferences();
  const preLongPressSpeedRef = useRef<number>(playback.playbackSpeed);

  useEffect(() => {
    preLongPressSpeedRef.current = playback.playbackSpeed;
  }, [playback.playbackSpeed]);

  const handleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      playContainerRef.current?.requestFullscreen().catch(() => {
        setFullscreenFeedback('Fullscreen mode was blocked by your browser settings.');
        setTimeout(() => setFullscreenFeedback(null), 3500);
      });
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const handleLongPressStart = useCallback(() => {
    preLongPressSpeedRef.current = playback.playbackSpeed;
    playback.setPlaybackSpeed(2.0);
  }, [playback]);

  const handleLongPressEnd = useCallback(() => {
    playback.setPlaybackSpeed(preLongPressSpeedRef.current || 1.0);
  }, [playback]);

  const { gestureProps, dragDeltaX, isDragging, throwSpeed } = use1DGesture({
    onNext: playback.nextChunk,
    onPrev: playback.previousChunk,
    onTogglePlay: playback.togglePlayback,
    onToggleFullscreen: handleFullscreen,
    onToggleMute: playback.toggleMute,
    onToggleShortcutsHelp: () => setShortcutsOpen((prev) => !prev),
    onToggleChannelSelector: () => setChannelSelectorOpen((prev) => !prev),
    onLongPressStart: handleLongPressStart,
    onLongPressEnd: handleLongPressEnd,
  });

  const { tools, layer } = usePlayCapture(playback, shortcutsOpen || channelSelectorOpen);

  const mediaSource = resolveMediaSource(playback.activeItem);
  const hasActiveContent = Boolean(playback.activeItem && !playback.feedError);
  // Readings get their own full-screen reading mode instead of the video stage and dock.
  const isReadingItem = Boolean(hasActiveContent && playback.activeItem?.content && !mediaSource.isYouTube && !mediaSource.isDirectVideo);
  const showMediaChrome = hasActiveContent && !isReadingItem;
  const speedSupported = !playback.activeItem || mediaSource.isYouTube || mediaSource.isDirectVideo;
  const isChunkCompleted =
    playback.activeItem && playback.isChunkCompleted
      ? playback.isChunkCompleted(playback.activeItem.chunkId)
      : false;

  return (
    <div
      ref={playContainerRef}
      className={styles.play}
      {...gestureProps}
      tabIndex={-1}
    >
      {/* Top-Left Channel & Topic Preferences (unclipped layout) */}
      <div className={styles.channelContainer}>
        <ChannelSelector
          activeChannel={playback.activeChannel}
          onChannelSelect={(ch) => {
            playback.setActiveChannel(ch);
            setChannelSelectorOpen(false);
          }}
          searchQuery={playback.searchQuery}
          onSearchQueryChange={playback.setSearchQuery}
          onPrefsUpdated={() => void playback.fetchChannelFeed(playback.activeChannel, 0)}
          isOpen={channelSelectorOpen}
          onOpenChange={setChannelSelectorOpen}
        />
      </div>

      {/* 1. Header: Position Capsules, Lesson Title, Provider Badge, Chunk & Episode Info */}
      {showMediaChrome && <PlayHeader playback={playback} />}

      {/* 2. Central Stage: Edge previews, 16:9 Video surface, or non-blocking stage status */}
      {!playback.activeItem && playback.feedLoading ? (
        <PlaySkeleton />
      ) : playback.feedError ? (
        <PlaySkeleton
          stageOnly
          isError
          errorMessage="Lessons could not be loaded. Please check your connection and try reloading."
          onRetry={() => void playback.fetchChannelFeed(playback.activeChannel, 0)}
        />
      ) : !playback.activeItem ? (
        <PlaySkeleton
          stageOnly
          isEmpty
          errorTitle="All Caught Up"
          errorMessage="You're caught up with this selection. Choose another channel or return home."
          onRetry={() => void playback.fetchChannelFeed(playback.activeChannel, 0)}
          retryLabel="Refresh Channel"
        />
      ) : isReadingItem ? (
        <ReadingMode playback={playback} tools={tools} />
      ) : (
        <div className={styles.stageShift} data-shifted={tools.open === 'list' || undefined}>
          <PlayStage
            playback={playback}
            dragDeltaX={dragDeltaX}
            isDragging={isDragging}
            throwSpeed={throwSpeed}
          />
          {playback.feedLoading && (
            <div
              role="status"
              aria-label="Loading lessons"
              style={{
                position: 'absolute',
                width: 1,
                height: 1,
                padding: 0,
                margin: -1,
                overflow: 'hidden',
                clip: 'rect(0, 0, 0, 0)',
                whiteSpace: 'nowrap',
                border: 0,
              }}
            />
          )}
        </div>
      )}

      {/* Feedback toast for fullscreen rejection or completion error */}
      {playback.completionError && (
        <div className={styles.feedbackToast}>
          {playback.completionError && (
            <button
              type="button"
              onClick={() => void playback.completeActiveChunk()}
              style={{
                background: 'rgba(255, 255, 255, 0.25)',
                border: 'none',
                borderRadius: 9999,
                color: '#fff',
                padding: '2px 8px',
                fontSize: 12,
                cursor: 'pointer',
                fontWeight: 600,
                marginLeft: 4,
              }}
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* 3. Bottom Dock: Fullscreen, Volume slider, Complete, Next, Speed menu, Captions, Report */}
      {showMediaChrome && (
        <PlayDock
          volume={playback.volume}
          muted={playback.muted}
          playbackSpeed={playback.playbackSpeed}
          hasNext={playback.hasNext}
          completionPending={playback.completionPending}
          completionError={playback.completionError}
          isCompleted={isChunkCompleted}
          speedSupported={speedSupported}          isFullscreen={isFullscreen}
          onVolumeChange={playback.setVolume}
          onToggleMute={playback.toggleMute}
          onSpeedChange={playback.setPlaybackSpeed}
          onCompleteChunk={() => void playback.completeActiveChunk()}
          onNextChunk={playback.nextChunk}
          onToggleFullscreen={handleFullscreen}
          onToggleShortcuts={() => setShortcutsOpen((prev) => !prev)}
        />
      )}

      {/* 4. Floating right rail: what the learner can keep from the lesson */}
      {showMediaChrome && (
        <PlayToolsRail
          bookmarked={playback.bookmarked}
          tools={tools}
          queueOpen={queueOpen}
          onToggleQueue={() => setQueueOpen((prev) => !prev)}
        />
      )}
      {queueOpen && (
        <QueuePanel
          items={playback.feedItems}
          currentIndex={playback.currentIndex}
          overrides={prefs.queueOverrides}
          showWhy={prefs.feed.showWhy}
          onSelect={(idx) => playback.goToIndex(idx)}
          onTogglePin={(id) => {
            const set = new Set(prefs.queueOverrides.pinnedIds);
            if (set.has(id)) set.delete(id);
            else set.add(id);
            void update({ queueOverrides: { pinnedIds: [...set] } });
          }}
          onSnooze={(id) => {
            const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
            void update({ queueOverrides: { snoozedUntil: { ...prefs.queueOverrides.snoozedUntil, [id]: tomorrow } } });
          }}
          onSkip={(id) => {
            void update({ queueOverrides: { skippedIds: [...prefs.queueOverrides.skippedIds, id] } });
          }}
          onOpenTune={() => setFeedDialogOpen(true)}
          onClose={() => setQueueOpen(false)}
        />
      )}
      {feedDialogOpen && (
        <FeedSettingsDialog
          initial={prefs.feed}
          onSave={(nextFeed) => {
            void update({ feed: nextFeed });
            playback.setActiveChannel(nextFeed.activeChannel);
          }}
          onClose={() => setFeedDialogOpen(false)}
        />
      )}
      {layer}

      {/* 5. Shortcuts Help Modal */}
      <ShortcutsDialog
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
