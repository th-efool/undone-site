'use client';

import { useEffect, useRef, useState } from 'react';
import type { ExploreBite } from '@/src/modules/feed-home/shared/explore/contracts';

const HOST = 'https://www.youtube-nocookie.com';

/** Plays a ring of public moments. No player loads until someone plays or swipes, and nothing is saved. */
export function useMoments(bites: ExploreBite[]) {
  const [at, setAt] = useState(0);
  /** Counts slides rather than moments, so that round the ring and over several at once it is still one slide along. */
  const [turn, setTurn] = useState(0);
  /** The moment just left, and the side it went to. */
  const [left, setLeft] = useState<{ at: number; side: number } | null>(null);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  /** The video's own picture is on screen, so the still can go. */
  const [showing, setShowing] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  const [speed, setSpeed] = useState(1);
  /** Seconds into the moment. */
  const [time, setTime] = useState(0);
  const mount = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLIFrameElement | null>(null);
  const broken = useRef(0);
  const bite = bites[at];

  const command = (func: string, ...args: unknown[]) =>
    player.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args, id: 1, channel: 'widget' }), HOST);
  const stop = () => { setStarted(false); setPlaying(false); setShowing(false); setTime(0); };

  /** `step` counts from the current moment and wraps round. */
  const go = (step: number) => {
    setTurn(turn + Math.sign(step));
    setLeft({ at, side: -Math.sign(step) });
    setAt((at + step + bites.length) % bites.length);
    setShowing(false);
    setTime(0);
    setStarted(true);
    setPlaying(true);
  };
  const finish = (failed: boolean) => {
    broken.current = failed ? broken.current + 1 : 0;
    // Nobody is watching a picture that has been scrolled away.
    const box = mount.current?.getBoundingClientRect();
    const seen = !document.hidden && box && box.bottom > 0 && box.top < window.innerHeight;
    go(1);
    if (bites.length === 1 || broken.current >= bites.length || (!seen && !failed)) stop();
  };

  // The player outlives renders, so it reads the current handlers from here.
  const live = useRef({ finish, muted, volume, speed });
  useEffect(() => { live.current = { finish, muted, volume, speed }; });

  useEffect(() => {
    if (!started || !mount.current) return;
    const params = new URLSearchParams({
      autoplay: '1', controls: '0', disablekb: '1', fs: '0', iv_load_policy: '3', rel: '0', playsinline: '1', enablejsapi: '1',
      start: String(Math.floor(bite.start)), end: String(Math.ceil(bite.end)), origin: window.location.origin,
    });
    const frame = document.createElement('iframe');
    frame.src = `${HOST}/embed/${bite.video}?${params}`;
    frame.title = bite.title;
    frame.tabIndex = -1;
    frame.allow = 'autoplay; encrypted-media';
    mount.current.replaceChildren(frame);
    player.current = frame;

    let ready = false;
    let over = false;
    const send = (message: object) => frame.contentWindow?.postMessage(JSON.stringify({ ...message, id: 1, channel: 'widget' }), HOST);
    // The player only answers once it has booted, so keep greeting it until it does.
    const greeting = setInterval(() => {
      send({ event: 'listening' });
      send({ event: 'command', func: 'addEventListener', args: ['onError'] });
    }, 300);
    const listen = (event: MessageEvent) => {
      if (over || event.origin !== HOST || event.source !== frame.contentWindow || typeof event.data !== 'string') return;
      let message: { event?: string; info?: { playerState?: number; currentTime?: number } | null };
      try { message = JSON.parse(event.data); } catch { return; }
      const { playerState, currentTime } = message.info ?? {};
      if (message.event === 'infoDelivery' && !ready) {
        ready = true;
        clearInterval(greeting);
        if (live.current.muted) send({ event: 'command', func: 'mute', args: [] });
        send({ event: 'command', func: 'setVolume', args: [live.current.volume] });
        send({ event: 'command', func: 'setPlaybackRate', args: [live.current.speed] });
      }
      if (message.event === 'onError' || playerState === 0 || (currentTime ?? 0) >= bite.end) {
        over = true;
        live.current.finish(message.event === 'onError');
        return;
      }
      if (currentTime !== undefined) setTime(Math.max(0, currentTime - bite.start));
      if (playerState === 1) { broken.current = 0; setPlaying(true); setShowing(true); }
      if (playerState === 2) setPlaying(false);
    };
    window.addEventListener('message', listen);
    return () => {
      clearInterval(greeting);
      window.removeEventListener('message', listen);
      frame.remove();
      player.current = null;
    };
  }, [started, bite]);

  return {
    at, turn, left, bite, started, playing, showing, muted, volume, speed, time, mount, go,
    toggle: () => {
      if (started) command(playing ? 'pauseVideo' : 'playVideo');
      else setStarted(true);
      setPlaying(!playing);
    },
    toggleMute: () => { command(muted ? 'unMute' : 'mute'); setMuted(!muted); },
    changeVolume: (next: number) => {
      command('setVolume', next);
      if (muted) command('unMute');
      setVolume(next);
      setMuted(false);
    },
    changeSpeed: (next: number) => { command('setPlaybackRate', next); setSpeed(next); },
    seek: (seconds: number) => { command('seekTo', bite.start + seconds, true); setTime(seconds); },
  };
}
