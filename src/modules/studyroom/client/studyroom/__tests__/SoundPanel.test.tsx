/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { SoundPanel, type SoundPanelProps } from '../room/components/SoundPanel';
import { ScenePanel } from '../room/components/ScenePanel';
import { parseMusicUrl } from '../utils/parseMusicUrl';
import type { MusicSource, SharedRoomEnvironment } from '../types';

const environment = (music: MusicSource | null = null): SharedRoomEnvironment => ({
  backgroundId: 'library',
  music,
  ambience: { presetId: 'rain', volume: 40, isPlaying: true },
  updatedAt: 1,
  updatedByUserId: 'host',
});

function source(url: string): MusicSource {
  const result = parseMusicUrl(url);
  if (!result.ok) throw new Error(result.reason);
  return result.source;
}

function setup(props: Partial<SoundPanelProps> = {}) {
  const all = { environment: environment(), status: 'playing' as const, onPlayingChange: vi.fn(), onVolumeChange: vi.fn(), ...props };
  render(<SoundPanel {...all} />);
  return all;
}

const hostActions = () => ({ setAmbiencePreset: vi.fn(), setMusic: vi.fn() });

afterEach(cleanup);

describe('SoundPanel', () => {
  it('lets anyone pause and set the volume for themselves', () => {
    const { onPlayingChange, onVolumeChange } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Pause Rain' }));
    expect(onPlayingChange).toHaveBeenCalledWith(false);
    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '70' } });
    expect(onVolumeChange).toHaveBeenCalledWith(70);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByLabelText('Music link')).toBeNull();
  });

  it('lets a host pick the sound or silence', () => {
    const actions = hostActions();
    setup({ actions });
    fireEvent.click(screen.getByRole('radio', { name: 'Ocean waves' }));
    expect(actions.setAmbiencePreset).toHaveBeenCalledWith('ocean-waves');
    fireEvent.click(screen.getByRole('radio', { name: 'Silence' }));
    expect(actions.setAmbiencePreset).toHaveBeenCalledWith(null);
  });

  it('lets a host add music from a link, and explains a bad link', () => {
    const actions = hostActions();
    setup({ actions });
    const link = screen.getByLabelText('Music link');
    fireEvent.change(link, { target: { value: 'https://example.com/song' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(actions.setMusic).not.toHaveBeenCalled();

    fireEvent.change(link, { target: { value: 'https://www.youtube.com/watch?v=jfKfPfyJRdk' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(actions.setMusic).toHaveBeenCalledWith(expect.objectContaining({ provider: 'youtube', id: 'jfKfPfyJRdk' }));
  });

  it.each([
    ['YouTube', 'https://www.youtube.com/watch?v=jfKfPfyJRdk'],
    ['Spotify', 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn'],
  ])('plays %s for everyone, and only a host can remove it', (name, url) => {
    const music = source(url);
    setup({ environment: environment(music) });
    const player = screen.getByTitle(`Room music (${name})`);
    expect(player.getAttribute('src')).toBe(music.embedUrl);
    expect(player.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(screen.queryByRole('button', { name: 'Remove music' })).toBeNull();
    cleanup();

    const actions = hostActions();
    setup({ environment: environment(music), actions });
    fireEvent.click(screen.getByRole('button', { name: 'Remove music' }));
    expect(actions.setMusic).toHaveBeenCalledWith(null);
  });
});

describe('ScenePanel', () => {
  it('lets a host pick an engraving or a plain colour', () => {
    const onSelect = vi.fn();
    render(<ScenePanel backgroundId="library" onSelect={onSelect} />);
    expect(screen.getByRole('radio', { name: 'Library' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Fireplace' }));
    expect(onSelect).toHaveBeenCalledWith('cozy-fireplace');
  });
});
