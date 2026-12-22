'use client';

import React, { useState } from 'react';
import { AudioLines, CloudLightning, CloudRain, Coffee, Flame, Pause, Play, Trees, Waves, Wind } from 'lucide-react';
import type { SharedEnvironmentActions, SharedRoomEnvironment } from '../../types';
import type { AmbientPlaybackStatus } from '../../hooks/useAmbientPlayback';
import { AMBIENT_PRESETS, getAmbientPreset } from '../../data/ambientCatalog';
import { MUSIC_ERROR_MESSAGES, parseMusicUrl } from '../../utils/parseMusicUrl';
import ui from '../../components/ui.module.css';
import styles from './SoundPanel.module.css';

const ICONS = { CloudRain, CloudLightning, Flame, Waves, Trees, Wind, AudioLines, Coffee };

export interface SoundPanelProps {
  environment: SharedRoomEnvironment;
  status: AmbientPlaybackStatus;
  /** Playing and volume are personal: everyone sets their own. */
  onPlayingChange: (playing: boolean) => void;
  onVolumeChange: (volume: number) => void;
  /** Present only for people who choose what the room plays. */
  actions?: Pick<SharedEnvironmentActions, 'setAmbiencePreset' | 'setMusic'>;
}

export function SoundPanel({ environment, status, onPlayingChange, onVolumeChange, actions }: SoundPanelProps) {
  const { ambience, music } = environment;
  const preset = getAmbientPreset(ambience.presetId);
  const isPlaying = status === 'playing';

  return (
    <>
      <section className={ui.section} aria-label="Background sound">
        {status === 'unsupported' ? (
          <p className={ui.note}>This browser cannot play background sound.</p>
        ) : preset ? (
          <div className={styles.player}>
            <button
              type="button"
              className={styles.play}
              onClick={() => onPlayingChange(!isPlaying)}
              aria-label={isPlaying ? `Pause ${preset.label}` : `Play ${preset.label}`}
            >
              {isPlaying ? (
                <Pause size={20} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              ) : (
                <Play size={20} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              )}
            </button>
            <label className={styles.volume}>
              <span>{preset.label}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={ambience.volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                style={{ '--fill': `${ambience.volume}%` } as React.CSSProperties}
              />
            </label>
          </div>
        ) : (
          <p className={ui.note}>
            {actions ? 'Pick a sound for the room.' : 'The host has not picked a sound for this room.'}
          </p>
        )}

        {actions && (
          <>
            <div className={styles.presets} role="radiogroup" aria-label="Room sound">
              <button
                type="button"
                role="radio"
                aria-checked={ambience.presetId === null}
                onClick={() => actions.setAmbiencePreset(null)}
              >
                Silence
              </button>
              {AMBIENT_PRESETS.map(({ id, label, icon }) => {
                const Icon = ICONS[icon];
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={ambience.presetId === id}
                    onClick={() => actions.setAmbiencePreset(id)}
                  >
                    <Icon size={18} strokeWidth={1.6} aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>
            <p className={ui.note}>The sound is shared. Volume and pause are only for you.</p>
          </>
        )}
      </section>

      {(music || actions) && (
        <section className={ui.section} aria-label="Room music">
          <h3 className={ui.heading}>Music</h3>
          {music && (
            <>
              <iframe
                key={music.embedUrl}
                src={music.embedUrl}
                title={music.provider === 'youtube' ? 'Room music (YouTube)' : 'Room music (Spotify)'}
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                className={music.provider === 'youtube' ? styles.youtube : styles.spotify}
              />
              <div className={styles.musicLinks}>
                <a href={music.originalUrl} target="_blank" rel="noopener noreferrer" className={ui.text}>
                  Open in {music.provider === 'youtube' ? 'YouTube' : 'Spotify'}
                </a>
                {actions && (
                  <button type="button" className={ui.text} onClick={() => actions.setMusic(null)}>
                    Remove music
                  </button>
                )}
              </div>
            </>
          )}
          {actions && <MusicLinkForm onSet={actions.setMusic} />}
        </section>
      )}
    </>
  );
}

function MusicLinkForm({ onSet }: { onSet: SharedEnvironmentActions['setMusic'] }) {
  const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = parseMusicUrl(link.trim());
    if (!result.ok) {
      setError(MUSIC_ERROR_MESSAGES[result.reason]);
      return;
    }
    onSet(result.source);
    setLink('');
    setError(null);
  };

  return (
    <form className={ui.section} onSubmit={submit} noValidate>
      <div className={ui.inline}>
        <input
          type="url"
          className={ui.input}
          placeholder="YouTube or Spotify link"
          aria-label="Music link"
          value={link}
          onChange={(e) => {
            setLink(e.target.value);
            setError(null);
          }}
        />
        <button type="submit" className={ui.secondary}>
          Add
        </button>
      </div>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export default SoundPanel;
