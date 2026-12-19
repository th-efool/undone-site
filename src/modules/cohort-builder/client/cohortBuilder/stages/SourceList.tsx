'use client';

import React from 'react';
import { AlertCircle, Check, FileText, Code2, Globe, Loader2, NotebookPen, Sparkles, Trash2 } from 'lucide-react';
import type { CohortSource } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { singleYoutubeVideo } from '@/src/modules/cohort-builder/shared/cohort-builder/youtube-transcript';
import styles from './MaterialStageView.module.css';

export function extractYoutubeVideoId(source: CohortSource): string | null {
  if (source.input?.kind !== 'youtube') return null;
  if (source.provenance?.videoId && /^[A-Za-z0-9_-]{11}$/.test(source.provenance.videoId)) {
    return source.provenance.videoId;
  }
  try {
    return singleYoutubeVideo(source.input.url).videoId;
  } catch {
    return null;
  }
}

/** Plain description of what kind of source this is. */
export function getSourceTypeBadge(source: CohortSource): string {
  switch (source.input?.kind) {
    case 'youtube':
      return 'YouTube Video';
    case 'pdf':
      return 'PDF Document';
    case 'web':
      return 'Web Article';
    case 'github':
      return 'GitHub Repo';
    case 'generated_guide':
      return 'AI Guide';
    default:
      if (source.provenance?.pageCount !== undefined) return 'PDF Document';
      return 'Text / Notes';
  }
}

function sourceBadge(source: CohortSource, videoId: string | null): string {
  if (videoId) return 'VIDEO';
  switch (source.input?.kind) {
    case 'pdf':
      return 'PDF';
    case 'github':
      return 'CODE';
    case 'generated_guide':
      return 'GUIDE';
    case 'web':
      return 'LINK';
    default:
      return source.provenance?.pageCount !== undefined ? 'PDF' : 'NOTES';
  }
}

export type DisplaySourceGroup =
  | { kind: 'single'; source: CohortSource; index: number }
  | { kind: 'playlist'; batchKey: string; sources: CohortSource[]; firstIndex: number; title: string };

/** Group videos added together from one playlist into a single card. */
export function groupSourcesForDisplay(sources: CohortSource[]): DisplaySourceGroup[] {
  const batchCounts = new Map<string, number>();
  for (const s of sources) {
    const match = s.id.match(/^(.+):yt:\d+$/);
    if (match) batchCounts.set(match[1], (batchCounts.get(match[1]) ?? 0) + 1);
  }

  const groups: DisplaySourceGroup[] = [];
  const emittedBatches = new Set<string>();

  sources.forEach((source, index) => {
    const match = source.id.match(/^(.+):yt:\d+$/);
    const batchKey = match?.[1];
    if (batchKey && (batchCounts.get(batchKey) ?? 0) > 1) {
      if (emittedBatches.has(batchKey)) return;
      emittedBatches.add(batchKey);
      const batchSources = sources.filter(s => s.id.startsWith(`${batchKey}:yt:`));
      groups.push({
        kind: 'playlist',
        batchKey,
        sources: batchSources,
        firstIndex: index,
        title: batchSources[0]?.label || 'YouTube Playlist',
      });
    } else {
      groups.push({ kind: 'single', source, index });
    }
  });

  return groups;
}

export interface SourceItemRowProps {
  source: CohortSource;
  index: number;
  busy: boolean;
  onRemove: (sourceId: string) => void;
}

/** What the pipeline is doing with a source, in a few words. */
function sourceStatus(source: CohortSource): { label: string; tone: 'busy' | 'ready' | 'problem' } {
  switch (source.state) {
    case 'ready': return { label: 'Ready', tone: 'ready' };
    case 'failed': return { label: 'Couldn’t read', tone: 'problem' };
    case 'stale': return { label: 'Needs a refresh', tone: 'problem' };
    default: return { label: 'Reading…', tone: 'busy' };
  }
}

function StatusLine({ source }: { source: CohortSource }) {
  const status = sourceStatus(source);
  const Icon = status.tone === 'ready' ? Check : status.tone === 'problem' ? AlertCircle : Loader2;
  return (
    <span className={styles.status} data-tone={status.tone}>
      <Icon size={14} aria-hidden="true" className={status.tone === 'busy' ? styles.spin : undefined} /> {status.label}
    </span>
  );
}

/** Illustrated tile for sources without a video thumbnail. */
function TypeTile({ source }: { source: CohortSource }) {
  const kind = source.input?.kind;
  const Icon = kind === 'pdf' || source.provenance?.pageCount !== undefined ? FileText
    : kind === 'web' ? Globe : kind === 'github' ? Code2 : kind === 'generated_guide' ? Sparkles : NotebookPen;
  return (
    <span className={styles.typeTile} data-kind={kind ?? 'text'} aria-hidden="true">
      <Icon size={30} strokeWidth={1.5} />
    </span>
  );
}

export const SourceItemRow = React.memo(function SourceItemRow({ source, index, busy, onRemove }: SourceItemRowProps) {
  const videoId = extractYoutubeVideoId(source);
  const title = source.label || `Source ${index + 1}`;
  return (
    <li className={styles.sourceItem}>
      <div className={styles.thumbWrap}>
        {videoId ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            className={styles.thumbnail}
            src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <TypeTile source={source} />
        )}
        {videoId ? <span className={styles.ytBadge} aria-label="YouTube" /> : <span className={styles.typeBadge}>{sourceBadge(source, videoId)}</span>}
      </div>
      <div className={styles.cardBody}>
        <h3>{title}</h3>
        <small>{getSourceTypeBadge(source)}</small>
      </div>
      <div className={styles.cardFooter}>
        <StatusLine source={source} />
        <button
          type="button"
          disabled={busy}
          aria-label={`Remove source ${index + 1}`}
          title={`Remove “${title}”`}
          onClick={() => onRemove(source.id)}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
});

export interface SourceGroupCardProps {
  group: DisplaySourceGroup;
  busy: boolean;
  onRemoveSingle: (sourceId: string) => void;
  onRemovePlaylist: (sourceIds: string[]) => void;
}

export function SourceGroupCard({ group, busy, onRemoveSingle, onRemovePlaylist }: SourceGroupCardProps) {
  if (group.kind === 'single') {
    return <SourceItemRow source={group.source} index={group.index} busy={busy} onRemove={onRemoveSingle} />;
  }

  const leadVideoId = extractYoutubeVideoId(group.sources[0]);
  const count = group.sources.length;
  return (
    <li className={`${styles.sourceItem} ${styles.playlistCard}`}>
      <div className={styles.thumbWrap}>
        {leadVideoId ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            className={styles.thumbnail}
            src={`https://i.ytimg.com/vi/${leadVideoId}/hqdefault.jpg`}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className={styles.fileIcon} aria-hidden="true">
            ▶
          </span>
        )}
        <span className={`${styles.typeBadge} ${styles.playlistBadge}`}>▶ PLAYLIST · {count} VIDEOS</span>
      </div>
      <div className={styles.cardBody}>
        <small>YouTube Playlist · {count} videos</small>
        <h3>{group.title}</h3>
      </div>
      <div className={styles.cardFooter}>
        <button
          type="button"
          disabled={busy}
          aria-label={`Remove source ${group.firstIndex + 1}`}
          title={`Remove all ${count} videos from this playlist`}
          onClick={() => onRemovePlaylist(group.sources.map(s => s.id))}
        >
          <Trash2 size={18} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
