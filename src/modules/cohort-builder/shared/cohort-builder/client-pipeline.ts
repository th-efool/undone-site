/**
 * Shared Deterministic Pipeline for Cohort Building.
 * Isomorphic: Runs identically on the user's device (browser / Web Worker)
 * and in Vercel Serverless Lambdas with zero Node.js built-ins.
 */

import { sha256 } from './hash';
import type { CohortWorkspace, CohortChunk, CohortLesson } from './contracts';
import { deriveChunkVideoInterval, extractSourceConceptTopics } from './cohort-metadata';
import { computeSourceEvidenceFingerprint } from './creation-state';
import {
  projectAcceptedBuildCompletion,
  projectAcceptedLessons,
  validateAcceptedLessonCoverage,
} from './creation-machine';

export const MAX_UNIT_BYTES = 24 * 1024;
export const MIN_VIDEO_CHUNK_MS = 60_000; // 1 minute target for video chunks
/**
 * Text evidence is packed into paragraph-aligned units of 4-8 KB (a chunk closes at a paragraph break once
 * it holds half the target). Worst case: 3 MB / 4 KB + 100 sources ~= 870 chunks, under MAX_PIPELINE_CHUNKS.
 */
export const TARGET_CHUNK_BYTES = 8 * 1024;
/** Long videos widen their time window so a 4-hour transcript stays at ~60 chunks. */
export const MAX_VIDEO_CHUNKS_PER_SOURCE = 60;
/** Whole-cohort evidence ceiling (schema allows 2,000; intake limits keep real cohorts far below this). */
export const MAX_PIPELINE_CHUNKS = 1_000;
/** Reading speed used to size a text lesson to the learner's daily minutes. */
export const READING_WORDS_PER_MINUTE = 200;
/** A video moment plays 60-240 s of its source; a segment closes once it holds the target. */
export const MIN_VIDEO_MOMENT_SECONDS = 60;
export const TARGET_VIDEO_MOMENT_SECONDS = 180;
export const MAX_VIDEO_MOMENT_SECONDS = 240;

/**
 * Computes UTF-8 byte length isomorphically without Node's `Buffer.byteLength`.
 */
export function byteLengthUtf8(str: string): number {
  return new TextEncoder().encode(str).byteLength;
}

/**
 * Fingerprints source contents and versions.
 * Matches `text-pipeline.ts` output exactly.
 */
export function sourceFingerprint(state: Pick<CohortWorkspace, 'sources'>): string {
  return computeSourceEvidenceFingerprint(state);
}

function pushBoundedTextChunks(
  chunks: CohortChunk[],
  source: CohortWorkspace['sources'][number],
  fullText: string,
  spanStart: number,
  spanEnd: number
): void {
  const raw = fullText.slice(spanStart, spanEnd);
  const leading = raw.length - raw.trimStart().length;
  const value = raw.trim();
  if (!value) return;
  const start = spanStart + leading;
  for (let offset = 0; offset < value.length;) {
    let end = offset;
    let bytes = 0;
    for (const codePoint of value.slice(offset)) {
      const nextBytes = byteLengthUtf8(codePoint);
      if (end > offset && bytes + nextBytes > MAX_UNIT_BYTES) break;
      end += codePoint.length;
      bytes += nextBytes;
    }
    const text = value.slice(offset, end);
    const anchor = start + offset;
    chunks.push({
      id: `${source.id}:v${source.version}:${anchor}`,
      sourceId: source.id,
      sourceVersion: source.version,
      start: anchor,
      end: anchor + text.length,
      text,
      checksum: sha256(text),
    });
    offset = end;
  }
}

/**
 * A timed span longer than a video moment (one long observation, or a wide window) is cut at
 * sentence ends into ~TARGET_VIDEO_MOMENT_SECONDS pieces by text share; playback times are then
 * interpolated inside the observation by deriveChunkVideoInterval. Text that has no sentence
 * break near a cut stays whole.
 */
