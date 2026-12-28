'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import type { UsePlaybackResult } from '@/src/modules/cohort/client/play/hooks/usePlayback';
import type { ChannelId } from '@/src/modules/cohort-builder/shared/curriculum/pedagogicalVector.types';
import { PlaySkeleton } from '@/src/modules/cohort/client/play/components/PlaySkeleton/PlaySkeleton';
import { themeClass } from '@/src/modules/cohort/client/play/components/ReadingSurface';
import { use1DGesture } from '@/src/modules/cohort/client/play/hooks/use1DGesture';
import { usePlayCapture } from '@/src/modules/cohort/client/play/hooks/usePlayCapture';
import { useReadingPrefs } from '@/src/modules/cohort/client/play/hooks/useReadingPrefs';
import { extractFitScores } from '@/src/modules/cohort/client/play/utils/fitScore';
import { resolveMediaSource } from '@/src/modules/cohort/client/play/utils/mediaSource';
import { canTakeTab } from '@/src/modules/notes/shared/capture/frame';
import { AppearanceSheet } from './components/AppearanceSheet';
import { LoadingView } from './components/LoadingView';
import { PlayMobileHeader } from './components/PlayMobileHeader';
import type { PrimaryActionProps } from './components/PrimaryAction';
import { ReadingView } from './components/ReadingView';
import { ToolsSheet } from './components/ToolsSheet';
import { VideoView } from './components/VideoView';
import styles from './PlayMobile.module.css';

const LANDSCAPE_PHONE = '(orientation: landscape) and (max-height: 500px)';

