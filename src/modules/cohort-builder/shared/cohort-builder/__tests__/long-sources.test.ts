import { describe, expect, it } from 'vitest';
import { cohortWorkspaceSchema, type CohortWorkspace, type ClientSourceExtraction } from '../contracts';
import { MAX_PIPELINE_CHUNKS, MAX_UNIT_BYTES, byteLengthUtf8, groupChunksIntoLessons, runDeterministicPipeline, splitSource } from '../client-pipeline';
import { SOURCE_PART_BYTES, SOURCE_PART_LOCATIONS, SOURCE_PART_PAGES, splitExtraction } from '../source-parts';
import { isBuildComplete, validateWorkspaceInvariants } from '../creation-state';
import { sha256 } from '../hash';

/** Realistic article text: headed sections of varied sentences, ~bytes long. */
function article(bytes: number, seed = 1): string {
  const words = ['quorum', 'replica', 'leader', 'consensus', 'ballot', 'commit', 'term', 'majority', 'log', 'snapshot', 'election', 'failure'];
  const out: string[] = [];
  let size = 0;
  let n = seed;
  for (let section = 1; size < bytes; section += 1) {
    const paragraph: string[] = [];
    for (let s = 0; s < 6; s += 1) {
      const sentence = Array.from({ length: 12 + (s % 5) }, () => words[(n = (n * 31 + 7) % 9973) % words.length]).join(' ');
      paragraph.push(`${sentence[0].toUpperCase()}${sentence.slice(1)}.`);
    }
    // Headings are their own block, as the web and Markdown extractors emit them.
    const text = section % 4 === 1 ? `## Section ${section}\n\n${paragraph.join(' ')}` : paragraph.join(' ');
    out.push(text);
    size += text.length + 2;
  }
  return out.join('\n\n').slice(0, bytes).trim() + '.';
}

function workspace(sources: Array<{ id: string; label: string; extraction: ClientSourceExtraction }>, dailyMinutes = 25): CohortWorkspace {
  return cohortWorkspaceSchema.parse({
    schemaVersion: 1, title: 'Long material', intent: 'Learn distributed consensus', audience: 'Engineers', dailyMinutes, lessons: [],
    sources: sources.map(({ id, label, extraction }) => ({
      id, version: 0, label, text: extraction.text, locations: extraction.locations,
      ...(extraction.provenance ? { provenance: extraction.provenance } : {}),
      checksum: sha256(extraction.text), state: 'ready',
    })),
  });
}

const textExtraction = (text: string): ClientSourceExtraction => ({ text, locations: [{ start: 0, end: text.length }] });

