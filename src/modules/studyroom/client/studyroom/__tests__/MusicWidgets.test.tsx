/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MusicWidget, VideoWidget } from '../room/components/MusicWidgets';
import { clear } from '../hooks/useFloating';
import { AMBIENT_PRESETS } from '../data/ambientCatalog';
import { VIDEO_STATIONS } from '../data/stations';
import type { RoomLook } from '../hooks/useRoomLook';

const look = (more: Partial<RoomLook> = {}) => ({ scene: 'lake-day', sound: 'rain', music: null, volume: 40, soundOn: false, musicOn: false, status: 'idle', setSound: vi.fn(), setMusic: vi.fn(), setVolume: vi.fn(), setMusicOn: vi.fn(), setScene: vi.fn(), togglePlay: vi.fn(), ...more }) as unknown as RoomLook;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('music', () => {
  afterEach(cleanup);

  it('shows one sound, goes on to the next, and lists all of them only when asked', () => {
    const mine = look();
    render(<MusicWidget look={mine} open onClose={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Fireplace' })).toBeNull();
    const at = AMBIENT_PRESETS.findIndex(({ id }) => id === 'rain');
    press('Next sound');
    expect(mine.setSound).toHaveBeenCalledWith(AMBIENT_PRESETS[at + 1].id);
    press('All sounds');
    press('Fireplace');
    expect(mine.setSound).toHaveBeenLastCalledWith('fireplace');
    expect(screen.queryByRole('button', { name: 'Fireplace' })).toBeNull();
  });

  it('keeps Spotify playing while another list is open', () => {
    render(<MusicWidget look={look({ music: { provider: 'spotify', id: 'x', embedUrl: 'https://open.spotify.com/embed/playlist/x' } as RoomLook['music'] })} open onClose={() => {}} />);
    const player = screen.getByTitle('Spotify player');
    press('Spotify');
    expect(screen.getByLabelText('Paste a Spotify link')).toBeTruthy();
    expect(player.isConnected).toBe(true);
  });

  it('offers stations until a video plays, then only its name', () => {
    const mine = look();
    const { rerender } = render(<VideoWidget look={mine} open onClose={() => {}} />);
    press('Synthwave radio');
    expect(mine.setMusic).toHaveBeenCalledWith(VIDEO_STATIONS[1].source);
    rerender(<VideoWidget look={look({ music: VIDEO_STATIONS[1].source, musicOn: true })} open onClose={() => {}} />);
    expect(screen.queryByLabelText('Paste a YouTube link')).toBeNull();
    expect(screen.getByText('Synthwave radio')).toBeTruthy();
    const player = screen.getByTitle('YouTube player');
    press('Change');
    expect(screen.getByRole('button', { name: 'Lofi radio' })).toBeTruthy();
    expect(player.isConnected).toBe(true);
    press('Back');
    expect(screen.queryByRole('button', { name: 'Lofi radio' })).toBeNull();
  });
});

describe('a panel that was moved', () => {
  it('comes out from under the name and from behind the dock', () => {
    expect(clear({ x: 5, y: 10 }, { width: 320, height: 200 }, 72, 500)).toEqual({ x: 5, y: 72 });
    expect(clear({ x: 5, y: 400 }, { width: 320, height: 200 }, 72, 500)).toEqual({ x: 5, y: 300 });
    expect(clear({ x: 5, y: 300 }, { width: 320, height: 600 }, 72, 500)).toEqual({ x: 5, y: 72 });
  });
});
