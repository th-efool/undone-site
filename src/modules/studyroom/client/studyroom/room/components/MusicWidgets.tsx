'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, CloudLightning, CloudRain, Coffee, Flame, Plus, Trees, Volume2, VolumeX, Waves, Wind } from 'lucide-react';
import { squash } from '@/src/client/feel/bursts';
import type { MusicSource } from '../../types';
import type { RoomLook } from '../../hooks/useRoomLook';
import { AMBIENT_PRESETS } from '../../data/ambientCatalog';
import { SPOTIFY_STATIONS, VIDEO_STATIONS } from '../../data/stations';
import { MUSIC_ERROR_MESSAGES, parseMusicUrl } from '../../utils/parseMusicUrl';
import ui from '../../components/ui.module.css';
import { Widget } from './Widget';
import todo from './TodoWidget.module.css';
import styles from './MusicWidgets.module.css';

const ICONS = { CloudRain, CloudLightning, Flame, Waves, Trees, Wind, AudioLines, Coffee };
const PLAYER_ORIGIN = 'https://www.youtube-nocookie.com';

interface PanelProps { look: RoomLook; open: boolean; onClose: () => void }

/** Owners, moderators and hosts choose whether their next pick changes the room or only their own screen. */
export function ForEveryone({ look }: { look: RoomLook }) {
  if (!look.everyone) return null;
  return (
    <label className={todo.shared}>
      <span>Change it for everyone</span>
      <input type="checkbox" className={ui.switch} checked={look.everyone.on} onChange={(e) => look.everyone!.onChange(e.target.checked)} />
    </label>
  );
}

function LinkForm({ label, onAdd }: { label: string; onAdd: (source: MusicSource) => void }) {
  const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = parseMusicUrl(link);
        if (!parsed.ok) { setError(MUSIC_ERROR_MESSAGES[parsed.reason]); return; }
        onAdd(parsed.source);
        setLink('');
      }}
    >
      <div className={todo.add}>
        <input type="url" className={ui.input} placeholder={label} aria-label={label} value={link} onChange={(e) => { setLink(e.target.value); setError(null); }} />
        <button type="submit" aria-label="Play it" disabled={!link.trim()}><Plus size={18} strokeWidth={2} aria-hidden="true" /></button>
      </div>
      {error && <p className={ui.error} role="alert">{error}</p>}
    </form>
  );
}

export function MusicWidget({ look, open, onClose }: PanelProps) {
  const spotify = look.music?.provider === 'spotify' ? look.music : null;
  return (
    <Widget id="music" title="Music" open={open} onClose={onClose} footer={<LinkForm label="Paste a Spotify link" onAdd={look.setMusic} />}>
      <div className={styles.sounds} role="group" aria-label="Sounds">
        {AMBIENT_PRESETS.map(({ id, label, icon }) => {
          const Icon = ICONS[icon];
          const on = look.soundOn && look.sound === id;
          return (
            <button key={id} type="button" aria-pressed={on} onClick={(event) => { squash(event.currentTarget); look.setSound(on ? null : id); }}>
              <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
              {label.replace(' ambience', '')}
            </button>
          );
        })}
      </div>
      <label className={styles.volume}>
        {look.volume === 0 ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
        <input type="range" min={0} max={100} value={look.volume} aria-label="Volume of the sound" onChange={(e) => look.setVolume(Number(e.target.value))} />
      </label>
      <Stations stations={SPOTIFY_STATIONS} look={look} label="Spotify" />
      {spotify && <iframe key={spotify.embedUrl} src={spotify.embedUrl} title="Spotify player" allow="autoplay; clipboard-write; encrypted-media" className={styles.spotify} />}
      <ForEveryone look={look} />
    </Widget>
  );
}

function Stations({ stations, look, label }: { stations: readonly { label: string; source: MusicSource }[]; look: RoomLook; label: string }) {
  return (
    <div className={styles.stations} role="group" aria-label={label}>
      {stations.map(({ label: name, source }) => {
        const on = look.music?.id === source.id;
        return <button key={source.id} type="button" aria-pressed={on} onClick={() => look.setMusic(on ? null : source)}>{name}</button>;
      })}
    </div>
  );
}

export function VideoWidget({ look, open, onClose }: PanelProps) {
  const video = look.music?.provider === 'youtube' ? look.music : null;
  return (
    <Widget id="video" title="YouTube" open={open} onClose={onClose} wide footer={<LinkForm label="Paste a YouTube link" onAdd={look.setMusic} />}>
      {video && <Player key={video.embedUrl} source={video} playing={look.musicOn} onPlaying={look.setMusicOn} />}
      <Stations stations={VIDEO_STATIONS} look={look} label="Stations" />
      <ForEveryone look={look} />
    </Widget>
  );
}

/** YouTube's own player, started and stopped from the dock through the messages it understands. */
function Player({ source, playing, onPlaying }: { source: MusicSource; playing: boolean; onPlaying: (playing: boolean) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [src] = useState(() => `${source.embedUrl}&enablejsapi=1${playing ? '&autoplay=1' : ''}`);
  const tell = (message: object) => frame.current?.contentWindow?.postMessage(JSON.stringify(message), PLAYER_ORIGIN);

  useEffect(() => { tell({ event: 'command', func: playing ? 'playVideo' : 'pauseVideo', args: [] }); }, [playing]);
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.origin !== PLAYER_ORIGIN || event.source !== frame.current?.contentWindow || typeof event.data !== 'string') return;
      try {
        const { info } = JSON.parse(event.data) as { info?: { playerState?: number } };
        if (info?.playerState === 1) onPlaying(true);
        if (info?.playerState === 2 || info?.playerState === 0) onPlaying(false);
      } catch { /* not one of the player's messages */ }
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [onPlaying]);

  return (
    <iframe
      ref={frame} src={src} title="YouTube player" className={styles.video} referrerPolicy="strict-origin-when-cross-origin"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture" onLoad={() => tell({ event: 'listening' })}
    />
  );
}
