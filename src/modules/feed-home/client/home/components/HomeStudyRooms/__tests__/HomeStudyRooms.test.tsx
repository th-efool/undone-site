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
const room = (slug: string, onlineCount: number) => ({ id: slug, slug, title: slug, onlineCount });

describe('HomeStudyRooms', () => {
  it('names the busiest rooms with people in them, and only those', async () => {
    show(() => Response.json({ rooms: [room('empty', 0), room('forest', 2), room('library', 4)] }));
    const links = await screen.findAllByRole('link', { name: /online/ });
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['library 4 online', '/studyroom/library'], ['forest 2 online', '/studyroom/forest'],
    ]);
  });

  it('puts my next event first, and names a room only once', async () => {
    const event = { id: 'den', title: 'Study with Maya', startsAt: new Date(Date.now() - 60_000).toISOString(), path: '/studyroom/den' };
    show(() => Response.json({ rooms: [room('den', 3), room('library', 4)], events: [event] }));
    expect((await screen.findAllByRole('listitem')).map((line) => line.textContent)).toEqual(['Study with Maya now', 'library 4 online']);
    expect(screen.getByRole('link', { name: 'Study with Maya now' }).getAttribute('href')).toBe('/studyroom/den');
  });

  it('says the desk is free when nobody is in', async () => {
    show(() => Response.json({ rooms: [room('empty', 0)] }));
    expect(await screen.findByText('The desk is yours.')).toBeTruthy();
  });

  it('keeps the way in, without claiming the rooms are empty, when the check fails', async () => {
    show(() => new Response(null, { status: 500 }));
    expect(screen.getByRole('link', { name: 'Open study rooms' }).getAttribute('href')).toBe('/studyroom');
    expect(screen.getByText('Focus together, live.')).toBeTruthy();
    expect(screen.queryByText('The desk is yours.')).toBeNull();
  });
});
