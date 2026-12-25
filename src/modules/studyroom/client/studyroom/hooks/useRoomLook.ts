'use client';

import { useCallback, useState } from 'react';
import type { AmbientPresetId, BackgroundId, MusicSource, SharedEnvironmentActions, SharedRoomEnvironment } from '../types';
import { useAmbientPlayback, type AmbientPlaybackStatus } from './useAmbientPlayback';

interface Mine { scene?: BackgroundId; sound?: AmbientPresetId | null; music?: MusicSource | null; volume?: number }

const FIRST_SOUND: AmbientPresetId = 'rain';
const read = (key: string): Mine => { try { return JSON.parse(localStorage.getItem(key) ?? '{}') as Mine; } catch { return {}; } };

export interface RoomLook {
  scene: BackgroundId;
  sound: AmbientPresetId | null;
  music: MusicSource | null;
  volume: number;
  soundOn: boolean;
  musicOn: boolean;
  status: AmbientPlaybackStatus;
  /** Present for people who may change the room: their next pick is for everybody. */
  everyone?: { on: boolean; onChange: (on: boolean) => void };
  setScene: (id: BackgroundId) => void;
  setSound: (id: AmbientPresetId | null) => void;
  setMusic: (source: MusicSource | null) => void;
  setVolume: (volume: number) => void;
  /** The player says so itself when somebody presses pause inside it. */
  setMusicOn: (on: boolean) => void;
  togglePlay: () => void;
}

/** What I see and hear. It starts as the room's, and whatever I change is only mine, unless I may and want to change it for everyone. */
export function useRoomLook(roomSlug: string, room: SharedRoomEnvironment, actions: SharedEnvironmentActions, canControl: boolean): RoomLook {
  const key = `studyroom:look:${roomSlug}`;
  const [mine, setMine] = useState<Mine>(() => read(key));
  const [forEveryone, setForEveryone] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [musicOn, setMusicOn] = useState(false);
  const save = useCallback((next: (was: Mine) => Mine) => setMine((was) => {
    const now = next(was);
    try { localStorage.setItem(key, JSON.stringify(now)); } catch { /* a private window keeps it until it closes */ }
    return now;
  }), [key]);

  const sound = mine.sound === undefined ? room.ambience.presetId : mine.sound;
  const music = mine.music === undefined ? room.music : mine.music;
  const volume = mine.volume ?? room.ambience.volume;
  const { status, unlock } = useAmbientPlayback({ presetId: sound, volume, isPlaying: soundOn, mutedForMe: false });

  const pick = <K extends 'scene' | 'sound' | 'music'>(what: K, value: Mine[K], share: () => void) => {
    if (canControl && forEveryone) { share(); save(({ [what]: _mine, ...rest }) => rest); } else save((was) => ({ ...was, [what]: value }));
  };

  return {
    scene: mine.scene ?? room.backgroundId, sound, music, volume, soundOn: soundOn && sound !== null, musicOn: musicOn && music?.provider === 'youtube', status,
    everyone: canControl ? { on: forEveryone, onChange: setForEveryone } : undefined,
    setScene: (id) => pick('scene', id, () => actions.setBackground(id)),
    setSound: (id) => { pick('sound', id, () => actions.setAmbiencePreset(id)); setSoundOn(id !== null); if (id) void unlock(); },
    setMusic: (source) => { pick('music', source, () => actions.setMusic(source)); setMusicOn(source?.provider === 'youtube'); },
    setVolume: (next) => save((was) => ({ ...was, volume: next })),
    setMusicOn,
    togglePlay: () => {
      if ((soundOn && sound) || (musicOn && music?.provider === 'youtube')) { setSoundOn(false); setMusicOn(false); return; }
      if (music?.provider === 'youtube') { setMusicOn(true); return; }
      if (!sound) save((was) => ({ ...was, sound: FIRST_SOUND }));
      setSoundOn(true);
      void unlock();
    },
  };
}
