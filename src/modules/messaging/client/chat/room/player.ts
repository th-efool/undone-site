import { useSyncExternalStore } from 'react';

interface Playing { url: string | null; on: boolean; at: number; speed: number }
const SPEEDS = [1, 1.5, 2];

/** One voice at a time in the whole page. */
class Player {
  private sound: HTMLAudioElement | null = null;
  private state: Playing = { url: null, on: false, at: 0, speed: 1 };
  private listeners = new Set<() => void>();
  private frame = 0;
  get = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(change: Partial<Playing>) { this.state = { ...this.state, ...change }; this.listeners.forEach((listener) => listener()); }
  private follow = () => { this.set({ at: this.sound!.currentTime }); this.frame = requestAnimationFrame(this.follow); };

  private load(url: string) {
    if (!this.sound) {
      this.sound = new Audio();
      this.sound.onplay = () => { cancelAnimationFrame(this.frame); this.set({ on: true }); this.follow(); };
      this.sound.onpause = () => { cancelAnimationFrame(this.frame); this.set({ on: false }); };
      this.sound.onended = () => this.set({ url: null, on: false, at: 0 });
    }
    if (this.state.url === url) return;
    this.sound.src = url;
    this.set({ url, at: 0, on: false });
  }
  toggle = async (url: string) => {
    if (this.state.url === url && this.state.on) { this.sound!.pause(); return; }
    this.load(url);
    this.sound!.playbackRate = this.state.speed;
    await this.sound!.play();
  };
  seek = (url: string, at: number) => { this.load(url); this.sound!.currentTime = at; this.set({ at }); };
  faster = () => {
    const speed = SPEEDS[(SPEEDS.indexOf(this.state.speed) + 1) % SPEEDS.length];
    this.set({ speed });
    if (this.sound) this.sound.playbackRate = speed;
  };
  stop = () => { this.sound?.pause(); this.set({ url: null, at: 0 }); };
}
export const player = new Player();

const SILENT: Playing = { url: null, on: false, at: 0, speed: 1 };
/** How one voice stands; the others do not draw while it plays. */
export function usePlaying(url: string): Playing {
  return useSyncExternalStore(player.subscribe, () => (player.get().url === url ? player.get() : SILENT), () => SILENT);
}
