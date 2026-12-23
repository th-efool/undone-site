// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import React from 'react';

vi.mock('next/navigation', () => ({
  usePathname: () => '/explore',
}));

vi.mock('@/src/modules/feed-home/client/explore', () => ({
  Explore: ({ initial }: { initial?: { cohorts: unknown[] } }) => (
    <div data-testid="explore-content">{initial ? `${initial.cohorts.length} cohorts` : 'no catalogue'}</div>
  ),
}));

const getExploreCatalog = vi.hoisted(() => vi.fn());
vi.mock('@/src/modules/feed-home/server/explore/catalog.service', () => ({ getExploreCatalog }));

import ExplorePage, { metadata } from '../page';

describe('ExplorePage (src/app/(dashboard)/explore/page.tsx)', () => {
  beforeEach(() => {
    getExploreCatalog.mockResolvedValue({ cohorts: [{}, {}] });
  });

  afterEach(() => {
    cleanup();
  });

  it('exports correct metadata with title, description, openGraph, and twitter', () => {
    expect(metadata.title).toBe('Explore');
    expect(metadata.description).toContain('Discover new cohorts');
    expect(metadata.openGraph).toMatchObject({
      title: 'Undone > Explore',
      url: 'https://www.undone.one/explore',
    });
    expect(metadata.twitter).toMatchObject({
      card: 'summary_large_image',
      title: 'Undone > Explore',
    });
  });

  it('renders accessibility heading and schema.org JSON-LD tag', async () => {
    const { container } = render(await ExplorePage());

    const heading = screen.getByRole('heading', { level: 1, name: /explore undone/i });
    expect(heading).toBeTruthy();
    expect(heading.className).toContain('sr-only');

    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script).not.toBeNull();
    const jsonLd = JSON.parse(script?.innerHTML ?? '{}');
    expect(jsonLd['@context']).toBe('https://schema.org');
    expect(jsonLd['@type']).toBe('WebPage');
    expect(jsonLd.name).toBe('Undone > Explore');
  });

  it('hands the server-loaded catalogue to the page', async () => {
    render(await ExplorePage());
    expect(screen.getByTestId('explore-content').textContent).toBe('2 cohorts');
  });

  it('still renders when the catalogue cannot be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getExploreCatalog.mockRejectedValue(new Error('database down'));
    render(await ExplorePage());
    expect(screen.getByTestId('explore-content').textContent).toBe('no catalogue');
  });
});
