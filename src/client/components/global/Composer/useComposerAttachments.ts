'use client';

import { useState, useCallback, useMemo, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import pLimit from 'p-limit';
import type { CohortSource, ClientSourceExtraction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { byteLengthUtf8 } from '@/src/modules/cohort-builder/shared/cohort-builder/client-pipeline';
import { sha256 } from '@/src/modules/cohort-builder/shared/cohort-builder/hash';
import { splitExtraction } from '@/src/modules/cohort-builder/shared/cohort-builder/source-parts';
import { detectSourceKind } from '@/src/modules/cohort-builder/shared/cohort-builder/source-kind';
import { INTAKE_LIMITS, formatBytes } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import { extractPdfClient } from '@/src/client/lib/sourceExtractors/pdfClientExtractor';
import { extractYoutubeClient } from '@/src/client/lib/sourceExtractors/youtubeClientExtractor';
import { extractGithubClient } from '@/src/client/lib/sourceExtractors/githubClientExtractor';
import { extractWebClient } from '@/src/client/lib/sourceExtractors/webClientExtractor';
import type { ComposerLinkItem } from './LinkRows';
import type { ComposerFileItem } from './AttachmentTray';

export interface UseComposerAttachmentsOptions {
  maxFiles?: number;
  maxLinks?: number;
  maxPdfSizeMb?: number;
  maxTextSizeMb?: number;
}

type FileItem = ComposerFileItem & { extraction?: ClientSourceExtraction };
type LinkItem = ComposerLinkItem & { extraction?: ClientSourceExtraction };

/** Intake is a single JSON POST (Vercel limit 4.5 MB) and a sessionStorage draft: keep text well under both. */
const MAX_TOTAL_TEXT_BYTES = INTAKE_LIMITS.totalTextBytes;
const BUDGET_LABEL = formatBytes(MAX_TOTAL_TEXT_BYTES);
/** Bounded parallelism: protects memory (PDFs) and the YouTube/GitHub APIs (playlists). */
const limit = pLimit(4);

const patch = <T extends { id: string }>(set: Dispatch<SetStateAction<T[]>>, id: string, change: Partial<T>) =>
  set((prev) => prev.map((item) => (item.id === id ? { ...item, ...change } : item)));

/** List state mirrored in a ref so several adds in the same tick (multi-line paste) see each other. */
function useSyncedList<T>(): [T[], MutableRefObject<T[]>, Dispatch<SetStateAction<T[]>>] {
  const [list, setList] = useState<T[]>([]);
  const ref = useRef<T[]>([]);
  const set = useCallback<Dispatch<SetStateAction<T[]>>>((update) => {
    ref.current = typeof update === 'function' ? (update as (p: T[]) => T[])(ref.current) : update;
    setList(ref.current);
  }, []);
  return [list, ref, set];
}

const messageOf = (err: unknown) => (err instanceof Error && err.message ? err.message : 'We couldn’t read this one.');

/** Short, human name for a link or file in messages ("example.com/guide", "notes.pdf"). */
const shortLabel = (label: string) => {
  const plain = label.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  return plain.length > 48 ? `${plain.slice(0, 45)}…` : plain;
};

export interface ComposerError { id: string | null; message: string }
export interface ComposerFailure { id: string; label: string; kind: 'file' | 'link' }
const isPdfFile = (file: File) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

interface YoutubeMeta { videoId?: string; title?: string; description?: string; durationMs?: number }

async function extractSingleLink(kind: ReturnType<typeof detectSourceKind>, url: string, meta?: YoutubeMeta) {
  if (kind === 'youtube') {
    let info = meta;
    if (!info) {
      const res = await fetch(`/api/import/youtube/metadata?url=${encodeURIComponent(url)}`).catch(() => null);
      if (res && !res.ok) {
        const errBody = await res.json().catch(() => null);
        if (res.status === 422 || errBody?.code === 'YOUTUBE_NOT_EMBEDDABLE') {
          throw new Error(
            errBody?.error ||
              'This YouTube video cannot be embedded (disabled by the uploader). Please replace it with an embeddable video.',
          );
        }
      }
      info = res?.ok ? await res.json().catch(() => undefined) : undefined;
    }
    const extraction = await extractYoutubeClient(url, info);
    return { title: info?.title || extraction.provenance?.videoTitle || url, extraction };
  }
  if (kind === 'github') {
    const extraction = await extractGithubClient(url);
    const repo = extraction.provenance?.repoUrl?.split('/').slice(-2).join('/');
    return { title: repo ? `GitHub: ${repo}` : 'GitHub repository', extraction };
  }
  if (kind === 'pdf') throw new Error('Download the PDF and add it with Upload.');
  const { title, ...extraction } = await extractWebClient(url);
  return { title: title || 'Web page', extraction };
}

/**
 * A long document becomes several sources instead of being cut off. Parts of a long web page drop
 * the URL input (they are retained text), so nothing re-fetches the whole page into one part.
 */
export function toCohortSources(item: Parameters<typeof toCohortSource>[0]): CohortSource[] {
  const parts = splitExtraction(item.label, item.extraction);
  if (parts.length === 1) return [toCohortSource(item)];
  return parts.map((part, index) => toCohortSource({
    id: index === 0 ? item.id : `${item.id}-part-${index + 1}`,
    label: part.label,
    extraction: part.extraction,
  }));
}

export function toCohortSource(item: { id: string; label: string; extraction: ClientSourceExtraction; url?: string; kind?: ReturnType<typeof detectSourceKind> | 'text' }): CohortSource {
  const { text, locations, provenance, checksum } = item.extraction;
  let input: CohortSource['input'];
  if (item.url && item.kind === 'youtube') {
    input = { kind: 'youtube', url: item.url, mode: 'video_observation' };
  } else if (item.url && item.kind === 'github') {
    const url = new URL(provenance?.repoUrl ?? item.url);
    const segments = url.pathname.split('/').filter(Boolean);
    input = { kind: 'github', repoUrl: url.origin + '/' + segments.slice(0, 2).join('/'), ref: provenance?.ref ?? segments[3] ?? 'main' };
  } else if (item.url) {
    input = { kind: 'web', url: item.url };
  }
  return { id: item.id, version: 1, label: item.label, text, locations, provenance, checksum: checksum ?? sha256(text), state: 'ready', ...(input ? { input } : {}) };
}

export function useComposerAttachments(options: UseComposerAttachmentsOptions = {}) {
  const {
    maxFiles = 10,
    maxLinks = 20,
    maxPdfSizeMb = INTAKE_LIMITS.pdfFileBytes / (1024 * 1024),
    maxTextSizeMb = INTAKE_LIMITS.textFileBytes / (1024 * 1024),
  } = options;

  const [files, filesRef, setFiles] = useSyncedList<FileItem>();
  const [links, linksRef, setLinks] = useSyncedList<LinkItem>();
  const [errorEntries, setErrorEntries] = useState<ComposerError[]>([]);
  const bytesById = useRef(new Map<string, number>());

  /** Errors are keyed by item so removing the item also removes its message. */
  const addError = useCallback(
    (msg: string, id: string | null = null) =>
      setErrorEntries((prev) => [...prev.filter((e) => !id || e.id !== id).slice(-4), { id, message: msg }]),
    [],
  );
  const dropErrorsFor = useCallback((id: string) => setErrorEntries((prev) => prev.filter((e) => e.id !== id)), []);
  const dismissErrors = useCallback(() => setErrorEntries([]), []);
  const usedBytes = () => [...bytesById.current.values()].reduce((a, b) => a + b, 0);

  /** Records extracted size against the shared budget; throws when the budget would be exceeded. */
  const reserveBytes = (id: string, extraction: ClientSourceExtraction) => {
    const size = byteLengthUtf8(extraction.text);
    if (usedBytes() + size > MAX_TOTAL_TEXT_BYTES) {
      throw new Error(`There’s no room left: attachments can hold about ${BUDGET_LABEL} of text in total. Remove something to make space.`);
    }
    bytesById.current.set(id, size);
  };

  type Status = 'idle' | 'extracting' | 'ready' | 'error';
  const run = <T extends { id: string; status: Status; error?: string }>(
    set: Dispatch<SetStateAction<(T & { extraction?: ClientSourceExtraction })[]>>,
    id: string,
    label: string,
    work: () => Promise<{ extraction: ClientSourceExtraction } & Partial<T>>,
  ) =>
    limit(async () => {
      try {
        const result = await work();
        reserveBytes(id, result.extraction);
        patch(set, id, { ...result, status: 'ready' } as Partial<T & { extraction?: ClientSourceExtraction }>);
      } catch (err) {
        patch(set, id, { status: 'error', error: messageOf(err) } as Partial<T & { extraction?: ClientSourceExtraction }>);
        addError(`${shortLabel(label)}: ${messageOf(err)}`, id);
      }
    });

  const removeFile = useCallback((id: string) => {
    bytesById.current.delete(id);
    setFiles((prev) => prev.filter((f) => f.id !== id));
    dropErrorsFor(id);
  }, [setFiles, dropErrorsFor]);

  const removeLink = useCallback((id: string) => {
    bytesById.current.delete(id);
    setLinks((prev) => prev.filter((l) => l.id !== id));
    dropErrorsFor(id);
  }, [setLinks, dropErrorsFor]);

  const clearAll = useCallback(() => {
    bytesById.current.clear();
    setFiles([]);
    setLinks([]);
    setErrorEntries([]);
  }, [setFiles, setLinks]);

  /** Pasted text (e.g. a teacher's notes) becomes a ready text attachment. */
  const addText = useCallback((rawText: string, rawLabel?: string): boolean => {
    const text = rawText.trim();
    if (!text) return false;
    if (text.length > INTAKE_LIMITS.pastedTextChars) {
      addError(`That text is too long to paste (up to ${INTAKE_LIMITS.pastedTextChars.toLocaleString('en-US')} characters). Try a shorter part.`);
      return false;
    }
    if (filesRef.current.length >= maxFiles) {
      addError(`You can attach up to ${maxFiles} files or notes. Remove one to add more.`);
      return false;
    }
    const id = crypto.randomUUID();
    const pastedCount = filesRef.current.filter((f) => f.name.startsWith('Pasted notes')).length;
    const label = (rawLabel?.trim() || (pastedCount ? `Pasted notes ${pastedCount + 1}` : 'Pasted notes')).slice(0, 300);
    const checksum = sha256(text);
    const extraction: ClientSourceExtraction = {
      text,
      checksum,
      locations: [{ start: 0, end: text.length }],
      provenance: { parserVersion: 'text-client-v1', rawChecksum: checksum, scope: 'full_text_response' as const },
    };
    try {
      reserveBytes(id, extraction);
    } catch (err) {
      addError(messageOf(err));
      return false;
    }
    setFiles((prev) => [...prev, { id, name: label, size: byteLengthUtf8(text), type: 'text/plain', status: 'ready', extraction }]);
    return true;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reserveBytes closes over a ref
  }, [maxFiles, addError]);

  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const slots = maxFiles - filesRef.current.length;
    if (slots <= 0) return addError(`You can attach up to ${maxFiles} files. Remove one to add more.`);
    const all = Array.from(fileList);
    if (all.length > slots) addError(`Only the first ${slots} file${slots === 1 ? ' was' : 's were'} added (up to ${maxFiles} in total).`);

    for (const file of all.slice(0, slots)) {
      const pdf = isPdfFile(file);
      const limitBytes = (pdf ? maxPdfSizeMb : maxTextSizeMb) * 1024 * 1024;
      // Checked before reading, so a huge file never freezes the tab.
      if (file.size > limitBytes) {
        addError(`“${shortLabel(file.name)}” is larger than ${formatBytes(limitBytes)}. Try a smaller file, or paste just the part you need.`);
        continue;
      }
      if (!pdf && file.size > MAX_TOTAL_TEXT_BYTES - usedBytes()) {
        addError(`“${shortLabel(file.name)}” won’t fit: attachments can hold about ${BUDGET_LABEL} of text in total. Remove something to make space.`);
        continue;
      }
      const id = crypto.randomUUID();
      setFiles((prev) => [...prev, { id, name: file.name, size: file.size, type: pdf ? 'application/pdf' : file.type || 'text/plain', status: 'extracting' }]);

      void run<ComposerFileItem>(setFiles, id, file.name, async () => {
        if (pdf) {
          const { thumbnailUrl, text, locations, checksum, provenance } = await extractPdfClient(file);
          return { thumbnailUrl, extraction: { text, locations, checksum, provenance } };
        }
        const text = (await file.text()).trim();
        if (!text) throw new Error('This file is empty.');
        const checksum = sha256(text);
        return {
          extraction: {
            text,
            checksum,
            locations: [{ start: 0, end: text.length }],
            provenance: { parserVersion: 'text-client-v1', rawChecksum: checksum, scope: 'full_text_response' as const },
          },
        };
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- run/addError are stable closures over refs and setters
  }, [maxFiles, maxPdfSizeMb, maxTextSizeMb, addError]);

  const addLink = useCallback(async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    if (linksRef.current.some((l) => l.url === url)) return;
    if (linksRef.current.length >= maxLinks) return addError(`You can add up to ${maxLinks} links. Remove one to add more.`);

    const kind = detectSourceKind(url);
    const id = crypto.randomUUID();
    setLinks((prev) => [...prev, { id, url, kind, status: 'extracting' }]);

    const extract = (itemId: string, itemUrl: string, meta?: YoutubeMeta) =>
      run<ComposerLinkItem>(setLinks, itemId, itemUrl, () => extractSingleLink(kind, itemUrl, meta));

    // A playlist expands into one card per video (metadata already includes duration + description).
    if (kind === 'youtube' && /[?&]list=/.test(url)) {
      const res = await fetch(`/api/import/youtube/metadata?url=${encodeURIComponent(url)}`).catch(() => null);
      if (res && !res.ok) {
        const errBody = await res.json().catch(() => null);
        if (res.status === 422 || errBody?.code === 'YOUTUBE_NOT_EMBEDDABLE') {
          const msg =
            errBody?.error ||
            'None of the videos in this playlist allow embedded playback on YouTube. Please choose a different playlist.';
          patch(setLinks, id, { status: 'error', error: msg });
          addError(`${shortLabel(url)}: ${msg}`, id);
          return;
        }
      }
      const data = res?.ok ? await res.json().catch(() => null) : null;
      if (data?.skippedUnembeddableCount > 0) {
        addError(`Skipped ${data.skippedUnembeddableCount} video${data.skippedUnembeddableCount === 1 ? '' : 's'} that can’t be played inside Undone.`);
      }
      if (data?.isPlaylist && Array.isArray(data.videos)) {
        const room = maxLinks - linksRef.current.length + 1; // the placeholder row is replaced below
        const videos = (data.videos as Array<YoutubeMeta & { videoId: string }>).slice(0, Math.max(room, 0));
        const rows: LinkItem[] = videos.map((v) => ({
          id: crypto.randomUUID(), kind, status: 'extracting' as const, title: v.title,
          url: `https://www.youtube.com/watch?v=${v.videoId}`,
        }));
        setLinks((prev) => [...prev.filter((l) => l.id !== id), ...rows]);
        if (data.videos.length > rows.length) addError(`Added the first ${rows.length} of ${data.videos.length} videos (up to ${maxLinks} links in total).`);
        rows.forEach((row, i) => void extract(row.id, row.url, videos[i]));
        return;
      }
    }
    void extract(id, url);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- run/addError are stable closures over refs and setters
  }, [maxLinks, addError]);

  const restoreSources = useCallback((sources: CohortSource[]) => {
    if (!sources || !sources.length) return;
    const knownIds = new Set([
      ...filesRef.current.map((item) => item.id),
      ...linksRef.current.map((item) => item.id),
    ]);
    const newFiles: FileItem[] = [];
    const newLinks: LinkItem[] = [];

    for (const s of sources) {
      if (knownIds.has(s.id)) continue;
      knownIds.add(s.id);
      const text = s.text ?? '';
      const extraction: ClientSourceExtraction = {
        text,
        locations: s.locations ?? [{ start: 0, end: text.length }],
        provenance: s.provenance,
        checksum: s.checksum ?? (text ? sha256(text) : undefined),
      };
      if (text) {
        try {
          reserveBytes(s.id, extraction);
        } catch {
          // If text storage budget is exceeded, continue restoring as metadata-only source
        }
      }

      const isPdf = s.input?.kind === 'pdf' || (s.provenance as { pageCount?: number } | undefined)?.pageCount !== undefined;
      const hasUrl = Boolean(s.input || s.provenance?.finalUrl || s.provenance?.repoUrl || s.provenance?.videoId || /^https?:\/\//i.test(s.label));
      if (isPdf || !hasUrl) {
        newFiles.push({
          id: s.id,
          name: s.label,
          size: text ? byteLengthUtf8(text) : 0,
          type: isPdf ? 'application/pdf' : 'text/plain',
          status: 'ready',
          extraction,
        });
      } else {
        const url = s.input?.kind === 'web' || s.input?.kind === 'youtube' ? s.input.url : s.input?.kind === 'github' ? s.input.repoUrl : s.provenance?.finalUrl ?? s.provenance?.repoUrl ?? (s.provenance?.videoId ? `https://www.youtube.com/watch?v=${s.provenance.videoId}` : s.label);
        newLinks.push({
          id: s.id,
          url,
          title: s.label,
          kind: detectSourceKind(url),
          status: 'ready',
          extraction,
        });
      }
    }

    if (newFiles.length) setFiles((prev) => [...prev, ...newFiles]);
    if (newLinks.length) setLinks((prev) => [...prev, ...newLinks]);
  }, [filesRef, linksRef, setFiles, setLinks]);

  const isExtracting = useMemo(
    () => files.some((f) => f.status === 'extracting') || links.some((l) => l.status === 'extracting'),
    [files, links],
  );

  const hasError = useMemo(
    () => files.some((f) => f.status === 'error') || links.some((l) => l.status === 'error'),
    [files, links],
  );

  const failed = useMemo<ComposerFailure[]>(
    () => [
      ...files.filter((f) => f.status === 'error').map((f) => ({ id: f.id, label: f.name, kind: 'file' as const })),
      ...links.filter((l) => l.status === 'error').map((l) => ({ id: l.id, label: l.title || l.url, kind: 'link' as const })),
    ],
    [files, links],
  );

  const errors = useMemo(() => errorEntries.map((e) => e.message), [errorEntries]);

  const getReadySources = useCallback((): CohortSource[] => [
    ...files.flatMap((f) => (f.status === 'ready' && f.extraction ? toCohortSources({ id: f.id, label: f.name, extraction: f.extraction }) : [])),
    ...links.flatMap((l) => (l.status === 'ready' && l.extraction ? toCohortSources({ id: l.id, label: l.title || l.url, extraction: l.extraction, url: l.url, kind: l.kind }) : [])),
  ], [files, links]);

  return { files, links, isExtracting, hasError, failed, totalCount: files.length + links.length, errors, errorEntries, dismissErrors, addFiles, addText, removeFile, addLink, removeLink, clearAll, getReadySources, restoreSources };
}



