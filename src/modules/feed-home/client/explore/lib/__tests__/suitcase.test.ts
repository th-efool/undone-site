import { describe, expect, it } from 'vitest';
import type { ExploreCohort } from '@/src/modules/feed-home/shared/explore/contracts';
import type { Trip } from '@/src/modules/feed-home/shared/explore/suitcase';
import { toMapCohorts } from '../catalog';
import { firstSpot, monthLabel, toSpots } from '../suitcase';

const cohort = (id: string, topic: string): ExploreCohort => ({
  id, title: id, subtitle: null, blurb: null, cover: null, difficulty: 'BEGINNER', primaryTopic: topic, categories: [topic], tags: [],
  creator: null, learners: 1, faces: [], youtube: false, video: null, lessons: 1, minutes: 10, publishedAt: '2026-12-10T00:00:00.000Z',
});
const trip = (cohortId: string, topic: string, done: number, total: number, finishedAt: string | null = null): Trip =>
  ({ cohortId, title: cohortId, primaryTopic: topic, categories: [topic], tags: [], done, total, finishedAt });
const cohorts = toMapCohorts([cohort('robots', 'AI'), cohort('algebra', 'Maths'), cohort('calculus', 'Maths')]);
const at = (spots: ReturnType<typeof toSpots>, id: string) => spots.find((spot) => spot.topic.id === id)!;

describe('suitcase', () => {
  it('has one spot for every place, and none is earned to begin with', () => {
    const spots = toSpots(cohorts, []);
    expect(spots).toHaveLength(22);
    expect(spots.some((spot) => spot.earned || spot.current)).toBe(false);
    expect(at(spots, 'maths').cohorts.map((c) => c.id)).toEqual(['algebra', 'calculus']);
    expect(firstSpot(spots, cohorts).topic.id).toBe('ai');
  });

  it('gives a label for a finished cohort only, dated by the first one', () => {
    const spots = toSpots(cohorts, [
      trip('calculus', 'Maths', 5, 5, '2026-12-01T00:00:00Z'), trip('algebra', 'Maths', 4, 4, '2026-09-01T00:00:00Z'), trip('robots', 'AI', 9, 10),
    ]);
    expect(at(spots, 'maths').earned?.cohortId).toBe('algebra');
    expect(at(spots, 'ai').earned).toBeNull();
    expect(at(spots, 'ai').current?.cohortId).toBe('robots');
  });

  it('counts a cohort that is not in the public list, such as one of your own', () => {
    expect(at(toSpots(cohorts, [trip('mine', 'Baking', 2, 2, '2026-12-01T00:00:00Z')]), 'food').earned?.cohortId).toBe('mine');
  });

  it('opens on the label closest to done and puts that cohort first', () => {
    const spots = toSpots(cohorts, [trip('robots', 'AI', 1, 10), trip('calculus', 'Maths', 3, 5)]);
    const spot = firstSpot(spots, cohorts);
    expect(spot.topic.id).toBe('maths');
    expect(spot.cohorts.map((c) => c.id)).toEqual(['calculus', 'algebra']);
  });

  it('prints months the same everywhere', () => expect(monthLabel('2026-12-31T23:30:00Z')).toBe('Dec 2026'));
});
