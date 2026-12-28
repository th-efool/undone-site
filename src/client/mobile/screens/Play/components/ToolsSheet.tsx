'use client';

import React from 'react';
import {
  Camera, Check, ChevronLeft, ChevronRight, Maximize, Mic, Minimize, NotebookText, Pencil, Volume2, VolumeX,
} from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import type { FeedItem } from '@/src/modules/feed-home/shared/feed/feedEngine.types';
import { readingTitle } from '@/src/modules/cohort/client/play/components/ReadingSurface';
import type { FitScores } from '@/src/modules/cohort/client/play/utils/fitScore';
import type { CaptureTools } from '@/src/modules/notes/shared/capture/useLessonCapture';
import { PlaySheet, SheetSection } from './PlaySheet';
import styles from './ToolsSheet.module.css';

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export interface ToolsSheetProps {
  onClose: () => void;
  /** Speed and sound only exist for video. */
  isVideo: boolean;
  playbackSpeed: number;
  onSetPlaybackSpeed: (speed: number) => void;
  muted: boolean;
  onToggleMute: () => void;
  tools: CaptureTools;
  canTakePicture: boolean;
  fullscreenSupported: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  feedItems: FeedItem[];
  currentIndex: number;
  itemStatuses: ('completed' | 'in-progress' | 'not-started')[];
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onGoToIndex: (index: number) => void;
  fitScores: FitScores;
  onTuneFeed?: () => void;
}

export function ToolsSheet(props: ToolsSheetProps) {
  const { onClose, isVideo, muted, isFullscreen, fitScores, tools } = props;
  const tap = (run: () => void) => () => { triggerHaptic('light'); run(); };

  /** The tool opens over the lesson, so the sheet goes first. */
  const use = (run: () => void) => tap(() => { onClose(); run(); });

  return (
    <PlaySheet title="Player options" label="Playback tools and settings" onClose={onClose}>
      <SheetSection title="Save to notes">
        <div className={styles.tiles}>
          <button type="button" onClick={use(tools.write)}><Pencil size={22} aria-hidden="true" />Write</button>
          <button type="button" onClick={use(tools.record)}><Mic size={22} aria-hidden="true" />Voice</button>
          {props.canTakePicture && <button type="button" onClick={use(tools.picture)}><Camera size={22} aria-hidden="true" />Picture</button>}
        </div>
        <button type="button" className={styles.savedBar} onClick={use(tools.toggleList)}>
          <NotebookText size={21} aria-hidden="true" />
          <span>Saved from this lesson</span>
          {tools.count > 0 && <span className={styles.savedCount}>{tools.count}</span>}
        </button>
      </SheetSection>

      {isVideo && (
        <SheetSection title="Speed">
          <div className={styles.speeds} role="group" aria-label="Playback speed selection">
            {PLAYBACK_SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                aria-pressed={props.playbackSpeed === speed}
                aria-label={`${speed} times speed`}
                onClick={tap(() => props.onSetPlaybackSpeed(speed))}
              >
                {speed}x
              </button>
            ))}
          </div>
        </SheetSection>
      )}

      {(isVideo || props.fullscreenSupported) && (
        <div className={styles.actionsRow}>
          {isVideo && (
            <button type="button" className={styles.softPill} aria-pressed={muted} onClick={tap(props.onToggleMute)} aria-label={muted ? 'Unmute volume' : 'Mute volume'}>
              {muted ? <VolumeX size={19} aria-hidden="true" /> : <Volume2 size={19} aria-hidden="true" />}
              {muted ? 'Unmute' : 'Mute'}
            </button>
          )}
          {props.fullscreenSupported && (
            <button type="button" className={styles.softPill} onClick={tap(() => { props.onToggleFullscreen(); onClose(); })} aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>
              {isFullscreen ? <Minimize size={19} aria-hidden="true" /> : <Maximize size={19} aria-hidden="true" />}
              {isFullscreen ? 'Exit full screen' : 'Full screen'}
            </button>
          )}
        </div>
      )}

      <section>
        <div className={styles.queueHead}>
          <h3>Your queue</h3>
          <button type="button" disabled={!props.hasPrevious} onClick={tap(props.onPrevious)} aria-label="Previous moment">
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <button type="button" disabled={!props.hasNext} onClick={tap(props.onNext)} aria-label="Next moment">
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        </div>
        <ol className={styles.queue}>
          {props.feedItems.map((item, index) => {
            const title = readingTitle(item);
            const current = index === props.currentIndex;
            return (
              <li key={item.chunkId || index}>
                <button
                  type="button"
                  aria-current={current ? 'true' : undefined}
                  aria-label={`Go to moment ${index + 1}: ${title}`}
                  onClick={tap(() => { props.onGoToIndex(index); onClose(); })}
                >
                  <span className={styles.index}>
                    {props.itemStatuses[index] === 'completed' ? <Check size={16} aria-label="Completed" /> : index + 1}
                  </span>
                  <span className={styles.text}>
                    <span className={styles.name}>{title}</span>
                    <span className={styles.lesson}>{item.lessonTitle !== title ? item.lessonTitle : item.cohortTitle}</span>
                  </span>
                  {current && <span className={styles.now}>Playing</span>}
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <p className={styles.note}>
        This moment is a {fitScores.channelFit}% match for the channel and {fitScores.overallFit}% for your plan.
      </p>
      {props.onTuneFeed && (
        <button type="button" className={styles.savedBar} onClick={use(props.onTuneFeed)}>
          <span>Tune feed</span>
        </button>
      )}
    </PlaySheet>
  );
}