function pushTimedSpan(
  chunks: CohortChunk[],
  source: CohortWorkspace['sources'][number],
  spanStart: number,
  spanEnd: number,
  durationMs: number
): void {
  const pieces = durationMs > MAX_VIDEO_MOMENT_SECONDS * 1000 ? Math.ceil(durationMs / (TARGET_VIDEO_MOMENT_SECONDS * 1000)) : 1;
  const ends = [...source.text.slice(spanStart, spanEnd).matchAll(/[.!?]+(?=\s)/g)].map(match => spanStart + (match.index ?? 0) + match[0].length);
  let cursor = spanStart;
  for (let piece = 1; piece < pieces; piece++) {
    const ideal = spanStart + ((spanEnd - spanStart) * piece) / pieces;
    const cut = ends.filter(end => end > cursor).reduce<number | undefined>((best, end) => best === undefined || Math.abs(end - ideal) < Math.abs(best - ideal) ? end : best, undefined);
    if (cut === undefined || cut >= spanEnd) break;
    pushBoundedTextChunks(chunks, source, source.text, cursor, cut);
    cursor = cut;
  }
  pushBoundedTextChunks(chunks, source, source.text, cursor, spanEnd);
}

/**
 * Splits a source into bounded chunks adhering to 100% text coverage.
 * For videos, merges timed observations into windows of >= 60 seconds (wider for long videos).
 * For text, packs whole sentences into ~TARGET_CHUNK_BYTES units, preferring paragraph breaks.
 * Depends only on the source itself, so per-source server jobs and the browser build agree.
 */
export function splitSource(source: CohortWorkspace['sources'][number]): CohortChunk[] {
  const chunks: CohortChunk[] = [];
  const timedLocations = (source.locations ?? []).filter(
    loc => loc.startMs !== undefined && loc.endMs !== undefined && loc.end > loc.start
  );

  if (timedLocations.length > 0) {
    const sorted = [...timedLocations].sort((a, b) => a.start - b.start);
    const totalMs = Math.max(...sorted.map(loc => loc.endMs!)) - sorted[0].startMs!;
    const windowMs = Math.max(MIN_VIDEO_CHUNK_MS, Math.ceil(totalMs / MAX_VIDEO_CHUNKS_PER_SOURCE));
    let groupStartChar = 0;
    let groupStartMs = sorted[0].startMs!;
    let groupEndMs = sorted[0].endMs!;

    for (let i = 1; i < sorted.length; i++) {
      const loc = sorted[i];
      const currentDurationMs = groupEndMs - groupStartMs;
      const combinedBytes = byteLengthUtf8(source.text.slice(groupStartChar, loc.end));

      if (currentDurationMs < windowMs && combinedBytes <= MAX_UNIT_BYTES) {
        groupEndMs = Math.max(groupEndMs, loc.endMs!);
      } else {
        pushTimedSpan(chunks, source, groupStartChar, loc.start, groupEndMs - groupStartMs);
        groupStartChar = loc.start;
        groupStartMs = loc.startMs!;
        groupEndMs = loc.endMs!;
      }
    }
    pushTimedSpan(chunks, source, groupStartChar, source.text.length, groupEndMs - groupStartMs);
    validateCoverage(source.text, chunks);
    return chunks;
  }

  let groupStart = -1;
  let groupEnd = 0;
  let groupBytes = 0;
  const flush = () => {
    if (groupStart >= 0) pushBoundedTextChunks(chunks, source, source.text, groupStart, groupEnd);
    groupStart = -1;
    groupBytes = 0;
  };
  for (const match of source.text.matchAll(/[^.!?\n]*(?:[.!?]+|(?=\n)|$)/g)) {
    const raw = match[0];
    if (!raw.trim()) continue;
    const spanStart = match.index ?? 0;
    const spanBytes = byteLengthUtf8(raw);
    if (groupStart >= 0) {
      const paragraphBreak = source.text.slice(groupEnd, spanStart).includes('\n');
      const full = groupBytes + spanBytes > TARGET_CHUNK_BYTES;
      if (full || (paragraphBreak && groupBytes >= TARGET_CHUNK_BYTES / 2)) flush();
    }
    if (groupStart < 0) groupStart = spanStart;
    groupEnd = spanStart + raw.length;
    groupBytes += spanBytes;
  }
  flush();
  validateCoverage(source.text, chunks);
  return chunks;
}