describe('long and many sources', () => {
  it('chunks a maximum-size (180 KB) article into a few dozen paragraph units, not one per sentence', () => {
    const text = article(SOURCE_PART_BYTES);
    const chunks = splitSource(workspace([{ id: 's', label: 'Article', extraction: textExtraction(text) }]).sources[0]);
    expect(chunks.length).toBeGreaterThan(20);
    expect(chunks.length).toBeLessThanOrEqual(Math.ceil(SOURCE_PART_BYTES / 4096) + 1);
    expect(chunks.every(chunk => byteLengthUtf8(chunk.text) <= MAX_UNIT_BYTES)).toBe(true);
  });

  it('builds a ready cohort from a ~2.9 MB document split into parts, with session-sized lessons', () => {
    const text = article(2_900_000, 7);
    const parts = splitExtraction('Big book', textExtraction(text));
    expect(parts.length).toBeGreaterThanOrEqual(16);
    expect(parts.every(part => byteLengthUtf8(part.extraction.text) <= SOURCE_PART_BYTES)).toBe(true);
    expect(parts[1].label).toBe(`Big book (part 2 of ${parts.length})`);
    // No text is lost: parts concatenate back to the document modulo whitespace at the cuts.
    expect(parts.map(part => part.extraction.text).join('').replace(/\s+/g, '')).toBe(text.replace(/\s+/g, ''));

    const ws = workspace(parts.map((part, index) => ({ id: `part-${index}`, ...part })));
    const built = runDeterministicPipeline(ws);
    expect(built.chunks.length).toBeLessThanOrEqual(MAX_PIPELINE_CHUNKS);
    expect(isBuildComplete(built)).toBe(true);
    expect(validateWorkspaceInvariants(built).violations).toEqual([]);
    expect(built.lessons.flatMap(lesson => lesson.sourceChunkIds)).toEqual(built.chunks.map(chunk => chunk.id));
    // ~430k words at 3,000 words per 25-minute lesson: on the order of 150 lessons, not thousands.
    expect(built.lessons.length).toBeGreaterThan(50);
    expect(built.lessons.length).toBeLessThan(400);
    expect(built.lessons.some(lesson => /^Section \d+$/.test(lesson.title))).toBe(true);
  });

  it('splits a 600-page PDF into parts of at most 200 pages with locations rebased to each part', () => {
    let text = '';
    const locations: ClientSourceExtraction['locations'] = [];
    for (let page = 1; page <= 600; page += 1) {
      if (text) text += '\n\n';
      const start = text.length;
      text += `Page ${page} explains quorum rule ${page}. Each majority overlaps another majority.`;
      locations.push({ start, end: text.length, page });
    }
    const extraction: ClientSourceExtraction = { text, locations, provenance: { parserVersion: 'pdfjs', rawChecksum: sha256(text), scope: 'selected_pages', pageCount: 200 } };
    const parts = splitExtraction('Manual.pdf', extraction);
    expect(parts.length).toBeGreaterThanOrEqual(3);
    for (const part of parts) {
      const pages = new Set(part.extraction.locations.map(location => location.page));
      expect(pages.size).toBeLessThanOrEqual(SOURCE_PART_PAGES);
      expect(part.extraction.locations.length).toBeLessThanOrEqual(SOURCE_PART_LOCATIONS);
      expect(part.extraction.provenance?.pageCount).toBe(pages.size);
      for (const location of part.extraction.locations) {
        expect(part.extraction.text.slice(location.start, location.end)).toMatch(new RegExp(`^Page ${location.page} explains`));
      }
    }
    expect(isBuildComplete(runDeterministicPipeline(workspace(parts.map((part, index) => ({ id: `pdf-${index}`, ...part })))))).toBe(true);
  });

  it('keeps a 4-hour video as one source with about 60 time-window chunks', () => {
    let text = '';
    const locations: ClientSourceExtraction['locations'] = [];
    // 15-second transcript segments: 960 locations (the schema allows 1,000).
    for (let second = 0; second < 4 * 3600; second += 15) {
      if (text) text += ' ';
      const start = text.length;
      text += `At ${second} seconds the speaker explains why a quorum of replicas must overlap.`;
      locations.push({ start, end: text.length, startMs: second * 1000, endMs: (second + 15) * 1000 });
    }
    const kept = locations;
    expect(splitExtraction('Talk', { text, locations: kept })).toHaveLength(1);
    const chunks = splitSource(workspace([{ id: 'v', label: 'Talk', extraction: { text, locations: kept } }]).sources[0]);
    expect(chunks.length).toBeLessThanOrEqual(61);
  });

  it('sizes text lessons to the learner\'s daily minutes', () => {
    const ws = workspace([{ id: 's', label: 'Article', extraction: textExtraction(article(120_000)) }]);
    const chunks = splitSource(ws.sources[0]);
    const short = groupChunksIntoLessons(chunks, 5);
    const long = groupChunksIntoLessons(chunks, 60);
    expect(short.length).toBeGreaterThan(long.length);
    expect(short.flat()).toEqual(chunks);
    expect(long.flat()).toEqual(chunks);
  });

  it('names a single-lesson source by its label instead of its first sentence', () => {
    const built = runDeterministicPipeline(workspace([{ id: 's', label: 'Mitosis notes', extraction: textExtraction('Prophase: chromatin condenses. Metaphase: chromosomes align.') }]));
    expect(built.lessons).toHaveLength(1);
    expect(built.lessons[0].title).toBe('Mitosis notes');
  });
});
