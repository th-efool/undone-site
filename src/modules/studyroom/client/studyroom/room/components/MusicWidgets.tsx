'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, AudioLines, ChevronLeft, ChevronRight, CloudLightning, CloudRain, Coffee, Flame, Plus, Square, Trees, Volume2, VolumeX, Waves, Wind } from 'lucide-react';
import { squash } from '@/src/client/feel/bursts';
import type { MusicSource } from '../../types';
import type { RoomLook } from '../../hooks/useRoomLook';
import { AMBIENT_PRESETS } from '../../data/ambientCatalog';
import { SPOTIFY_STATIONS, VIDEO_STATIONS } from '../../data/stations';
import { MUSIC_ERROR_MESSAGES, parseMusicUrl } from '../../utils/parseMusicUrl';
import ui from '../../components/ui.module.css';
import { Widget } from './Widget';
import frame from './Widget.module.css';
import todo from './TodoWidget.module.css';
import styles from './MusicWidgets.module.css';

const ICONS = { CloudRain, CloudLightning, Flame, Waves, Trees, Wind, AudioLines, Coffee };
const short = (label: string) => label.replace(' ambience', '');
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

/** Back from a list to what is playing. */
function Back({ onBack }: { onBack: () => void }) {
  return <button type="button" className={frame.icon} aria-label="Back" title="Back" autoFocus onClick={onBack}><ArrowLeft size={16} strokeWidth={2} aria-hidden="true" /></button>;
}

/** What is playing, and nothing else. The arrows go through the sounds one by one; everything there is to choose has a page of its own. */
export function MusicWidget({ look, open, onClose }: PanelProps) {
  const [page, setPage] = useState<'sounds' | 'spotify' | null>(null);
  const spotify = look.music?.provider === 'spotify' ? look.music : null;
  // A sound that was stopped is still the one to go on with.
  const [last, setLast] = useState(look.sound ?? AMBIENT_PRESETS[0].id);
  if (look.sound && look.sound !== last) setLast(look.sound);
  const at = Math.max(0, AMBIENT_PRESETS.findIndex(({ id }) => id === last));
  const now = AMBIENT_PRESETS[at];
  const Now = ICONS[now.icon];
  const on = look.soundOn && look.sound === now.id;
  const step = (by: number) => look.setSound(AMBIENT_PRESETS[(at + by + AMBIENT_PRESETS.length) % AMBIENT_PRESETS.length].id);
  const choose = (pick: () => void) => { pick(); setPage(null); };
  return (
    <Widget
      id="music" title={page === 'sounds' ? 'Sounds' : page === 'spotify' ? 'Spotify' : 'Music'} open={open} onClose={() => { setPage(null); onClose(); }}
      action={page && <Back onBack={() => setPage(null)} />}
      footer={page === 'spotify' && <LinkForm label="Paste a Spotify link" onAdd={(source) => choose(() => look.setMusic(source))} />}
    >
      <div className={styles.page} hidden={page !== null}>
        <div className={styles.now} data-on={on || undefined}>
          <button type="button" aria-label="Previous sound" onClick={() => step(-1)}><ChevronLeft size={20} strokeWidth={2} aria-hidden="true" /></button>
          <button type="button" className={styles.sound} aria-pressed={on} title={on ? 'Stop it' : 'Play it'} onClick={(event) => { squash(event.currentTarget); look.setSound(on ? null : now.id); }}>
            <Now size={24} strokeWidth={1.7} aria-hidden="true" />{short(now.label)}
          </button>
          <button type="button" aria-label="Next sound" onClick={() => step(1)}><ChevronRight size={20} strokeWidth={2} aria-hidden="true" /></button>
        </div>
        <label className={styles.volume}>
          {look.volume === 0 ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
          <input type="range" min={0} max={100} value={look.volume} aria-label="Volume of the sound" onChange={(e) => look.setVolume(Number(e.target.value))} />
        </label>
        {spotify && <iframe key={spotify.embedUrl} src={spotify.embedUrl} title="Spotify player" allow="autoplay; clipboard-write; encrypted-media" className={styles.spotify} />}
        <div className={styles.more}>
          <button type="button" onClick={() => setPage('sounds')}>All sounds</button>
          <button type="button" onClick={() => setPage('spotify')}>Spotify</button>
        </div>
      </div>
      {page === 'sounds' && (
        <div className={styles.list} role="group" aria-label="Sounds">
          {AMBIENT_PRESETS.map(({ id, label, icon }) => {
            const Icon = ICONS[icon];
            return <button key={id} type="button" aria-pressed={look.soundOn && look.sound === id} onClick={() => choose(() => look.setSound(id))}><Icon size={17} strokeWidth={1.8} aria-hidden="true" />{short(label)}</button>;
          })}
        </div>
      )}
      {page === 'spotify' && <Stations stations={SPOTIFY_STATIONS} look={look} label="Playlists" onPick={(source) => choose(() => look.setMusic(source))} />}
      {(page || look.everyone?.on) && <ForEveryone look={look} />}
    </Widget>
  );
}

/** Pressing the one that plays stops it. */
function Stations({ stations, look, label, onPick }: { stations: readonly { label: string; source: MusicSource }[]; look: RoomLook; label: string; onPick: (source: MusicSource | null) => void }) {
  return (
    <div className={styles.list} data-long role="group" aria-label={label}>
      {stations.map(({ label: name, source }) => {
        const on = look.music?.id === source.id;
        return <button key={source.id} type="button" aria-pressed={on} onClick={() => onPick(on ? null : source)}>{name}{on && <Square size={13} fill="currentColor" strokeWidth={0} aria-label="Stop" />}</button>;
      })}
    </div>
  );
}

/** The picture and one line under it. The stations are there while nothing plays, or when they are asked for. */
export function VideoWidget({ look, open, onClose }: PanelProps) {
  const [choosing, setChoosing] = useState(false);
  const video = look.music?.provider === 'youtube' ? look.music : null;
  const lists = choosing || !video;
  const pick = (source: MusicSource | null) => { look.setMusic(source); setChoosing(false); };
  return (
    <Widget id="video" title="YouTube" open={open} onClose={() => { setChoosing(false); onClose(); }} wide action={choosing && video && <Back onBack={() => setChoosing(false)} />} footer={lists && <LinkForm label="Paste a YouTube link" onAdd={pick} />}>
      {video && <div hidden={choosing}><Player key={video.embedUrl} source={video} playing={look.musicOn} onPlaying={look.setMusicOn} /></div>}
      {lists ? <Stations stations={VIDEO_STATIONS} look={look} label="Stations" onPick={pick} /> : (
        <p className={styles.title}><span>{VIDEO_STATIONS.find(({ source }) => source.id === video.id)?.label ?? 'Your video'}</span><button type="button" onClick={() => setChoosing(true)}>Change</button></p>
      )}
      {(lists || look.everyone?.on) && <ForEveryone look={look} />}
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
