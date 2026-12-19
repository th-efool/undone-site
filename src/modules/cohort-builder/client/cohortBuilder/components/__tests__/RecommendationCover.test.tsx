// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { RecommendationResult } from '@/src/modules/cohort-builder/shared/cohort-creation/contracts';
import { RecommendationResults } from '../RecommendationResults';
import { RecommendationCover } from '../RecommendationCover';

afterEach(cleanup);

const sampleResult: RecommendationResult = {
  requestId: '00000000-0000-0000-0000-000000000001',
  inputRevision: 1,
  intent: {
    id: '00000000-0000-0000-0000-000000000002',
    rawQuery: 'Learn distributed systems',
    revision: 1,
    topic: { value: 'Distributed Systems', origin: 'user', acceptedRevision: 1 },
    outcomes: { value: [], origin: 'user', acceptedRevision: 1 },
    level: null,
    language: null,
    searchTerms: [],
    uncertainties: [],
  },
  items: [
    {
      cohort: {
        cohortId: 'cohort-1',
        title: 'Consensus Fundamentals',
        description: 'Learn Raft and Paxos for distributed systems.',
        coverImage: '/images/broken-cover.png',
        creatorName: 'Ada',
        difficulty: 'INTERMEDIATE',
        categories: ['Systems'],
        estimatedCompletionTime: '4 weeks',
        memberCount: 18,
        lessonCount: 6,
        visibility: 'PUBLIC',
        isPublished: true,
      },
      reason: 'Matches consensus goals',
      rank: 1,
      isBestMatch: true,
    },
  ],
  mode: 'ai',
};

describe('recommendation cover recovery', () => {
  it.each([
    null,
    'not-a-url',
    'javascript:alert(1)',
    '//foreign.example/image',
    '/\\foreign.example/image',
    'https://user:secret@example.com/image',
  ])('uses existing fallback for unsupported cover %s', src => {
    const view = render(<RecommendationCover src={src} featured />);
    expect(view.container.querySelector('img')).toBeNull();
    expect(screen.getByLabelText(src ? 'Cover image unavailable' : 'No cover image')).toBeTruthy();
  });

  it('falls back on network failure and attempts a changed valid URL without retry loops', () => {
    const view = render(<RecommendationCover src="https://images.example/first.png" featured />);
    fireEvent.error(view.container.querySelector('img')!);
    expect(screen.getByLabelText('Cover image unavailable')).toBeTruthy();
    view.rerender(<RecommendationCover src="https://images.example/second.png" featured={false} />);
    expect(view.container.querySelector('img')?.getAttribute('src')).toBe('https://images.example/second.png');
    fireEvent.error(view.container.querySelector('img')!);
    expect(view.container.querySelector('img')).toBeNull();
  });

  it('keeps dynamic card content and join/create actions usable after a broken image', () => {
    const onCreateOwn = vi.fn();
    const view = render(<RecommendationResults result={sampleResult} onCreateOwn={onCreateOwn} />);
    fireEvent.error(view.container.querySelector('img')!);
    expect(screen.getByRole('heading', { name: 'Consensus Fundamentals' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Join Consensus Fundamentals' }).getAttribute('href')).toContain('cohort-1');
    fireEvent.click(screen.getByRole('button', { name: /Create my own cohort/i }));
    expect(onCreateOwn).toHaveBeenCalledOnce();
  });
});
