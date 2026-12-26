/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HomeStudyRooms } from '../HomeStudyRooms';

vi.mock('next/image', () => ({ default: () => <span /> }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const show = (response: () => Response) => {
  vi.stubGlobal('fetch', vi.fn(async () => response()));
  render(<QueryClientProvider client={new QueryClient()}><HomeStudyRooms /></QueryClientProvider>);
};
const doors = () => screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]);

describe('HomeStudyRooms', () => {
  it('names the two busiest rooms and walks straight in', async () => {
    show(() => Response.json({ rooms: [{ slug: 'night-shift', here: 4, faces: [] }, { slug: 'harbour', here: 1, faces: [] }] }));
    await screen.findByText(/4 here/);
    expect(doors().slice(0, 2)).toEqual([['Night Shift 4 here', '/studyroom/night-shift'], ['The Harbour 1 here', '/studyroom/harbour']]);
  });

  it('puts my next event first, then one room', async () => {
    const event = { id: 'den', title: 'Study with Maya', startsAt: new Date(Date.now() - 60_000).toISOString(), path: '/studyroom/den' };
    show(() => Response.json({ rooms: [], events: [event] }));
    await screen.findByText('Study with Maya');
    expect(doors().slice(0, 2)).toEqual([['Study with Maya now', '/studyroom/den'], ['Lake Lodge Go in', '/studyroom/lake-lodge']]);
  });

  it('has rooms to go into when nobody is in, and when the check fails', async () => {
    show(() => new Response(null, { status: 500 }));
    expect(doors()).toEqual([['Lake Lodge Go in', '/studyroom/lake-lodge'], ['The Harbour Go in', '/studyroom/harbour'], ['', '/studyroom']]);
  });
});
