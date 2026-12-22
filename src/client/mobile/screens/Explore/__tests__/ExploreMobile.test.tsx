// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { ExploreMobile } from '../ExploreMobile';
import type { UseExploreResult } from '@/src/modules/feed-home/client/explore/hooks/useExplore';

const article = (id: string, title: string, author: string) => ({
  id,
  cohortId: `cohort-${id}`,
  title,
  author,
  thumbnail: '/images/arch.png',
  learnerCount: '75 learners',
  publishedLabel: '2 days ago',
  bookmarked: false,
});

const model: UseExploreResult = {
  searchSuggestions: [],
  peopleFinishing: [],
  topics: [
    { id: 'trending', name: 'Trending Now', icon: 'trending', color: '#EAB308' },
    { id: 'it', name: 'Computer Science', icon: 'it', color: '#3B82F6' },
    { id: 'music', name: 'Music Production', icon: 'music', color: '#EC4899' },
  ],
  trendingSideQuests: [],
  trendingQuests: [
    {
      id: 'quest-1',
      cohortId: 'quest-1',
      title: 'Mastering TypeScript',
      subtitle: 'Type safety from scratch',
      dailyGoal: '15 min/day',
      thumbnail: '/images/ts.png',
      featuredParticipants: [],
      participantCount: '150 participants',
    },
    {
      id: 'quest-2',
      cohortId: 'quest-2',
      title: 'Become a Reader\nAgain',
      subtitle: 'Read with intention',
      dailyGoal: '',
      thumbnail: '',
      featuredParticipants: [],
      participantCount: '0 participants',
    },
  ],
  recentlyPublished: [article('1', 'Distributed Systems', 'Staff Guide')],
  freshDiscoveries: [],
  loadMoreFreshDiscoveries: async () => {},
  hasMoreFreshDiscoveries: false,
  isLoadingMoreFreshDiscoveries: false,
  loading: false,
  refreshing: false,
  refreshFailed: false,
  refresh: vi.fn(),
};

const emptyModel: UseExploreResult = { ...model, trendingQuests: [], recentlyPublished: [] };
const search = (value: string) =>
  fireEvent.change(screen.getByLabelText('Search topics, cohorts'), { target: { value } });

describe('ExploreMobile screen', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('links every card to its cohort with real facts only', () => {
    render(<ExploreMobile model={model} />);

    const quest = screen.getByRole('link', { name: /mastering typescript/i });
    expect(quest.getAttribute('href')).toBe('/cohort/quest-1');
    expect(quest.textContent?.replace(/\u00a0/g, ' ')).toContain('15 min/day · 150 participants');
    expect(screen.getByRole('link', { name: /become a reader again/i }).textContent).not.toMatch(/0\sparticipants/);
    expect(screen.getByRole('link', { name: /distributed systems/i }).getAttribute('href')).toBe('/cohort/cohort-1');
    expect(screen.getByText('By Staff Guide')).toBeTruthy();
  });

  it('leaves out starter entries that have no cohort behind them', () => {
    const starter = { ...model.trendingQuests![0], id: 'deep-work', cohortId: undefined, title: 'Deep Work Month' };
    render(<ExploreMobile model={{ ...model, trendingQuests: [...model.trendingQuests!, starter] }} />);
    expect(screen.queryByText('Deep Work Month')).toBeNull();
  });

  it('finds a cohort by its author even when it is also trending', () => {
    const both = { ...article('1', 'Mastering TypeScript', 'Staff Guide'), cohortId: 'quest-1' };
    render(<ExploreMobile model={{ ...model, recentlyPublished: [both] }} />);
    search('staff guide');
    expect(screen.getAllByRole('link', { name: /mastering typescript/i })).toHaveLength(1);
  });

  it('swaps a missing or broken thumbnail for house art', () => {
    const { container } = render(<ExploreMobile model={model} />);
    const covers = [...container.querySelectorAll('li img')];
    expect(covers[1].getAttribute('src')).toContain('creation%2Fthumbs');

    fireEvent.error(covers[0]);
    expect(container.querySelector('li img')?.getAttribute('src')).toContain('creation%2Fthumbs');
  });

  it('filters by topic and toggles the topic off again', () => {
    render(<ExploreMobile model={model} />);
    const chip = screen.getByRole('button', { name: 'Computer Science' });

    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('link', { name: /mastering typescript/i })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /become a reader/i })).toBeNull();

    fireEvent.click(chip);
    expect(screen.getByRole('link', { name: /become a reader/i })).toBeTruthy();
  });

  it('searches titles, authors and topics', () => {
    render(<ExploreMobile model={model} />);

    search('staff guide');
    expect(screen.getByRole('status').textContent).toContain('1 cohort for "staff guide"');
    search('computer science');
    expect(screen.getByRole('link', { name: /mastering typescript/i })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /become a reader/i })).toBeNull();
  });

  it('offers a way forward when nothing matches', () => {
    render(<ExploreMobile model={model} />);
    search('origami');

    const results = screen.getByRole('region', { name: 'No matches yet' });
    expect(within(results).getByText(/nothing here covers "origami"/i)).toBeTruthy();
    expect(within(results).getByRole('link', { name: 'Build a cohort' }).getAttribute('href')).toBe('/quest/start');
    expect(screen.getByRole('link', { name: /mastering typescript/i })).toBeTruthy();

    fireEvent.click(within(results).getByRole('button', { name: 'Clear' }));
    expect(screen.queryByText('No matches yet')).toBeNull();
  });

  it('opens a section as a full grid from its arrow', () => {
    render(<ExploreMobile model={model} />);
    fireEvent.click(screen.getByRole('button', { name: 'See all of Trending side quests' }));
    expect(screen.getByRole('button', { name: 'Show less of Trending side quests' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('shows still placeholders while the first load runs', () => {
    const { container } = render(<ExploreMobile model={{ ...emptyModel, loading: true }} />);
    expect(screen.getByRole('status', { name: 'Loading Explore' })).toBeTruthy();
    expect(container.querySelectorAll('[class*="skeleton"], [class*="shimmer"]').length).toBe(0);
  });

  it('separates an empty catalog from a failed load', () => {
    const { rerender } = render(<ExploreMobile model={emptyModel} />);
    expect(screen.getByText('Nothing to explore yet')).toBeTruthy();

    rerender(<ExploreMobile model={{ ...emptyModel, refreshFailed: true }} />);
    expect(screen.queryByText('Nothing to explore yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(emptyModel.refresh).toHaveBeenCalledOnce();
  });

  it('keeps saved picks on screen when a refresh fails', () => {
    render(<ExploreMobile model={{ ...model, refreshFailed: true }} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: /mastering typescript/i })).toBeTruthy();
  });
});
