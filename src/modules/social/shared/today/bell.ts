import { useSyncExternalStore } from 'react';

const KEY = 'undone_quiet';
const listeners = new Set<() => void>();
/** Whether it should end without a sound. Kept on this device. */
export const muted = {
  get: () => localStorage.getItem(KEY) === '1',
  set: (on: boolean) => { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); listeners.forEach((tell) => tell()); },
};
const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
export const useMuted = () => useSyncExternalStore(subscribe, muted.get, () => false);

/** Two notes of a small bowl, one after the other: [tone, how loud, how long it takes to fade]. */
const NOTES = [523.25, 784];
const OVERTONES = [[1, 1, 3.2], [2.71, 0.28, 1.7], [5.15, 0.1, 0.8]] as const;
const GAP = 0.42;
const LOUD = 0.16;

/** A soft bell, made here. Browsers that have not been touched yet stay silent. */
export async function ring() {
  if (muted.get()) return;
  const sound = new AudioContext();
  await Promise.race([sound.resume(), new Promise((resolve) => window.setTimeout(resolve, 300))]).catch(() => undefined);
  if (sound.state !== 'running') { void sound.close(); return; }
  NOTES.forEach((note, index) => {
    const at = sound.currentTime + index * GAP;
    for (const [times, share, fade] of OVERTONES) {
      const tone = sound.createOscillator();
      const level = sound.createGain();
      tone.frequency.value = note * times;
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(LOUD * share, at + 0.012);
      level.gain.exponentialRampToValueAtTime(0.0001, at + fade);
      tone.connect(level).connect(sound.destination);
      tone.start(at);
      tone.stop(at + fade);
    }
  });
  window.setTimeout(() => void sound.close(), 4500);
}
