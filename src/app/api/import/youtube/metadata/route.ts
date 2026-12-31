import { NextRequest } from 'next/server';
import { extractPlaylistId, extractVideoId } from '@/src/server/imports/youtube/youtube-url';
import { tooMany } from '../../limit';
import { devLogger } from '@/src/shared/lib/dev-logger';

const YT_BASE = 'https://www.googleapis.com/youtube/v3';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface CachedMetadata {
  payload: any;
  cachedAt: number;
}

const youtubeMetadataCache = new Map<string, CachedMetadata>();
export const YOUTUBE_METADATA_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_CACHE_ENTRIES = 2000;

export const CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
};

export const NOT_EMBEDDABLE_MESSAGE =
  'This YouTube video cannot be embedded (disabled by the uploader). Please replace it with an embeddable video.';

function cacheHitResponse(payload: any) {
  if (payload?._status === 422) {
    const { _status: _ignored, ...rest } = payload;
    return Response.json(rest, { status: 422, headers: CACHE_HEADERS });
  }
  return Response.json(payload, { headers: CACHE_HEADERS });
}

export function parseIsoDurationMs(duration: string | undefined): number {
  if (!duration) return 0;
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  return (hours * 3600 + minutes * 60 + seconds) * 1000;
}

export function clearYouTubeMetadataCacheForTests(): void {
  youtubeMetadataCache.clear();
}

export function getYouTubeMetadataCacheSize(): number {
  return youtubeMetadataCache.size;
}

export function setYouTubeMetadataCacheEntryForTests(key: string, payload: any, cachedAt = Date.now()): void {
  youtubeMetadataCache.set(key, { payload, cachedAt });
}

export function pruneYouTubeMetadataCache(now = Date.now()): void {
  for (const [key, entry] of youtubeMetadataCache.entries()) {
    if (now - entry.cachedAt >= YOUTUBE_METADATA_TTL_MS) {
      youtubeMetadataCache.delete(key);
    }
  }

  while (youtubeMetadataCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = youtubeMetadataCache.keys().next().value;
    if (oldestKey !== undefined) {
      youtubeMetadataCache.delete(oldestKey);
    } else {
      break;
    }
  }
}

function setInCache(key: string, payload: any, now = Date.now()): void {
  if (youtubeMetadataCache.has(key)) {
    youtubeMetadataCache.delete(key);
  } else if (youtubeMetadataCache.size >= MAX_CACHE_ENTRIES) {
    pruneYouTubeMetadataCache(now);
  }
  youtubeMetadataCache.set(key, { payload, cachedAt: now });
}

