import { readingMinutes } from '@/src/modules/cohort-builder/shared/cohort-builder/reading-format';
import type { FeedItem } from '@/src/modules/feed-home/shared/feed/feedEngine.types';
import { readingTitle } from '../components/ReadingSurface';
import type { UsePlaybackResult } from '../hooks/usePlayback';
import { extractFitScores } from './fitScore';
import { resolveMediaSource } from './mediaSource';

/** Words to read, and nothing to watch: a video may come with words too. */
export function isReadingItem(item: FeedItem | null | undefined): boolean {
  if (!item?.content) return false;
  const media = resolveMediaSource(item);
  return !media.isYouTube && !media.isDirectVideo;
}

/** What the player says about the piece on screen, the same on a computer and on a phone. */
export function playMeta(playback: UsePlaybackResult) {
  const { activeItem, feedItems, lesson } = playback;
  const media = resolveMediaSource(activeItem);
  const isReading = isReadingItem(activeItem);
  const kind = media.isYouTube ? 'youtube' as const : media.isReading ? 'reading' as const : media.isDirectVideo ? 'video' as const : 'other' as const;
  // How much is really finished, not where the learner is in the feed.
  const done = feedItems.filter((item) => playback.isChunkCompleted?.(item.chunkId)).length;
  const hasEpisode = Boolean(lesson?.currentVideo && lesson?.totalVideos && lesson.totalVideos > 0);
  const season = `S${lesson?.seasonOrder || 1}`;
  return {
    title: isReading ? readingTitle(activeItem) : lesson.title,
    // Never label every source YouTube.
    provider: activeItem.cohortProvider || { youtube: 'YouTube', reading: 'Reading', video: 'Video', other: 'Course Media' }[kind],
    kind,
    isReading,
    fit: extractFitScores(activeItem),
    chunkInfo: `${isReading ? 'Section' : 'Chunk'} ${lesson?.currentChunk || 1} of ${lesson?.totalChunks || 1}`,
    timeRange: isReading ? `${readingMinutes(activeItem.content!.text)} min read` : `${lesson?.startTime || '00:00'} - ${lesson?.endTime || '03:00'}`,
    episodeCode: hasEpisode ? `${season}:E${lesson.currentVideo}` : season,
    episodeLabel: activeItem.cohortTitle || lesson?.cohortTitle || '',
    percent: feedItems.length ? Math.min(100, Math.round((done / feedItems.length) * 100)) : 0,
  };
}

export type PlayMeta = ReturnType<typeof playMeta>;
