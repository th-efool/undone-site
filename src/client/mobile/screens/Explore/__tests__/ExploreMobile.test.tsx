/** @vitest-environment jsdom */
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/src/client/mobile/testing/pointerEvents';
import { Explore } from '@/src/modules/feed-home/client/explore';
import type { ExploreCohort } from '@/src/modules/feed-home/shared/explore/contracts';

const cohort = (id: string, title: string, over: Partial<ExploreCohort> = {}): ExploreCohort => ({
  id, title, subtitle: null, blurb: null, cover: null, difficulty: 'BEGINNER', primaryTopic: null, categories: [], tags: [],
  creator: { name: 'Ada', image: null }, learners: 3, youtube: true, video: null, lessons: 4, minutes: 44, publishedAt: '2026-12-01T00:00:00Z', ...over,
});
const cohorts = [cohort('robots', 'AI agents'), cohort('nets', 'Neural nets'), cohort('piano', 'First piano song')];
const show = (list = cohorts) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Explore initial={{ cohorts: list, bites: [] }} /></QueryClientProvider>,
);
const card = () => document.querySelector('[data-depth="0"] h2')?.textContent;

beforeEach(() => {
  window.history.replaceState(null, '', '/explore');
  window.scrollTo = vi.fn();
  // Less motion: the world stops where it is told to, at once.
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'x' }, { status: 503 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Explore on a phone', () => {
  it('opens at the place of the newest cohort, with its cohorts on a pile', () => {
    show();
    expect(card()).toBe('AI agents');
    fireEvent.click(screen.getByRole('button', { name: 'Next card' }));
    expect(card()).toBe('Neural nets');
    expect(screen.queryByText('Neural nets', { selector: 'strong' })).toBeNull();
  });

  it('goes to a tapped place and keeps it in the address', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Music, 1 cohort' }));
    expect(card()).toBe('First piano song');
    expect(window.location.search).toBe('?topic=music');
    expect(screen.getByRole('button', { name: 'Music, 1 cohort' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('turns under the finger and stops at the next place', () => {
    show();
    const ground = screen.getByRole('group', { name: 'Places' });
    const at = (x: number) => ({ button: 0, pointerId: 1, clientX: x, clientY: 700 });
    // The world is 700 px wide, so a place is about 100 px along the ground.
    Object.defineProperty(ground.firstElementChild, 'offsetWidth', { value: 700 });
    fireEvent.pointerDown(ground, at(300));
    for (const x of [280, 250, 200]) fireEvent.pointerMove(ground, at(x));
    fireEvent.pointerCancel(ground, at(200));
    expect(card()).toBe('First piano song');
  });

  it('throws the world only to places that have something', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Surprise me' }));
    expect(card()).toBe('First piano song');
    fireEvent.click(screen.getByRole('button', { name: 'Surprise me' }));
    expect(card()).toBe('AI agents');
  });

  it('says so where nothing is yet', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Food, nothing here yet' }));
    expect(screen.getByText(/Nobody has been here/)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Make the first one' }).getAttribute('href')).toBe('/quest/start');
  });

  it('lists what a search finds, and goes back to the world', () => {
    show();
    const field = screen.getByRole('textbox', { name: 'Search cohorts' });
    fireEvent.change(field, { target: { value: 'piano' } });
    expect(screen.getByText('1 cohort')).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Places' })).toBeNull();
    fireEvent.change(field, { target: { value: 'zzz' } });
    expect(screen.getByText(/is not on the map/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Back to the world' }));
    expect(screen.getByRole('group', { name: 'Places' })).toBeDefined();
  });
});
