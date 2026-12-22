// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('next-auth/react', () => ({
  useSession: () => ({
    data: { user: { id: 'test-user-hub' } },
    status: 'authenticated',
  }),
}));

import { ChannelHub } from '../ChannelHub';
import { homeStorageAdapter } from '@/src/client/repositories/homeStorageAdapter';

describe('ChannelHub component', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/home');
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ activeChannel: 'spark', prefs: {} }),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the header, the channel tabs and the sliders of the chosen one', () => {
    homeStorageAdapter.saveSelectedChannel('spark', 'test-user-hub');
    render(<ChannelHub />);
    expect(screen.getByRole('heading', { name: 'Tune your feed' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Spark' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('slider')).toHaveLength(3);
  });

  it('switches channel and saves to storage adapter when a channel tab is clicked', async () => {
    render(<ChannelHub />);
    const exploreTab = screen.getByTitle(/Explore/);
    fireEvent.click(exploreTab);

    expect(homeStorageAdapter.getSelectedChannel('test-user-hub')).toBe('explore');
  });

  it('tunes with the keyboard and resets to defaults', () => {
    homeStorageAdapter.saveSelectedChannel('build', 'test-user-hub');
    render(<ChannelHub />);
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Guidance' }), { key: 'End' });
    expect(homeStorageAdapter.getChannelParam('build', 'guidance', 0, 'test-user-hub')).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /Reset tuning parameters/i }));
    expect(homeStorageAdapter.getChannelParam('build', 'guidance', 0, 'test-user-hub')).toBe(0.4);
  });

  it('offers Balanced, which has nothing to tune', () => {
    render(<ChannelHub />);
    fireEvent.click(screen.getByRole('tab', { name: 'Balanced' }));
    expect(homeStorageAdapter.getSelectedChannel('test-user-hub')).toBe('default');
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('collapses and opens again', () => {
    render(<ChannelHub />);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse feed tuning' }));
    expect(screen.queryByRole('tab')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand feed tuning' }));
    expect(screen.getAllByRole('tab')).toHaveLength(7);
  });
});