export function validateCoverage(text: string, chunks: CohortChunk[]): void {
  let coveredUntil = 0;
  for (const chunk of chunks) {
    if (chunk.start < coveredUntil || byteLengthUtf8(chunk.text) > MAX_UNIT_BYTES) {
      throw new Error('INVALID_SELECTED_UNIT');
    }
    for (let index = coveredUntil; index < chunk.start; index += 1) {
      if (!/\s/u.test(text[index])) throw new Error('INCOMPLETE_SOURCE_COVERAGE');
    }
    coveredUntil = chunk.end;
  }
  for (let index = coveredUntil; index < text.length; index += 1) {
    if (!/\s/u.test(text[index])) throw new Error('INCOMPLETE_SOURCE_COVERAGE');
  }
}

export function validateChunk(state: CohortWorkspace, chunk: CohortChunk): void {
  const source = state.sources.find(item => item.id === chunk.sourceId && item.version === chunk.sourceVersion);
  if (!source || chunk.end > source.text.length || chunk.start >= chunk.end) {
    throw new Error('FOREIGN_OR_STALE_SOURCE_ANCHOR');
  }
  if (source.text.slice(chunk.start, chunk.end) !== chunk.text || sha256(chunk.text) !== chunk.checksum) {
    throw new Error('FABRICATED_SOURCE_ANCHOR');
  }
}

function isVideoSource(source: CohortWorkspace['sources'][number] | undefined): boolean {
  return source?.input?.kind === 'youtube'
    || Boolean(source?.provenance?.videoId)
    || Boolean(source?.locations?.some(location => location.startMs !== undefined && location.endMs !== undefined));
}

