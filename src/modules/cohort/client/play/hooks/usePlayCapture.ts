import { useLayoutEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useLessonCapture, type LessonPlayer } from '@/src/modules/notes/shared/capture/useLessonCapture';
import { readingTitle } from '../components/ReadingSurface';
import { resolveMediaSource } from '../utils/mediaSource';
import type { UsePlaybackResult } from './usePlayback';

/** Lets the learner keep pictures, words and voice from what is playing. */
export function usePlayCapture(playback: UsePlaybackResult, disabled = false) {
  const router = useRouter();
  const latest = useRef(playback);
  useLayoutEffect(() => { latest.current = playback; });
  const { activeItem } = playback;
  const media = resolveMediaSource(activeItem);
  const reading = Boolean(activeItem?.content && !media.isYouTube && !media.isDirectVideo);

  const player = useMemo<LessonPlayer>(() => ({
    place: () => {
      const { activeItem: item, currentTimeSeconds } = latest.current;
      if (!item) return null;
      const { isYouTube, isDirectVideo } = resolveMediaSource(item);
      return {
        cohortId: item.cohortId, cohortTitle: item.cohortTitle,
        seasonId: item.seasonId, seasonTitle: item.seasonTitle, seasonOrder: item.seasonOrder ?? 1,
        lessonId: item.lessonId, lessonTitle: item.lessonTitle, lessonOrder: item.lessonOrder ?? 1,
        chunkId: item.chunkId, chunkTitle: readingTitle(item), chunkOrder: item.chunkOrder ?? 1,
        ...((isYouTube || isDirectVideo) && { second: Math.max(0, Math.floor(currentTimeSeconds)) }),
      };
    },
    playing: () => latest.current.isPlaying,
    setPlaying: (on) => { if (latest.current.isPlaying !== on) latest.current.togglePlayback(); },
    goTo: (chunkId, second) => {
      const { activeItem: item, goToMoment } = latest.current;
      if (goToMoment(chunkId, second) || !item) return;
      router.push(`/play?${new URLSearchParams({ cohort: item.cohortId, lesson: item.lessonId, chunk: chunkId, ...(second !== undefined && { t: String(second) }) })}`);
    },
    video: () => latest.current.videoRef.current,
    surface: () => latest.current.playerContainerRef.current,
    cover: () => {
      const { activeItem: item } = latest.current;
      return item?.lessonThumbnail || (item?.lessonVideoId ? `https://i.ytimg.com/vi/${item.lessonVideoId}/hqdefault.jpg` : null);
    },
    bookmarked: () => latest.current.bookmarked,
    setBookmarked: (chunkId, on) => {
      const { activeItem: item, bookmarked, toggleBookmark } = latest.current;
      if (item?.chunkId !== chunkId) localStorage.setItem(`sidequest_bookmark_${chunkId}`, String(on));
      else if (bookmarked !== on) toggleBookmark();
    },
  }), [router]);

  return { ...useLessonCapture(player, activeItem?.lessonId ?? null, activeItem?.chunkId ?? null, { reading, disabled: disabled || !activeItem, directVideo: media.isDirectVideo }), reading, directVideo: media.isDirectVideo };
}
