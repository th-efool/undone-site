/**
 * Shared, UI-free helpers for adding sources to a cohort workspace.
 *
 * Every helper returns a plain-language outcome instead of throwing, so the
 * Sources and Intake views can show the user exactly what happened (including
 * partial adds such as playlists with videos that cannot be embedded).
 */
import { MAX_COHORT_SOURCES, type CohortAction, type ClientSourceExtraction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { extractWebClient } from '@/src/client/lib/sourceExtractors/webClientExtractor';
import { extractYoutubeClient } from '@/src/client/lib/sourceExtractors/youtubeClientExtractor';
import { extractPdfClient } from '@/src/client/lib/sourceExtractors/pdfClientExtractor';
import { splitExtraction } from '@/src/modules/cohort-builder/shared/cohort-builder/source-parts';

export const MAX_SOURCES = MAX_COHORT_SOURCES;
/** Server limit for pasted / plain-text sources (UTF-8 bytes). */
export const MAX_TEXT_BYTES = 200_000;
/** PDFs are read in the browser; very large files make the tab unresponsive. */
export const MAX_PDF_FILE_BYTES = 25 * 1024 * 1024;
export const FILE_ACCEPT = '.pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown';

export type SourceDispatch = (action: CohortAction) => Promise<boolean>;

export interface SourceOutcome {
  ok: boolean;
  /** Something the user must fix (shown as an alert). */
  error?: string;
  /** Neutral confirmation or partial-success note (shown as status). */
  notice?: string;
}

export interface PlaylistVideo {
  videoId?: string;
  url?: string;
  title?: string;
}

interface YoutubeMetadata {
  title?: string;
  isPlaylist?: boolean;
  videos?: PlaylistVideo[];
  skippedUnembeddableCount?: number;
}

const URL_TOKEN = /^(https?:\/\/|www\.)\S+$/i;

/** Accept `http://` and bare `www.` links; the workspace only stores public HTTPS URLs. */
export function normalizeLink(raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;
  if (/^www\./i.test(value)) value = `https://${value}`;
  if (/^http:\/\//i.test(value)) value = `https://${value.slice('http://'.length)}`;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || !parsed.hostname.includes('.')) return null;
    if (parsed.username || parsed.password || parsed.port) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function isYoutubeLink(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\.|^m\./, '');
    return host === 'youtube.com' || host === 'youtu.be' || host === 'music.youtube.com';
  } catch {
    return false;
  }
}

/** Turn youtu.be / shorts / embed links into a canonical watch URL. Playlists are untouched. */
export function canonicalYoutubeVideoUrl(url: string): string {
  try {
    const parsed = new URL(url);
    let vid: string | null = null;
    if (parsed.hostname === 'youtu.be') vid = parsed.pathname.split('/')[1] ?? null;
    else if (parsed.pathname === '/watch') vid = parsed.searchParams.get('v');
    else if (/^\/(shorts|embed|live)\//.test(parsed.pathname)) vid = parsed.pathname.split('/')[2] ?? null;
    if (vid && /^[A-Za-z0-9_-]{11}$/.test(vid)) return `https://www.youtube.com/watch?v=${vid}`;
  } catch {
    // fall through
  }
  return url;
}

export type PastedInput =
  | { kind: 'empty' }
  | { kind: 'links'; links: string[]; invalid: string[] }
  | { kind: 'text'; text: string };

/**
 * Decide what the user pasted. If every non-empty token looks like a link we
 * treat it as a list of links; anything else is kept as text (links inside
 * prose stay part of the text).
 */
export function parsePastedInput(raw: string): PastedInput {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'empty' };
  const tokens = trimmed.split(/\s+/);
  if (tokens.every(token => URL_TOKEN.test(token))) {
    const links: string[] = [];
    const invalid: string[] = [];
    for (const token of tokens) {
      const link = normalizeLink(token);
      if (link) {
        if (!links.includes(link)) links.push(link);
      } else {
        invalid.push(token);
      }
    }
    return { kind: 'links', links, invalid };
  }
  return { kind: 'text', text: trimmed };
}

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/** A readable title from the first line of pasted text. */
export function titleFromText(text: string): string {
  const firstLine = text.trim().split(/\n/)[0]?.replace(/^#+\s*/, '').trim() ?? '';
  const words = firstLine.slice(0, 80);
  if (!words) return 'My notes';
  return words.length < firstLine.length ? `${words.replace(/\s+\S*$/, '')}…` : words;
}

export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return (base || 'Uploaded file').slice(0, 300);
}

function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

const TOO_MANY = `This cohort already has ${MAX_SOURCES} sources, which is the most it can hold. Remove one to add another.`;
const NOT_EMBEDDABLE_VIDEO =
  "This video can't be played inside Undone because its owner turned off embedding. Try a different video.";
const NOT_EMBEDDABLE_PLAYLIST =
  "None of the videos in this playlist can be played inside Undone (their owners turned off embedding). Try a different playlist.";

/**
 * Describe a playlist add in plain words, e.g.
 * "Added 8 of 12 videos from “Intro to Rust” — 4 can't be played here because their owners turned off embedding."
 */
export function describePlaylistAdd(input: {
  title?: string;
  added: number;
  available: number;
  skippedUnembeddable: number;
}): string {
  const total = input.available + input.skippedUnembeddable;
  const from = input.title ? ` from “${input.title}”` : '';
  if (input.added >= total) return `Added ${plural(input.added, 'video')}${from}.`;
  const reasons: string[] = [];
  if (input.skippedUnembeddable > 0) {
    reasons.push(
      `${input.skippedUnembeddable} can't be played here because ${input.skippedUnembeddable === 1 ? 'its owner' : 'their owners'} turned off embedding`
    );
  }
  const capped = input.available - input.added;
  if (capped > 0) {
    reasons.push(`${capped} didn't fit because a cohort holds up to ${MAX_SOURCES} sources`);
  }
  return `Added ${input.added} of ${plural(total, 'video')}${from} — ${reasons.join('; ')}.`;
}

async function fetchYoutubeMetadata(url: string): Promise<{ meta: YoutubeMetadata | null; notEmbeddable: boolean }> {
  try {
    const res = await fetch(`/api/import/youtube/metadata?url=${encodeURIComponent(url)}`);
    if (res.ok) return { meta: (await res.json()) as YoutubeMetadata, notEmbeddable: false };
    const body = (await res.json().catch(() => null)) as { code?: string; isPlaylist?: boolean } | null;
    if (res.status === 422 || body?.code === 'YOUTUBE_NOT_EMBEDDABLE') {
      return { meta: body ? { isPlaylist: body.isPlaylist } : null, notEmbeddable: true };
    }
  } catch {
    // Metadata is best effort; the server re-validates the source.
  }
  return { meta: null, notEmbeddable: false };
}

function playlistVideoUrl(video: PlaylistVideo): string | null {
  if (video.url) return String(video.url);
  if (video.videoId) return `https://www.youtube.com/watch?v=${video.videoId}`;
  return null;
}

/** Add a batch of playlist videos, honouring capacity, and describe what was skipped. */
export async function addPlaylistVideos(
  dispatch: SourceDispatch,
  input: { title?: string; videos: PlaylistVideo[]; skippedUnembeddable: number; currentCount: number }
): Promise<SourceOutcome & { addedUrls: string[] }> {
  const remaining = Math.max(0, MAX_SOURCES - input.currentCount);
  const valid = input.videos
    .map(video => ({ url: playlistVideoUrl(video), title: video.title }))
    .filter((video): video is { url: string; title: string | undefined } => Boolean(video.url));
  const toAdd = valid.slice(0, remaining);
  if (toAdd.length === 0) return { ok: false, error: TOO_MANY, addedUrls: [] };
  const payload = toAdd.map(video => ({
    url: video.url,
    label: String(video.title || input.title || 'YouTube video').slice(0, 300),
    mode: 'video_observation' as const,
  }));
  const ok = await dispatch({ type: 'add_youtube_sources_batch', videos: payload });
  if (!ok) return { ok: false, error: "We couldn't add that playlist. Please try again.", addedUrls: [] };
  return {
    ok: true,
    notice: describePlaylistAdd({
      title: input.title,
      added: toAdd.length,
      available: valid.length,
      skippedUnembeddable: input.skippedUnembeddable,
    }),
    addedUrls: payload.map(video => video.url),
  };
}

/** Add one public link (YouTube video, YouTube playlist, or web article). */
export async function addLinkSource(
  dispatch: SourceDispatch,
  link: string,
  currentCount: number
): Promise<SourceOutcome> {
  const url = normalizeLink(link);
  if (!url) {
    return { ok: false, error: `“${link}” doesn't look like a public web link. Links start with https://` };
  }
  if (currentCount >= MAX_SOURCES) return { ok: false, error: TOO_MANY };

  if (isYoutubeLink(url)) {
    const { meta, notEmbeddable } = await fetchYoutubeMetadata(url);
    if (notEmbeddable) {
      return { ok: false, error: meta?.isPlaylist || /[?&]list=/.test(url) ? NOT_EMBEDDABLE_PLAYLIST : NOT_EMBEDDABLE_VIDEO };
    }
    if (meta?.isPlaylist && meta.videos && meta.videos.length > 0) {
      const result = await addPlaylistVideos(dispatch, {
        title: meta.title,
        videos: meta.videos,
        skippedUnembeddable: meta.skippedUnembeddableCount ?? 0,
        currentCount,
      });
      return { ok: result.ok, error: result.error, notice: result.notice };
    }
    const videoUrl = canonicalYoutubeVideoUrl(url);
    let extraction: ClientSourceExtraction | undefined;
    try {
      extraction = await extractYoutubeClient(videoUrl, { title: meta?.title });
    } catch {
      // The server fetches the video itself when the browser cannot.
    }
    const ok = await dispatch({
      type: 'add_youtube_source',
      url: videoUrl,
      label: (meta?.title || videoUrl).slice(0, 300),
      mode: 'video_observation',
      ...(extraction ? { extraction } : {}),
    });
    return ok ? { ok: true } : { ok: false, error: "We couldn't add that video. Please try again." };
  }

  let extraction: ClientSourceExtraction | undefined;
  let label = url;
  try {
    const extracted = await extractWebClient(url);
    extraction = {
      text: extracted.text,
      locations: extracted.locations,
      provenance: extracted.provenance,
      checksum: extracted.checksum,
    };
    if (extracted.title && extracted.title !== 'Web Article') label = extracted.title;
  } catch {
    // The server reads the page itself when the browser cannot.
  }
  if (extraction && splitExtraction(label, extraction).length > 1) {
    return addExtractionParts(dispatch, label, extraction, currentCount, "We couldn't add that link. Check it opens in your browser, then try again.");
  }
  const ok = await dispatch({
    type: 'add_web_source',
    url,
    label: label.slice(0, 300),
    ...(extraction ? { extraction } : {}),
  });
  return ok ? { ok: true } : { ok: false, error: "We couldn't add that link. Check it opens in your browser, then try again." };
}

/** Add pasted text as a source. */
export async function addTextSource(
  dispatch: SourceDispatch,
  text: string,
  currentCount: number,
  label?: string
): Promise<SourceOutcome> {
  const body = text.trim();
  if (!body) return { ok: false, error: 'Paste some text first.' };
  if (currentCount >= MAX_SOURCES) return { ok: false, error: TOO_MANY };
  const title = (label?.trim() || titleFromText(body)).slice(0, 300);
  if (byteLength(body) > MAX_TEXT_BYTES) {
    const extraction: ClientSourceExtraction = { text: body, locations: [{ start: 0, end: body.length }] };
    return addExtractionParts(dispatch, title, extraction, currentCount, "We couldn't save that text. Please try again.");
  }
  const ok = await dispatch({
    type: 'add_text_source',
    label: title,
    text: body,
  });
  return ok ? { ok: true } : { ok: false, error: "We couldn't save that text. Please try again." };
}

/** A long document is added as several sources ("Book (part 2 of 5)") instead of being refused or cut off. */
async function addExtractionParts(
  dispatch: SourceDispatch,
  label: string,
  extraction: ClientSourceExtraction,
  currentCount: number,
  failure: string,
): Promise<SourceOutcome> {
  const parts = splitExtraction(label, extraction);
  const room = MAX_SOURCES - currentCount;
  if (room <= 0) return { ok: false, error: TOO_MANY };
  const kept = parts.slice(0, room);
  for (const part of kept) {
    const ok = await dispatch({ type: 'add_text_source', label: part.label, text: part.extraction.text, extraction: part.extraction });
    if (!ok) return { ok: false, error: failure };
  }
  return kept.length < parts.length
    ? { ok: true, notice: `Added the first ${kept.length} of ${parts.length} parts: this cohort can hold ${MAX_SOURCES} sources.` }
    : { ok: true, ...(parts.length > 1 ? { notice: `This was long, so it was added as ${parts.length} parts.` } : {}) };
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

export function isPlainTextFile(file: File): boolean {
  return file.type.startsWith('text/') || /\.(txt|md|markdown)$/i.test(file.name);
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

/**
 * Read a PDF in the browser and return its text. PDFs are never read as raw
 * text: that would submit binary bytes as a source.
 */
export async function readPdfText(file: File): Promise<{ extraction?: ClientSourceExtraction; error?: string }> {
  if (file.size > MAX_PDF_FILE_BYTES) {
    return { error: `“${file.name}” is too large to read here (25 MB at most). Try a smaller PDF.` };
  }
  try {
    const result = await extractPdfClient(file);
    return {
      extraction: {
        text: result.text,
        locations: result.locations,
        provenance: result.provenance,
        checksum: result.checksum,
      },
    };
  } catch {
    return {
      error: `We couldn't find any text in “${file.name}”. Scanned or image-only PDFs aren't supported yet — copy the text and paste it instead.`,
    };
  }
}

/** Add one uploaded file (PDF or plain text / Markdown). */
export async function addFileSource(
  dispatch: SourceDispatch,
  file: File,
  currentCount: number
): Promise<SourceOutcome> {
  if (currentCount >= MAX_SOURCES) return { ok: false, error: TOO_MANY };
  const label = titleFromFileName(file.name);

  if (isPdfFile(file)) {
    const { extraction, error } = await readPdfText(file);
    if (!extraction) return { ok: false, error };
    if (splitExtraction(label, extraction).length > 1) {
      return addExtractionParts(dispatch, label, extraction, currentCount, `We couldn't add “${file.name}”. Please try again.`);
    }
    if (await dispatch({ type: 'add_pdf_source', label, extraction })) return { ok: true };
    // Some deployments cannot store PDF uploads; the extracted text is still a valid source.
    if (byteLength(extraction.text) <= MAX_TEXT_BYTES &&
      (await dispatch({ type: 'add_text_source', label, text: extraction.text, extraction }))) {
      return { ok: true };
    }
    return { ok: false, error: `We couldn't add “${file.name}”. Please try again.` };
  }

  if (isPlainTextFile(file)) {
    let text = '';
    try {
      text = await readFileText(file);
    } catch {
      return { ok: false, error: `We couldn't open “${file.name}”. Please try again.` };
    }
    if (!text.trim()) return { ok: false, error: `“${file.name}” is empty.` };
    return addTextSource(dispatch, text, currentCount, label);
  }

  return {
    ok: false,
    error: `“${file.name}” isn't a file type we can read yet. Upload a PDF or a plain-text file, or paste a link instead.`,
  };
}
