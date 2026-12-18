import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { cohortWorkspaceSchema } from '../contracts';
import { deriveCohortTitle, deriveCohortDescription, deriveChunkVideoInterval, extractSourceConceptTopics } from '../cohort-metadata';
import { buildGeneratedLessons, splitSource, validateGeneratedLessonCoverage } from '@/src/modules/cohort-builder/server/cohort-builder/text-pipeline';
import { projectCohortToLearnerDelivery } from '../delivery';

function videoSource(texts = ['Replication copies data. Quorums overlap.', 'Leader election selects a coordinator.', 'Retries recover failures.', 'Partitions interrupt requests.', 'Recovery restores availability.']) {
  let text = '';
  const locations = texts.map((value, index) => {
    if (text) text += '\n\n';
    const start = text.length;
    text += value;
    return { start, end: text.length, startMs: index * 30_000, endMs: (index + 1) * 30_000 };
  });
  return cohortWorkspaceSchema.parse({ schemaVersion: 1, title: 'Draft Curriculum', intent: 'i want to learn distributed systems from scratch', audience: 'Engineers', dailyMinutes: 25, lessons: [],
    sources: [{ id: 'video', version: 0, label: 'Distributed systems | Replication and Consensus', text, locations, state: 'ready', checksum: null,
      input: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', mode: 'video_observation' } }] });
}

describe('cohort metadata and timestamped chunk projection', () => {
  it('cleans default titles and extracts concise concepts instead of sentence fragments', () => {
    const state = videoSource();
    expect(deriveCohortTitle(state)).toBe('Distributed Systems');
    expect(deriveCohortTitle({ ...state, title: 'My authored title' })).toBe('My authored title');
    const topics = extractSourceConceptTopics(state.sources[0]);
    expect(topics).toContain('Replication');
    expect(topics).toContain('Consensus');
    expect(topics.every(topic => topic.length <= 60 && topic.split(/\s+/).length <= 5)).toBe(true);
    expect(deriveCohortDescription(state)).not.toContain('i want to learn');
  });

  it('gives learning intent precedence over unrelated attachment titles even for long intents', () => {
    const longIntentWorkspace = cohortWorkspaceSchema.parse({
      schemaVersion: 1,
      title: 'Draft Curriculum',
      intent: 'i want to learn about VCs, investors & how things behind works in this',
      audience: '',
      dailyMinutes: 20,
      lessons: [],
      sources: [
        {
          id: 'src-unrelated',
          version: 1,
          label: 'Totally Unrelated Cat Video Compilation',
          text: '',
          checksum: null,
          state: 'ready',
          input: { kind: 'web', url: 'https://example.com/cats' },
        },
      ],
    });

    const title = deriveCohortTitle(longIntentWorkspace);
    expect(title).not.toContain('Cat Video');
    expect(title.toLowerCase()).toContain('vcs');

    const desc = deriveCohortDescription(longIntentWorkspace);
    expect(desc.toLowerCase()).toContain('vcs');
    expect(desc).toContain('referencing Totally Unrelated Cat Video Compilation');
  });

  it('groups full timed observations into minute-sized chunks, retaining the final remainder and every character', () => {
    const state = videoSource();
    const source = state.sources[0];
    const chunks = splitSource(source);
    expect(chunks).toHaveLength(3);
    expect(chunks.map(chunk => chunk.text).join('').replace(/\s/g, '')).toBe(source.text.replace(/\s/g, ''));
    for (const chunk of chunks) {
      expect(source.text.slice(chunk.start, chunk.end)).toBe(chunk.text);
      expect(chunk.checksum).toBe(createHash('sha256').update(chunk.text).digest('hex'));
    }
    expect(chunks.map((chunk, index) => deriveChunkVideoInterval(chunk, source, index, chunks.length))).toMatchObject([
      { startSeconds: 0, endSeconds: 75, overlapSeconds: 15 },
      { startSeconds: 60, endSeconds: 135, overlapSeconds: 15 },
      { startSeconds: 120, endSeconds: 150, overlapSeconds: 0 },
    ]);
    const lessons = chunks.map(chunk => ({ id: `lesson:${chunk.id}`, version: 0, title: 'Lesson', objective: 'Understand systems', sourceChunkIds: [chunk.id], pinned: false }));
    const delivery = projectCohortToLearnerDelivery({ ...state, chunks, lessons }, { workspaceId: 'workspace', workspaceRevision: 1, cohortId: 'cohort', contentHash: 'a'.repeat(64), mode: 'public_publish' });
    expect(delivery.seasons.flatMap(season => season.lessons).flatMap(lesson => lesson.chunks).map(chunk => [chunk.startSeconds, chunk.endSeconds])).toEqual([[0, 60], [60, 120], [120, 150]]);
  });

  it('preserves untimed prefix/suffix and limits oversized Unicode observations without splitting surrogate pairs', () => {
    const state = videoSource(['界'.repeat(9000) + '😀', 'Final segment.']);
    const source = state.sources[0];
    const prefix = 'Retained preface. ';
    const adjusted = { ...source, text: prefix + source.text + ' Retained ending.', locations: source.locations!.map(location => ({ ...location, start: location.start + prefix.length, end: location.end + prefix.length })) };
    const chunks = splitSource(adjusted);
    expect(chunks.map(chunk => chunk.text).join('').replace(/\s/g, '')).toBe(adjusted.text.replace(/\s/g, ''));
    expect(chunks.every(chunk => Buffer.byteLength(chunk.text) <= 24 * 1024 && !chunk.text.includes('\uFFFD'))).toBe(true);
  });

  it('does not invent five-minute playback times when video timing is absent', () => {
    const state = videoSource();
    const chunks = splitSource(state.sources[0]);
    expect(deriveChunkVideoInterval(chunks[0], { ...state.sources[0], locations: [] }, 0, chunks.length)).toMatchObject({ startSeconds: 0, endSeconds: 0, hasTiming: false });
  });

  it('fills observed timestamp gaps and still supplies real overlap between successive parts', () => {
    const state = videoSource(['Intro.', 'Main idea.']);
    const source = { ...state.sources[0], locations: [
      { start: 0, end: 6, startMs: 0, endMs: 4_000 },
      { start: 8, end: 18, startMs: 11_000, endMs: 20_000 },
    ], provenance: { parserVersion: 'test', rawChecksum: 'a'.repeat(64), scope: 'video_observation' as const, videoDurationMs: 30_000 } };
    const chunks = [
      { id: 'one', sourceId: source.id, sourceVersion: 0, start: 0, end: 6, text: 'Intro.', checksum: createHash('sha256').update('Intro.').digest('hex') },
      { id: 'two', sourceId: source.id, sourceVersion: 0, start: 8, end: 18, text: 'Main idea.', checksum: createHash('sha256').update('Main idea.').digest('hex') },
    ];
    const intervals = chunks.map((chunk, index) => deriveChunkVideoInterval(chunk, source, index, chunks.length, 15, chunks));
    expect(intervals.map(item => [item.startSeconds, item.endSeconds])).toEqual([[0, 26], [11, 30]]);
    expect(intervals[0].endSeconds - intervals[1].startSeconds).toBe(15);
  });

  it('publishes one video lesson with ordered parts and its full source duration', () => {
    const state = videoSource();
    const source = { ...state.sources[0], provenance: { parserVersion: 'test', rawChecksum: 'b'.repeat(64), scope: 'video_observation' as const, videoTitle: 'Math for Everyone', videoDurationMs: 180_000 } };
    const chunks = splitSource(source);
    const lessons = buildGeneratedLessons({ ...state, sources: [source], chunks });
    expect(lessons).toHaveLength(1);
    expect(lessons[0]).toMatchObject({ title: 'Math for Everyone', sourceChunkIds: chunks.map(chunk => chunk.id) });
    const delivery = projectCohortToLearnerDelivery({ ...state, sources: [source], chunks, lessons }, { workspaceId: 'workspace', workspaceRevision: 1, cohortId: 'cohort', contentHash: 'a'.repeat(64), mode: 'public_publish' });
    const published = delivery.seasons[0].lessons[0];
    expect(published.durationSeconds).toBe(180);
    expect(published.chunks.map(chunk => chunk.title)).toEqual(['Part 1', 'Part 2', 'Part 3']);
    expect(published.chunks.map(chunk => [chunk.startSeconds, chunk.endSeconds])).toEqual([[0, 75], [60, 135], [120, 180]]);
  });

  const deliver = (state: ReturnType<typeof videoSource>) =>
    projectCohortToLearnerDelivery(state, { workspaceId: 'workspace', workspaceRevision: 1, cohortId: 'cohort', contentHash: 'a'.repeat(64), mode: 'public_publish' })
      .seasons.flatMap(season => season.lessons);

  function expectTiledMoments(lessons: ReturnType<typeof deliver>, videoSeconds: number) {
    expect(lessons.length).toBeGreaterThan(1);
    for (const lesson of lessons) {
      expect(lesson.durationSeconds).toBeGreaterThanOrEqual(60);
      expect(lesson.durationSeconds).toBeLessThanOrEqual(240);
    }
    const ranges = lessons.map(lesson => [lesson.chunks[0].startSeconds!, lesson.chunks.at(-1)!.endSeconds!]);
    expect(ranges[0][0]).toBe(0);
    expect(ranges.at(-1)![1]).toBe(videoSeconds);
    ranges.slice(1).forEach(([start], index) => expect(start).toBe(ranges[index][1]));
  }

  it('turns a 25-minute transcript into tiled 60-240 s moments that each play their own segment', () => {
    const texts = Array.from({ length: 50 }, (_, index) => `Topic ${index} explains step ${index} of consensus in detail.`);
    const base = videoSource(texts);
    const source = { ...base.sources[0], provenance: { parserVersion: 'test', rawChecksum: 'c'.repeat(64), scope: 'video_observation' as const, videoTitle: 'Consensus Deep Dive', videoDurationMs: 1_500_000 } };
    const chunks = splitSource(source);
    const lessons = buildGeneratedLessons({ ...base, sources: [source], chunks });
    expect(validateGeneratedLessonCoverage(lessons, chunks)).toBe(true);
    expect(lessons[0].title).toBe('Topic 0 explains step 0 of consensus in detail');
    expect(new Set(lessons.map(lesson => lesson.id)).size).toBe(lessons.length);
    expectTiledMoments(deliver({ ...base, sources: [source], chunks, lessons }), 1500);
  });

  it('cuts a single whole-video observation into timed moments at sentence ends', () => {
    const text = Array.from({ length: 40 }, (_, index) => `Sentence ${index} describes the walkthrough.`).join(' ');
    const base = videoSource();
    const source = { ...base.sources[0], text, locations: [{ start: 0, end: text.length, startMs: 0, endMs: 1_200_000 }],
      provenance: { parserVersion: 'test', rawChecksum: 'd'.repeat(64), scope: 'video_observation' as const, videoTitle: 'Walkthrough', videoDurationMs: 1_200_000 } };
    const chunks = splitSource(source);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every(chunk => /\.$/.test(chunk.text))).toBe(true);
    const lessons = buildGeneratedLessons({ ...base, sources: [source], chunks });
    expect(validateGeneratedLessonCoverage(lessons, chunks)).toBe(true);
    expectTiledMoments(deliver({ ...base, sources: [source], chunks, lessons }), 1200);
  });
});
