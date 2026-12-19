'use client';

import React from 'react';
import { AlertCircle, Check, FileText, Code2, Globe, ListVideo, Loader2, NotebookPen, Play, Sparkles, Trash2 } from 'lucide-react';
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

type SourceKind = 'video' | 'pdf' | 'web' | 'code' | 'guide' | 'notes';

function kindOf(source: CohortSource): SourceKind {
  switch (source.input?.kind) {
    case 'youtube': return 'video';
    case 'pdf': return 'pdf';
    case 'web': return 'web';
    case 'github': return 'code';
    case 'generated_guide': return 'guide';
    default: return source.provenance?.pageCount !== undefined ? 'pdf' : 'notes';
  }
}

const KIND_ICON = { video: Play, pdf: FileText, web: Globe, code: Code2, guide: Sparkles, notes: NotebookPen } as const;

function hostOf(source: CohortSource): string | null {
  const url = source.provenance?.finalUrl ?? (source.input?.kind === 'web' ? source.input.url : source.input?.kind === 'github' ? source.input.repoUrl : null);
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
}

/** One short, icon-led line: what it is and how big. */
function sourceMeta(source: CohortSource): string {
  const kind = kindOf(source);
  const minutes = source.provenance?.videoDurationMs ? Math.max(1, Math.round(source.provenance.videoDurationMs / 60000)) : null;
  const pages = source.provenance?.pageCount;
  const words = source.text.trim() ? source.text.trim().split(/\s+/).length : 0;
  switch (kind) {
    case 'video': return minutes ? `YouTube · ${minutes} min` : 'YouTube';
    case 'pdf': return pages ? `PDF · ${pages} ${pages === 1 ? 'page' : 'pages'}` : 'PDF';
    case 'web': return hostOf(source) ?? 'Article';
    case 'code': return hostOf(source) ?? 'Code';
    case 'guide': return 'AI guide';
    default: return words ? `Notes · ${words.toLocaleString()} words` : 'Notes';
  }
}

function MetaLine({ kind, label }: { kind: SourceKind; label: string }) {
  const Icon = KIND_ICON[kind];
  return (
    <span className={styles.meta}>
      <span className={styles.emblem} data-kind={kind} aria-hidden="true"><Icon size={11} strokeWidth={2.4} /></span>
      {label}
    </span>
  );
}

/** Preview tile for sources without a video thumbnail. */
function TypeTile({ source }: { source: CohortSource }) {
  const kind = kindOf(source);
  const Icon = KIND_ICON[kind];
  const host = hostOf(source);
  const snippet = source.text.trim().split(/\n+/)[0]?.slice(0, 90);
  return (
    <span className={styles.typeTile} data-kind={kind} aria-hidden="true">
      {kind === 'notes' && snippet ? <span className={styles.tileNote}>{snippet}</span>
        : kind === 'web' && host ? <span className={styles.tileHost}><Icon size={22} strokeWidth={1.6} />{host}</span>
        : kind === 'pdf' ? <span className={styles.tilePaper}><Icon size={26} strokeWidth={1.4} /><b>PDF</b></span>
        : <Icon size={30} strokeWidth={1.5} />}
    </span>
  );
}

export const SourceItemRow = React.memo(function SourceItemRow({ source, index, busy, onRemove }: SourceItemRowProps) {
  const videoId = extractYoutubeVideoId(source);
  const raw = source.provenance?.videoTitle || source.label;
  // A bare link is not a title: show what it is until the real name arrives.
  const title = raw && !/^https?:\/\//i.test(raw) ? raw : videoId ? 'YouTube video' : hostOf(source) ?? `Source ${index + 1}`;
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
      </div>
      <div className={styles.cardBody}>
        <h3>{title}</h3>
        <MetaLine kind={kindOf(source)} label={sourceMeta(source)} />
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

function GroupStatus({ sources }: { sources: CohortSource[] }) {
  const ready = sources.filter(s => s.state === 'ready').length;
  const failed = sources.some(s => s.state === 'failed');
  const tone = ready === sources.length ? 'ready' : failed ? 'problem' : 'busy';
  const Icon = tone === 'ready' ? Check : tone === 'problem' ? AlertCircle : Loader2;
  return (
    <span className={styles.status} data-tone={tone}>
      <Icon size={14} aria-hidden="true" className={tone === 'busy' ? styles.spin : undefined} />
      {tone === 'ready' ? 'Ready' : `${ready} of ${sources.length} ready`}
    </span>
  );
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
        <span className={styles.playlistRail} aria-hidden="true"><ListVideo size={20} /><b>{count}</b></span>
      </div>
      <div className={styles.cardBody}>
        <h3>{group.title}</h3>
        <MetaLine kind="video" label="YouTube playlist" />
      </div>
      <div className={styles.cardFooter}>
        <GroupStatus sources={group.sources} />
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
