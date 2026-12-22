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
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ activeChannel: 'spark', prefs: {} }),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders fine-tune header and channel tabs', () => {
    render(<ChannelHub />);
    expect(screen.getByText('Fine-tune your feed')).toBeDefined();
    expect(screen.getByText('Learning style')).toBeDefined();
    expect(screen.getByText('Daily preferences')).toBeDefined();
  });

  it('switches channel and saves to storage adapter when a channel tab is clicked', async () => {
    render(<ChannelHub />);
    const exploreTab = screen.getByTitle(/Explore/);
    fireEvent.click(exploreTab);

    expect(homeStorageAdapter.getSelectedChannel('test-user-hub')).toBe('explore');
  });

  it('renders unconsumed daily preferences disabled with "Coming later"', async () => {
    render(<ChannelHub />);
    const comingLaterBadges = screen.getAllByText('Coming later');
    expect(comingLaterBadges.length).toBe(3);

    // Clicking disabled control does not open a popover
    fireEvent.click(comingLaterBadges[0]);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('resets parameters to defaults when Reset button is clicked', async () => {
    homeStorageAdapter.saveSelectedChannel('build', 'test-user-hub');
    homeStorageAdapter.saveChannelPreferences({ weeklyGoal: '16 hours' }, 'test-user-hub');

    render(<ChannelHub />);
    const resetBtn = screen.getByRole('button', { name: /Reset tuning parameters/i });
    fireEvent.click(resetBtn);

    expect(homeStorageAdapter.getChannelPreferences('test-user-hub').weeklyGoal).toBe('8 hours');
  });

  it('compact layout picks a channel from the chips and tunes it in a sheet', () => {
    render(<ChannelHub compact />);
    const balanced = screen.getByRole('button', { name: 'Balanced' });
    fireEvent.click(balanced);
    expect(balanced.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Build' }));
    expect(homeStorageAdapter.getSelectedChannel('test-user-hub')).toBe('build');

    fireEvent.click(screen.getByRole('button', { name: 'Fine-tune your feed' }));
    const guidance = screen.getByRole('slider', { name: 'Guidance' });
    fireEvent.keyDown(guidance, { key: 'End' });
    expect(homeStorageAdapter.getChannelParam('build', 'guidance', 0, 'test-user-hub')).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    expect(homeStorageAdapter.getChannelParam('build', 'guidance', 0, 'test-user-hub')).toBe(0.4);
  });
});
