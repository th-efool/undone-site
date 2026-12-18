import { sha256 } from './hash';
import type { ClientSourceExtraction } from './contracts';

/** One source holds at most 200,000 bytes and 1,000 locations; parts stay safely under both. */
export const SOURCE_PART_BYTES = 180_000;
export const SOURCE_PART_LOCATIONS = 900;
/** Provenance `pageCount` is capped at 200 per source. */
export const SOURCE_PART_PAGES = 200;

export interface ExtractionPart { label: string; extraction: ClientSourceExtraction }

const encoder = new TextEncoder();
const bytesOf = (text: string) => encoder.encode(text).byteLength;

/** Largest end (<= text.length) such that text[start, end) fits in maxBytes. */
function byteLimitedEnd(text: string, start: number, maxBytes: number): number {
  let end = Math.min(text.length, start + maxBytes);
  while (end > start && bytesOf(text.slice(start, end)) > maxBytes) {
    end = start + Math.floor((end - start) * 0.9);
  }
  return end;
}

/** Prefer a paragraph break, then a line break, then a sentence end, then any space, in the last 30% of the window. */
function naturalBreak(text: string, start: number, end: number): number {
  if (end >= text.length) return text.length;
  const floor = start + Math.floor((end - start) * 0.7);
  for (const marker of ['\n\n', '\n', '. ', ' ']) {
    const at = text.lastIndexOf(marker, end - marker.length);
    if (at >= floor) return at + marker.length;
  }
  return end;
}

/**
 * Splits a long document into several sources ("Book (part 2 of 5)") instead of truncating it.
 * Timed (video) extractions are never split: a video stays one lesson. Locations are clipped and
 * rebased into each part, so evidence still points at the right page.
 */
export function splitExtraction(label: string, extraction: ClientSourceExtraction): ExtractionPart[] {
  const { text, locations } = extraction;
  const timed = locations.some(location => location.startMs !== undefined);
  const pages = new Set(locations.map(location => location.page).filter(Boolean));
  if (timed || (bytesOf(text) <= SOURCE_PART_BYTES && locations.length <= SOURCE_PART_LOCATIONS && pages.size <= SOURCE_PART_PAGES)) {
    return [{ label, extraction }];
  }

  const ranges: Array<[number, number]> = [];
  for (let start = 0; start < text.length;) {
    let end = naturalBreak(text, start, byteLimitedEnd(text, start, SOURCE_PART_BYTES));
    const inside = locations.filter(location => location.end > start && location.start < end);
    const partPages: number[] = [];
    for (const [index, location] of inside.entries()) {
      if (location.page !== undefined && !partPages.includes(location.page)) partPages.push(location.page);
      if (index >= SOURCE_PART_LOCATIONS || partPages.length > SOURCE_PART_PAGES) {
        if (location.start > start) end = location.start;
        break;
      }
    }
    if (end <= start) end = byteLimitedEnd(text, start, SOURCE_PART_BYTES);
    ranges.push([start, end]);
    start = end;
  }

  const parts = ranges.flatMap(([rawStart, rawEnd]) => {
    const raw = text.slice(rawStart, rawEnd);
    const partText = raw.trim();
    if (!partText) return [];
    const offset = rawStart + (raw.length - raw.trimStart().length);
    const partEnd = offset + partText.length;
    const clipped = locations
      .filter(location => location.end > offset && location.start < partEnd)
      .map(location => ({ ...location, start: Math.max(location.start, offset) - offset, end: Math.min(location.end, partEnd) - offset }))
      .filter(location => location.end > location.start);
    const partPages = new Set(clipped.map(location => location.page).filter(Boolean)).size;
    const checksum = sha256(partText);
    return [{
      text: partText,
      checksum,
      locations: clipped.length ? clipped : [{ start: 0, end: partText.length }],
      ...(extraction.provenance ? {
        provenance: {
          ...extraction.provenance,
          rawChecksum: checksum,
          ...(extraction.provenance.pageCount !== undefined ? { pageCount: Math.max(1, Math.min(partPages, SOURCE_PART_PAGES)) } : {}),
        },
      } : {}),
    } satisfies ClientSourceExtraction];
  });

  return parts.map((part, index) => ({
    label: parts.length === 1 ? label : `${label.slice(0, 270)} (part ${index + 1} of ${parts.length})`,
    extraction: part,
  }));
}
