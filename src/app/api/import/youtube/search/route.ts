import { NextRequest, NextResponse } from 'next/server';
import { tooMany } from '../../limit';

export interface YouTubeSearchItem {
  id: string;
  kind: 'video' | 'playlist';
  title: string;
  channelTitle: string;
  description: string;
  thumbnailUrl?: string;
  url: string;
}

export interface YouTubeSearchResponse {
  items: YouTubeSearchItem[];
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 500;
const CACHE = new Map<string, { expiresAt: number; payload: YouTubeSearchResponse }>();

function setCachedSearch(key: string, payload: YouTubeSearchResponse): void {
  const now = Date.now();
  if (CACHE.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of CACHE) {
      if (v.expiresAt <= now) CACHE.delete(k);
    }
  }
  while (CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldest = CACHE.keys().next().value;
    if (oldest === undefined) break;
    CACHE.delete(oldest);
  }
  CACHE.set(key, { expiresAt: now + CACHE_TTL_MS, payload });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get('q') ?? '').trim();
    if (!q) {
      return NextResponse.json(
        { error: 'Missing search query parameter "q"' },
        { status: 400 }
      );
    }

    const normalizedQuery = q.toLowerCase().slice(0, 200);
    const cached = CACHE.get(normalizedQuery);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(cached.payload);
    }

    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'YouTube search is not configured on the server (missing YOUTUBE_API_KEY).' },
        { status: 503 }
      );
    }

    const limited = await tooMany(req, 'search');
    if (limited) return limited;

    const hasEducationalKeyword = /\b(tutorial|course|project|oneshot|one\s*shot|full|guide|bootcamp|playlist|lecture|practical|hands-on)\b/i.test(q);
    const enrichedQuery = hasEducationalKeyword
      ? q.slice(0, 200)
      : `${q.slice(0, 160)} tutorial course project`;

    const endpointUrl = new URL('https://www.googleapis.com/youtube/v3/search');
    endpointUrl.searchParams.set('part', 'snippet');
    endpointUrl.searchParams.set('type', 'video,playlist');
    endpointUrl.searchParams.set('maxResults', '16');
    endpointUrl.searchParams.set('relevanceLanguage', 'en');
    endpointUrl.searchParams.set('q', enrichedQuery);
    endpointUrl.searchParams.set('key', apiKey);

    const res = await fetch(endpointUrl, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      return NextResponse.json(
        { error: `YouTube API returned status ${res.status}` },
        { status: 502 }
      );
    }

    const data = await res.json();
    const rawItems: any[] = Array.isArray(data?.items) ? data.items : [];
    const items: YouTubeSearchItem[] = [];
    const seenUrls = new Set<string>();

    for (const raw of rawItems) {
      const idObj = raw?.id;
      const snippet = raw?.snippet;
      const isPlaylist =
        idObj?.kind === 'youtube#playlist' || Boolean(idObj?.playlistId);
      const rawId: string | undefined = isPlaylist
        ? idObj?.playlistId
        : idObj?.videoId;

      if (!rawId || typeof rawId !== 'string') continue;
      if (isPlaylist ? !/^[A-Za-z0-9_-]{10,64}$/.test(rawId) : !/^[A-Za-z0-9_-]{11}$/.test(rawId)) continue;

      const url = isPlaylist
        ? `https://www.youtube.com/playlist?list=${encodeURIComponent(rawId)}`
        : `https://www.youtube.com/watch?v=${encodeURIComponent(rawId)}`;

      if (seenUrls.has(url)) continue;

      const title = decodeHtmlEntities(
        String(snippet?.title || (isPlaylist ? 'YouTube Playlist' : 'YouTube Video'))
      );
      if (/#shorts\b/i.test(title)) continue;
      seenUrls.add(url);

      const channelTitle = decodeHtmlEntities(
        String(snippet?.channelTitle || 'YouTube')
      );
      const description = decodeHtmlEntities(
        String(snippet?.description || '')
      );
      const thumbnailUrl: string | undefined =
        snippet?.thumbnails?.medium?.url ??
        snippet?.thumbnails?.default?.url ??
        undefined;

      items.push({
        id: rawId,
        kind: isPlaylist ? 'playlist' : 'video',
        title,
        channelTitle,
        description,
        thumbnailUrl,
        url,
      });
    }

    const videoIds = items.filter((i) => i.kind === 'video').map((i) => i.id);
    let filteredItems = items;
    if (videoIds.length > 0) {
      try {
        const statusUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
        statusUrl.searchParams.set('part', 'status');
        statusUrl.searchParams.set('id', videoIds.join(','));
        statusUrl.searchParams.set('key', apiKey);
        const statusRes = await fetch(statusUrl, { signal: AbortSignal.timeout(10_000) });
        if (statusRes.ok) {
          const statusData = await statusRes.json().catch(() => null);
          const blocked = new Set<string>();
          if (Array.isArray(statusData?.items)) {
            for (const item of statusData.items) {
              if (item?.id && item?.status?.embeddable === false) {
                blocked.add(item.id);
              }
            }
          }
          if (blocked.size > 0) {
            filteredItems = items.filter((i) => i.kind !== 'video' || !blocked.has(i.id));
          }
        }
      } catch {
        // Non-fatal if embeddable status lookup fails transiently
      }
    }

    const payload: YouTubeSearchResponse = { items: filteredItems };
    setCachedSearch(normalizedQuery, payload);

    return NextResponse.json(payload);
  } catch (err: unknown) {
    console.error('[youtube/search] failed:', err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: 'Failed to search YouTube resources' },
      { status: 500 }
    );
  }
}
