import { createYoutubeImportError, type YoutubeImportError } from './youtube-errors';

const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function isYouTubeHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com';
}

export function extractPlaylistId(input?: string | null): string {
  const trimmed = input?.trim() || '';
  if (!trimmed) {
    throw createYoutubeImportError('invalid_url');
  }

  if (PLAYLIST_ID_RE.test(trimmed) && !trimmed.includes('://')) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw createYoutubeImportError('invalid_url');
  }

  const playlistId = parsed.searchParams.get('list')?.trim();
  if (playlistId && PLAYLIST_ID_RE.test(playlistId)) {
    return playlistId;
  }

  throw createYoutubeImportError('invalid_url');
}

export function extractVideoId(input?: string | null): string | null {
  const trimmed = input?.trim() || '';
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const vParam = parsed.searchParams.get('v')?.trim();
    if (isYouTubeHost(host) && vParam && VIDEO_ID_RE.test(vParam)) return vParam;
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const seg = parsed.pathname?.slice(1).split('/')[0]?.split('?')[0]?.trim();
      if (seg && VIDEO_ID_RE.test(seg)) return seg;
    }
    if (isYouTubeHost(host) && parsed.pathname?.startsWith('/shorts/')) {
      const seg = parsed.pathname.slice('/shorts/'.length).split('/')[0]?.split('?')[0]?.trim();
      if (seg && VIDEO_ID_RE.test(seg)) return seg;
    }
  } catch {
    const match = trimmed.match(/(?:v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})(?![a-zA-Z0-9_-])/);
    if (match) return match[1];
  }
  return null;
}
