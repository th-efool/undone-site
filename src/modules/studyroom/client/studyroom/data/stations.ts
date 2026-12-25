import type { MusicSource } from '../types';
import { parseMusicUrl } from '../utils/parseMusicUrl';

const station = (label: string, link: string): { label: string; source: MusicSource } => {
  const parsed = parseMusicUrl(link);
  if (!parsed.ok) throw new Error(`Bad station link: ${link}`);
  return { label, source: parsed.source };
};

export const VIDEO_STATIONS = [
  station('Lofi radio', 'https://www.youtube.com/watch?v=7NOSDKb0HlU'),
  station('Synthwave radio', 'https://www.youtube.com/watch?v=4xDzrJKXOOY'),
  station('1 A.M. study session', 'https://www.youtube.com/watch?v=lTRiuFIWV54'),
  station('Rain on a window', 'https://www.youtube.com/watch?v=mPZkdNFkNps'),
] as const;

export const SPOTIFY_STATIONS = [
  station('Lofi beats', 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn'),
  station('Deep focus', 'https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ'),
  station('Peaceful piano', 'https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO'),
  station('Brain food', 'https://open.spotify.com/playlist/37i9dQZF1DWXLeA8Omikj7'),
] as const;