function lessonCopy(state: CohortWorkspace, chunk: CohortChunk, index: number) {
  const source = state.sources.find(item => item.id === chunk.sourceId);
  const cleanChunk = chunk.text.replace(/^[#*\-•\s\d.)]+/, '').replace(/[\r\n\t]+/g, ' ').trim();
  const firstSentence = cleanChunk.split(/(?<=[.!?])\s+/)[0]?.trim() || cleanChunk;
  const coreTitle = firstSentence.length > 68 ? `${firstSentence.slice(0, 65).replace(/\s+\S*$/, '')}...` : firstSentence;
  const title = coreTitle
    ? (source?.label && state.sources.length > 1 && !coreTitle.toLowerCase().includes(source.label.toLowerCase()) ? `${source.label}: ${coreTitle}` : coreTitle)
    : (source?.label ? `${source.label} (Part ${index + 1})` : `Part ${index + 1}: Key Concept`);
  return { cleanChunk, title };
}

const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Opening words of a transcript segment, cut at a word boundary; "Part n" when the text has none. */
function videoMomentTitle(text: string, index: number): string {
  const sentence = text.split(/(?<=[.!?])\s+/)[0]?.replace(/[.!?,;:\s]+$/, '').trim() ?? '';
  const words = sentence.split(/\s+/).filter(Boolean);
  if (words.length < 2) return `Part ${index + 1}`;
  const phrase = words.slice(0, 9).join(' ');
  return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}${words.length > 9 ? '...' : ''}`;
}

export type VideoSegment = { chunks: CohortChunk[]; startSeconds: number; endSeconds: number };

/**
 * Groups a video's ordered chunks into playable moments of MIN..MAX_VIDEO_MOMENT_SECONDS.
 * A chunk's span is deriveChunkVideoInterval's playback plan without overlap (its start to the
 * next chunk's start), so segments tile the video. Untimed video stays one segment.
 */
export function groupVideoChunksIntoSegments(chunks: CohortChunk[], source: CohortWorkspace['sources'][number]): VideoSegment[] {
  const ordered = [...chunks].sort((a, b) => a.start - b.start);
  const intervals = ordered.map((chunk, index) => deriveChunkVideoInterval(chunk, source, index, ordered.length, 0, ordered));
  if (intervals.some(interval => !interval.hasTiming)) {
    return [{ chunks: ordered, startSeconds: 0, endSeconds: Math.max(0, ...intervals.map(interval => interval.endSeconds)) }];
  }
  const segments: VideoSegment[] = [];
  let current: VideoSegment | null = null;
  for (const [index, chunk] of ordered.entries()) {
    const { startSeconds, endSeconds } = intervals[index];
    if (current) {
      const span = current.endSeconds - current.startSeconds;
      if (span >= TARGET_VIDEO_MOMENT_SECONDS || endSeconds - current.startSeconds > MAX_VIDEO_MOMENT_SECONDS) {
        segments.push(current);
        current = null;
      }
    }
    current ??= { chunks: [], startSeconds, endSeconds };
    current.chunks.push(chunk);
    current.endSeconds = Math.max(current.endSeconds, endSeconds);
  }
  if (current) segments.push(current);
  // A short tail joins the previous moment rather than standing alone.
  const tail = segments.at(-1)!;
  if (segments.length > 1 && tail.endSeconds - tail.startSeconds < MIN_VIDEO_MOMENT_SECONDS) {
    const previous = segments[segments.length - 2];
    previous.chunks.push(...tail.chunks);
    previous.endSeconds = tail.endSeconds;
    segments.pop();
  }
  return segments;
}

/** Timed video becomes 60-240 s moments, one lesson per segment; untimed video stays one lesson. */
export function buildGeneratedLessons(state: CohortWorkspace): CohortLesson[] {
  const lessons: CohortLesson[] = [];
  for (const source of state.sources) {
    const chunks = state.chunks.filter(chunk => chunk.sourceId === source.id && chunk.sourceVersion === source.version);
    if (!chunks.length) continue;
    if (isVideoSource(source)) {
      const videoTitle = source.provenance?.videoTitle || source.label;
      const segments = groupVideoChunksIntoSegments(chunks, source);
      segments.forEach((segment, index) => {
        const first = lessonCopy(state, segment.chunks[0], index).cleanChunk;
        const whole = segments.length === 1;
        lessons.push({
          id: whole ? `grounded:video:${source.id}:v${source.version}` : `grounded:video:${segment.chunks[0].id}`,
          version: 0,
          title: (whole ? videoTitle : videoMomentTitle(first, index)).slice(0, 300),
          objective: whole
            ? `For ${state.audience.slice(0, 80)}, use this complete video toward ${state.intent.slice(0, 100)} in a ${state.dailyMinutes}-minute study session: ${first.slice(0, 120)}`
            : `For ${state.audience.slice(0, 80)}, watch ${formatClock(segment.startSeconds)}-${formatClock(segment.endSeconds)} of "${videoTitle.slice(0, 120)}" toward ${state.intent.slice(0, 100)}: ${first.slice(0, 120)}`,
          sourceChunkIds: segment.chunks.map(chunk => chunk.id),
          pinned: false,
        });
      });
      continue;
    }
    const groups = groupChunksIntoLessons(chunks, state.dailyMinutes);
    const headings = [...source.text.matchAll(/^#{1,6}[ \t]+(.+)$/gm)].map(match => ({ at: match.index ?? 0, title: match[1].trim() }));
    groups.forEach((group, index) => {
      const { cleanChunk, title } = lessonCopy(state, group[0], index);
      const start = group[0].start;
      const end = group[group.length - 1].end;
      const opening = headings.find(heading => heading.at >= start && heading.at < Math.min(end, start + 200));
      const previous = headings.filter(heading => heading.at < start).at(-1);
      // Before the first heading is the source's own introduction: name it after the source.
      const section = opening?.title ?? (previous ? `${previous.title} (continued)` : headings.length > 0 ? `${source.label}: Introduction` : null);
      const partTitle = groups.length === 1 ? source.label : section ?? leadingHeading(group[0].text) ?? title;
      lessons.push({
        id: `grounded:${group[0].id}`,
        version: 0,
        title: partTitle.slice(0, 300),
        objective: `For ${state.audience.slice(0, 80)}, apply this evidence toward ${state.intent.slice(0, 100)} in a ${state.dailyMinutes}-minute study session: ${cleanChunk.slice(0, 120)}`,
        sourceChunkIds: group.map(chunk => chunk.id),
        pinned: false,
      });
    });
  }
  return lessons;
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Consecutive chunks become one lesson until it holds about a session's reading (60% of daily minutes). */
export function groupChunksIntoLessons(chunks: CohortChunk[], dailyMinutes: number): CohortChunk[][] {
  const budget = Math.max(150, Math.round(dailyMinutes * READING_WORDS_PER_MINUTE * 0.6));
  const groups: CohortChunk[][] = [];
  let current: CohortChunk[] = [];
  let words = 0;
  for (const chunk of chunks) {
    const next = wordCount(chunk.text);
    if (current.length > 0 && (words + next > budget || current.length >= 200)) {
      groups.push(current);
      current = [];
      words = 0;
    }
    current.push(chunk);
    words += next;
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

/** A short first line without closing punctuation (a section heading in articles and PDFs). */
function leadingHeading(text: string): string | null {
  const line = text.trim().split('\n')[0]?.replace(/^[#*\-•\s]+/, '').trim() ?? '';
  return line.length >= 3 && line.length <= 90 && !/[.!?,;:]$/.test(line) && line !== text.trim() ? line : null;
}

/** Generated lessons must cite every retained chunk exactly once, in source order. */
export function validateGeneratedLessonCoverage(lessons: CohortLesson[], chunks: CohortChunk[]): boolean {
  return validateAcceptedLessonCoverage(lessons, chunks);
}

/**
 * Checks whether a workspace's sources are all pre-extracted and eligible for
 * synchronous, instant on-device curriculum assembly (<15ms).
 */
export function canRunDeterministicPipeline(state: CohortWorkspace): boolean {
  if (!state.sources || state.sources.length === 0) return false;
  return state.sources.every(source =>
    Boolean(source.text && source.text.trim().length > 0 && Array.isArray(source.locations))
  );
}

/**
 * Merges generated lessons with existing authored lessons.
 */
export function projectGeneratedLessons(
  existing: CohortLesson[],
  generated: CohortLesson[],
  validChunkIds: ReadonlySet<string>
): CohortLesson[] {
  return projectAcceptedLessons(existing, generated, validChunkIds);
}

/**
 * Runs all 4 deterministic stages (understanding -> chunking -> analysis -> assembly)
 * synchronously in <15ms over already-extracted sources.
 *
 * Produces a fully valid, ready-to-review CohortWorkspace without triggering
 * multi-step server background DB jobs.
 */
export function runDeterministicPipeline(state: CohortWorkspace): CohortWorkspace {
  if (!canRunDeterministicPipeline(state)) {
    throw new Error('SOURCES_NOT_EXTRACTED_FOR_DETERMINISTIC_PIPELINE');
  }

  const working = structuredClone(state);

  // 1. Acquisition & Checksums
  const acceptedSources = working.sources.map(source => ({
    id: source.id,
    version: source.version,
    checksum: sha256(source.text),
  }));

  // 2. Understanding
  const understanding = working.sources.map(source => {
    const existing = working.understanding?.find(
      item => item.sourceId === source.id && item.sourceVersion === source.version
    );
    return (
      existing ?? {
        sourceId: source.id,
        sourceVersion: source.version,
        topics: extractSourceConceptTopics(source),
      }
    );
  });

  // 3. Chunking
  const allChunks: CohortChunk[] = working.sources.flatMap(splitSource);
  if (allChunks.length > MAX_PIPELINE_CHUNKS) throw new Error('TOO_MANY_CHUNKS');
  allChunks.forEach(chunk => validateChunk(working, chunk));
  for (const source of working.sources) {
    validateCoverage(source.text, allChunks.filter(chunk => chunk.sourceId === source.id));
  }
  working.chunks = allChunks;

  // 4. Analysis
  const analyses = allChunks.map(chunk => {
    const existing = working.analyses?.find(item => item.chunkId === chunk.id);
    return (
      existing ?? {
        chunkId: chunk.id,
        summary: chunk.text.slice(0, 300),
        question: `How would you apply this passage: ${chunk.text.slice(0, 160)}?`,
      }
    );
  });
  working.analyses = analyses;

  // 5. Lesson Assembly & Unified Completion Projection
  const generatedLessons = buildGeneratedLessons(working);
  return projectAcceptedBuildCompletion(state, {
    sources: acceptedSources,
    understanding,
    chunks: allChunks,
    analyses,
    generatedLessons,
    generation: (state.processing?.generation ?? 0) + 1,
    driver: 'durable',
    forceReadyJourneyStep: true,
  });
}