function useLandscapePhone() {
  const [landscape, setLandscape] = useState(false);
  useEffect(() => {
    if (!window.matchMedia) return;
    const query = window.matchMedia(LANDSCAPE_PHONE);
    const update = () => setLandscape(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return landscape;
}

export interface PlayMobileProps {
  playback: UsePlaybackResult;
  /** A friend learning next to this person. */
}

export function PlayMobile({ playback }: PlayMobileProps) {
  const router = useRouter();
  const screenRef = useRef<HTMLElement>(null);
  // Playback changes several times a second; handlers read it here so memoized children stay still.
  const latest = useRef(playback);
  useEffect(() => { latest.current = playback; });

  const landscape = useLandscapePhone();
  const { prefs, update: updatePrefs } = useReadingPrefs();
  const [sheet, setSheet] = useState<'tools' | 'appearance' | null>(null);
  const [chromeHidden, setChromeHidden] = useState(false);

  // iPhone Safari has no fullscreen for page elements, so the control only exists where it works.
  const fullscreenSupported = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  useFailureToast(fullscreenError, 'Fullscreen was blocked by your browser. Playback remains available here.', 'Fullscreen');
  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
    setFullscreenError(null);
    screenRef.current?.requestFullscreen?.().catch(() => setFullscreenError('blocked'));
  }, []);

  const goBack = useCallback(() => {
    // The Navigation API only counts pages of this site; elsewhere the history length has to do.
    const { navigation } = window as { navigation?: { canGoBack: boolean } };
    if (navigation ? navigation.canGoBack : window.history.length > 1) router.back();
    else router.push('/home');
  }, [router]);

  const selectChannel = useCallback((channel: ChannelId) => latest.current.setActiveChannel(channel), []);
  const reload = useCallback(() => void latest.current.fetchChannelFeed(latest.current.activeChannel, 0), []);
  const openTools = useCallback(() => setSheet('tools'), []);
  const closeSheet = useCallback(() => setSheet(null), []);

  const { tools, layer, directVideo } = usePlayCapture(playback, sheet !== null);
  const { activeItem, hasNext } = playback;
  const mediaSource = useMemo(() => resolveMediaSource(activeItem), [activeItem]);
  const fitScores = useMemo(() => extractFitScores(activeItem), [activeItem]);
  const isReading = Boolean(activeItem?.content && !mediaSource.isYouTube && !mediaSource.isDirectVideo);
  const providerName = activeItem?.cohortProvider
    || (mediaSource.isYouTube ? 'YouTube' : mediaSource.isDirectVideo ? 'Video' : 'Course media');

  // usePlayback clears its error as soon as the failed moment is put back on screen, so remember which one failed.
  const [failedId, setFailedId] = useState<string | null>(null);
  const completed = Boolean(activeItem && playback.isChunkCompleted(activeItem.chunkId));
  const status: PrimaryActionProps['status'] = playback.completionPending ? 'pending'
    : playback.completionError || (activeItem && failedId === activeItem.chunkId) ? 'error'
      : completed ? 'completed' : 'ready';
  const pressPrimary = useCallback(async () => {
    const current = latest.current;
    const chunkId = current.activeItem.chunkId;
    if (current.isChunkCompleted(chunkId)) {
      if (current.hasNext) current.nextChunk();
      else goBack();
      return;
    }
    setFailedId(null);
    if (await current.completeActiveChunk() === false) setFailedId(chunkId);
  }, [goBack]);
  const primary: PrimaryActionProps = { status, hasNext, onPress: pressPrimary };

  // Shared keyboard shortcuts; touch is handled by each view.
  use1DGesture({
    onNext: playback.nextChunk,
    onPrev: playback.previousChunk,
    onTogglePlay: playback.togglePlayback,
    onToggleFullscreen: fullscreenSupported ? toggleFullscreen : undefined,
    onToggleMute: playback.toggleMute,
    disabled: sheet !== null,
  });

  let view: React.ReactNode;
  if (activeItem && isReading) {
    view = (
      <ReadingView
        playback={playback}
        prefs={prefs}
        primary={primary}
        chromeHidden={chromeHidden}
        onChromeHidden={setChromeHidden}
        onOpenAppearance={() => setSheet('appearance')}
        onOpenTools={openTools}
      />
    );
  } else if (activeItem) {
    view = (
      <VideoView
        playback={playback}
        mediaSource={mediaSource}
        providerName={providerName}
        primary={primary}
        landscape={landscape}
        controlsHidden={chromeHidden}
        onControlsHidden={setChromeHidden}
        sheetOpen={sheet !== null}
        onOpenTools={openTools}
      />
    );
  } else if (playback.feedLoading) {
    view = <LoadingView />;
  } else if (playback.feedError) {
    view = (
      <PlaySkeleton
        stageOnly
        isError
        errorMessage="Lessons could not be loaded. Please check your connection and try reloading."
        onRetry={reload}
      />
    );
  } else {
    view = (
      <PlaySkeleton
        stageOnly
        isEmpty
        errorTitle="All caught up"
        errorMessage="You're caught up with this selection. Choose another channel or return home."
        onRetry={reload}
        retryLabel="Refresh channel"
      />
    );
  }

  return (
    <main
      ref={screenRef}
      className={`${styles.screen} ${themeClass[isReading ? prefs.theme : 'dark']}`}
      data-light={isReading && prefs.theme !== 'dark' ? '' : undefined}
    >
      <div className={`${styles.header} ${isReading ? styles.headerOverText : ''}`} data-hidden={chromeHidden || undefined} data-player-bare={chromeHidden || undefined}>
        <PlayMobileHeader
          activeChannel={playback.activeChannel}
          onChannelSelect={selectChannel}
          onBack={goBack}
          bookmarked={playback.bookmarked}
          onToggleBookmark={activeItem ? tools.bookmark : undefined}
          hidden={chromeHidden}
        />
      </div>

      {view}
      {layer}

      {sheet === 'appearance' && isReading && (
        <AppearanceSheet prefs={prefs} onUpdate={updatePrefs} onClose={closeSheet} />
      )}
      {sheet === 'tools' && activeItem && (
        <ToolsSheet
          onClose={closeSheet}
          isVideo={!isReading}
          playbackSpeed={playback.playbackSpeed}
          onSetPlaybackSpeed={playback.setPlaybackSpeed}
          muted={playback.muted}
          onToggleMute={playback.toggleMute}
          tools={tools}
          canTakePicture={!isReading && (directVideo || canTakeTab())}
          fullscreenSupported={fullscreenSupported}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
          feedItems={playback.feedItems}
          currentIndex={playback.currentIndex}
          itemStatuses={playback.itemStatuses}
          hasPrevious={playback.hasPrevious}
          hasNext={hasNext}
          onPrevious={playback.previousChunk}
          onNext={playback.nextChunk}
          onGoToIndex={playback.goToIndex}
          fitScores={fitScores}
        />
      )}
    </main>
  );
}