export async function GET(request: NextRequest) {
  const logger = devLogger.scoped('YouTubeMetadataRoute');
  const rawUrl = request.nextUrl.searchParams.get('url');

  if (!rawUrl || !rawUrl.trim()) {
    logger.warn('Missing url parameter in request');
    return Response.json({ error: 'Missing url' }, { status: 400 });
  }

  const url = rawUrl.trim();
  logger.info(`Fetching metadata for URL: "${url}"`);

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    logger.error('Missing YOUTUBE_API_KEY environment variable');
    devLogger.recordIssue({
      severity: 'ERROR',
      component: 'YouTubeMetadataRoute',
      title: 'Missing YOUTUBE_API_KEY',
      details: 'Cannot resolve YouTube metadata without API key',
    });
    return Response.json({ error: 'Missing API key' }, { status: 500 });
  }

  try {
    let isPlaylist = false;
    try {
      const parsed = new URL(url);
      isPlaylist = parsed.searchParams.has('list');
    } catch {
      isPlaylist = url.includes('list=PL') || url.includes('/playlist?list=');
    }

    if (isPlaylist) {
      let playlistId: string | null = null;
      try {
        playlistId = extractPlaylistId(url);
      } catch {
        return Response.json({ error: 'Invalid playlist URL' }, { status: 400 });
      }
      if (!playlistId) return Response.json({ error: 'Invalid playlist URL' }, { status: 400 });

      const cacheKey = `playlist:${playlistId}`;
      const cached = youtubeMetadataCache.get(cacheKey);
      if (cached) {
        if (Date.now() - cached.cachedAt < YOUTUBE_METADATA_TTL_MS) {
          logger.info(`Cache hit for playlist "${playlistId}"`);
          return cacheHitResponse(cached.payload);
        }
        youtubeMetadataCache.delete(cacheKey);
      }

      const limited = await tooMany(request, 'lookup');
      if (limited) return limited;
      const playlistUrl = new URL(`${YT_BASE}/playlists`);
      playlistUrl.searchParams.set('part', 'snippet');
      playlistUrl.searchParams.set('id', playlistId);
      playlistUrl.searchParams.set('key', apiKey);
      const res = await fetch(playlistUrl, { signal: AbortSignal.timeout(10_000) });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const snippet = data?.items?.[0]?.snippet;
        if (snippet) {
          const videos: Array<{ videoId: string; title: string }> = [];
          try {
            let pageToken: string | undefined = undefined;
            while (videos.length < 100) {
              const itemsUrl = new URL(`${YT_BASE}/playlistItems`);
              itemsUrl.searchParams.set('part', 'snippet');
              itemsUrl.searchParams.set('maxResults', '50');
              itemsUrl.searchParams.set('playlistId', playlistId);
              itemsUrl.searchParams.set('key', apiKey);
              if (pageToken) itemsUrl.searchParams.set('pageToken', pageToken);
              const itemsRes: Response = await fetch(itemsUrl, { signal: AbortSignal.timeout(10_000) });
              if (!itemsRes.ok) break;
              const itemsData: any = await itemsRes.json().catch(() => null);
              const batch = (itemsData?.items ?? [])
                .map((it: any) => ({
                  videoId: it?.snippet?.resourceId?.videoId,
                  title: String(it?.snippet?.title ?? '').trim(),
                }))
                .filter(
                  (v: { videoId?: string; title: string }): v is { videoId: string; title: string } =>
                    Boolean(
                      v.videoId &&
                        /^[A-Za-z0-9_-]{11}$/.test(v.videoId) &&
                        v.title &&
                        !v.title.includes('Private video') &&
                        !v.title.includes('Deleted video') &&
                        v.title.toLowerCase() !== 'youtube video'
                    )
                );
              videos.push(...batch);
              pageToken = itemsData?.nextPageToken;
              if (!pageToken) break;
            }
          } catch {
            // Proceed with collected items
          }

          const slicedVideos = videos.slice(0, 100);
          const unembeddableIds = new Set<string>();
          for (let i = 0; i < slicedVideos.length; i += 50) {
            const batchIds = slicedVideos.slice(i, i + 50).map((v) => v.videoId);
            if (!batchIds.length) continue;
            try {
              const videosStatusUrl = new URL(`${YT_BASE}/videos`);
              videosStatusUrl.searchParams.set('part', 'status');
              videosStatusUrl.searchParams.set('id', batchIds.join(','));
              videosStatusUrl.searchParams.set('key', apiKey);
              const statusRes = await fetch(videosStatusUrl, { signal: AbortSignal.timeout(10_000) });
              if (statusRes?.ok) {
                const statusData = await statusRes.json().catch(() => null);
                if (Array.isArray(statusData?.items)) {
                  for (const item of statusData.items) {
                    if (item?.id && item?.status?.embeddable === false) {
                      unembeddableIds.add(item.id);
                    }
                  }
                }
              }
            } catch {
              // Non-fatal if status check fails transiently
            }
          }

          const embeddableVideos = slicedVideos.filter((v) => !unembeddableIds.has(v.videoId));
          const skippedUnembeddableCount = slicedVideos.length - embeddableVideos.length;

          if (slicedVideos.length > 0 && embeddableVideos.length === 0) {
            const errBody = {
              error:
                'None of the videos in this playlist allow embedded playback on YouTube. Please choose a different playlist.',
              code: 'YOUTUBE_NOT_EMBEDDABLE',
              embeddable: false,
              isPlaylist: true,
              playlistId,
              title: snippet.title ?? url,
            };
            setInCache(cacheKey, { ...errBody, _status: 422 });
            return Response.json(errBody, { status: 422, headers: CACHE_HEADERS });
          }

          const payload = {
            title: snippet.title ?? url,
            thumbnailUrl: snippet.thumbnails?.maxres?.url ?? snippet.thumbnails?.high?.url ?? snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url,
            isPlaylist: true,
            playlistId,
            videos: embeddableVideos,
            ...(skippedUnembeddableCount > 0 ? { skippedUnembeddableCount } : {}),
          };
          setInCache(cacheKey, payload);
          return Response.json(payload, { headers: CACHE_HEADERS });
        }
      }
    } else {
      const videoId = extractVideoId(url);
      if (!videoId) return Response.json({ error: 'Invalid video URL' }, { status: 400 });

      const cacheKey = `video:${videoId}`;
      const cached = youtubeMetadataCache.get(cacheKey);
      if (cached) {
        if (Date.now() - cached.cachedAt < YOUTUBE_METADATA_TTL_MS) {
          logger.info(`Cache hit for video "${videoId}"`);
          return cacheHitResponse(cached.payload);
        }
        youtubeMetadataCache.delete(cacheKey);
      }

      const limited = await tooMany(request, 'lookup');
      if (limited) return limited;
      const videoUrl = new URL(`${YT_BASE}/videos`);
      videoUrl.searchParams.set('part', 'snippet,status');
      videoUrl.searchParams.set('id', videoId);
      videoUrl.searchParams.set('key', apiKey);
      const res = await fetch(videoUrl, { signal: AbortSignal.timeout(10_000) });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const item = data?.items?.[0];
        const snippet = item?.snippet;
        if (item?.status?.embeddable === false) {
          const errBody = {
            error: NOT_EMBEDDABLE_MESSAGE,
            code: 'YOUTUBE_NOT_EMBEDDABLE',
            embeddable: false,
            title: snippet?.title ?? url,
          };
          setInCache(cacheKey, { ...errBody, _status: 422 });
          return Response.json(errBody, { status: 422, headers: CACHE_HEADERS });
        }
        if (snippet) {
          const payload = {
            title: snippet.title ?? url,
            thumbnailUrl: snippet.thumbnails?.maxres?.url ?? snippet.thumbnails?.high?.url ?? snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url,
          };
          setInCache(cacheKey, payload);
          return Response.json(payload, { headers: CACHE_HEADERS });
        }
      }
    }

    return Response.json({ title: url, thumbnailUrl: undefined });
  } catch {
    return Response.json({ error: 'Failed to fetch metadata' }, { status: 500 });
  }
}
