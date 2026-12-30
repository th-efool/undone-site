'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { play } from '@undone/notes-board/feel';
import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import type { UsePlaybackResult } from '@/src/modules/cohort/client/play/hooks/usePlayback';
import { PlaySkeleton } from '@/src/modules/cohort/client/play/components/PlaySkeleton/PlaySkeleton';
import { themeClass } from '@/src/modules/cohort/client/play/components/ReadingSurface';
import { use1DGesture } from '@/src/modules/cohort/client/play/hooks/use1DGesture';
import { usePlayCapture } from '@/src/modules/cohort/client/play/hooks/usePlayCapture';
import { useReadingPrefs } from '@/src/modules/cohort/client/play/hooks/useReadingPrefs';
import { resolveMediaSource } from '@/src/modules/cohort/client/play/utils/mediaSource';
import { isReadingItem, playMeta } from '@/src/modules/cohort/client/play/utils/playMeta';
import { AppearancePanel } from './components/AppearancePanel';
import { ChannelView, channelOf } from './components/ChannelView';
import type { PrimaryActionProps } from './components/PrimaryAction';
import { QueueView } from './components/QueueView';
import { Rail } from './components/Rail';
import { ReadingView } from './components/ReadingView';
import { TopLine } from './components/TopLine';
import { VideoView } from './components/VideoView';
import { Turned, useHeldUpright, useSidewaysScreen } from './utils/frame';
import styles from './PlayMobile.module.css';

export interface PlayMobileProps {
  playback: UsePlaybackResult;
}

type Panel = 'queue' | 'channels' | 'appearance';

/**
 * The player on a phone, always sideways: the video as high as the screen, the tools next to it.
 * Where the browser cannot turn the screen, the player lies down by itself.
 */
export function PlayMobile({ playback }: PlayMobileProps) {
  const router = useRouter();
  // Playback changes several times a second; handlers read it here so memoized children stay still.
  const latest = useRef(playback);
  useEffect(() => { latest.current = playback; });

  const { prefs, update: updatePrefs } = useReadingPrefs();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [chromeHidden, setChromeHidden] = useState(false);

  // iPhone Safari has no fullscreen for page elements, so the control only exists where it works.
  const [isFullscreen, setIsFullscreen] = useState(() => typeof document !== 'undefined' && Boolean(document.fullscreenElement));
  const canFill = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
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
    document.documentElement.requestFullscreen?.().catch(() => setFullscreenError('blocked'));
  }, []);

  const goBack = useCallback(() => {
    // The Navigation API only counts pages of this site; elsewhere the history length has to do.
    const { navigation } = window as { navigation?: { canGoBack: boolean } };
    if (navigation ? navigation.canGoBack : window.history.length > 1) router.back();
    else router.push('/home');
  }, [router]);

  const reload = useCallback(() => void latest.current.fetchChannelFeed(latest.current.activeChannel, 0), []);
  const closePanel = useCallback(() => setPanel(null), []);

  const { tools, layer } = usePlayCapture(playback, panel !== null);
  const { activeItem, hasNext } = playback;
  const mediaSource = useMemo(() => resolveMediaSource(activeItem), [activeItem]);
  const isReading = isReadingItem(activeItem);

  // One thing at a time next to the video: a tool puts the panel away, a panel puts the tool away.
  const { open: openTool, toggleList } = tools;
  const [toolBefore, setToolBefore] = useState(openTool);
  if (toolBefore !== openTool) {
    setToolBefore(openTool);
    if (openTool) setPanel(null);
  }
  const openPanel = useCallback((next: Panel) => {
    if (openTool === 'list') toggleList();
    setPanel((now) => (now === next ? null : next));
  }, [openTool, toggleList]);

  const upright = useHeldUpright();
  useSidewaysScreen(upright);
  // A keyboard comes up the way the phone is held, so words are written upright, under the video.
  const writing = upright && openTool === 'write';
  const turned = upright && !writing;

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
    onToggleFullscreen: canFill ? toggleFullscreen : undefined,
    onToggleMute: playback.toggleMute,
    disabled: panel !== null,
  });

  // A picture: the light, like a camera.
  const light = useRef<HTMLDivElement>(null);
  const withFlash = useMemo(() => ({
    ...tools,
    picture: () => { play(light.current, [{ opacity: 0.85 }, { opacity: 0 }], 380, 'ease-out'); tools.picture(); },
  }), [tools]);

  const lightTheme = isReading && prefs.theme !== 'dark';
  const { label: channel, Icon: ChannelIcon } = channelOf(playback.activeChannel);

  let view: React.ReactNode;
  if (activeItem && isReading) {
    view = (
      <ReadingView
        playback={playback}
        prefs={prefs}
        primary={primary}
        chromeHidden={chromeHidden}
        onChromeHidden={setChromeHidden}
        onOpenAppearance={() => openPanel('appearance')}
        onOpenChannels={() => openPanel('channels')}
      />
    );
  } else if (activeItem) {
    view = (
      <VideoView
        playback={playback}
        mediaSource={mediaSource}
        primary={primary}
        controlsHidden={chromeHidden}
        onControlsHidden={setChromeHidden}
        onClosePanel={panel ? closePanel : openTool === 'list' ? toggleList : undefined}
        onOpenChannels={() => openPanel('channels')}
        onFullscreen={canFill && !isFullscreen ? toggleFullscreen : undefined}
      />
    );
  } else {
    view = (
      <div className={styles.nothing}>
        {playback.feedLoading ? <div className={styles.loading} role="status" aria-label="Loading lessons" /> : (
          <>
            {playback.feedError ? (
              <PlaySkeleton stageOnly isError errorMessage="Lessons could not be loaded. Please check your connection and try reloading." onRetry={reload} />
            ) : (
              <PlaySkeleton
                stageOnly isEmpty
                errorTitle="All caught up"
                errorMessage="You're caught up with this selection. Choose another channel or return home."
                onRetry={reload} retryLabel="Refresh channel"
              />
            )}
            <button type="button" className={styles.channel} onClick={() => openPanel('channels')} aria-haspopup="dialog" aria-label={`Channel: ${channel}`}>
              <ChannelIcon size={18} strokeWidth={1.9} />{channel}
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <Turned.Provider value={turned}>
      <main
        className={`${styles.frame} ${themeClass[isReading ? prefs.theme : 'dark']}`}
        data-player-frame=""
        data-turned={turned || undefined}
        data-writing={writing || undefined}
        data-panel={panel || openTool === 'list' ? '' : undefined}
        data-reading={isReading || undefined}
      >
        <div className={styles.view}>
          {view}
          <TopLine
            onBack={goBack}
            meta={activeItem ? playMeta(playback) : undefined}
            completed={completed}
            hidden={chromeHidden}
            light={lightTheme}
          />
          <div ref={light} className={styles.light} aria-hidden="true" />
        </div>

        <Rail
          tools={activeItem ? withFlash : undefined}
          bookmarked={playback.bookmarked}
          isReading={isReading}
          queueOpen={panel === 'queue'}
          onToggleQueue={() => openPanel('queue')}
          quiet={chromeHidden && !panel && !openTool}
          light={lightTheme}
        />
        {layer}

        {panel === 'queue' && <QueueView playback={playback} onClose={closePanel} />}
        {panel === 'channels' && <ChannelView active={playback.activeChannel} onPick={playback.setActiveChannel} onClose={closePanel} />}
        {panel === 'appearance' && isReading && <AppearancePanel prefs={prefs} onUpdate={updatePrefs} onClose={closePanel} />}
      </main>
    </Turned.Provider>
  );
}
