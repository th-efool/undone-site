import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { whenOpen } from '../pageOpen';
import { MOODS } from './moods';

/**
 * The hero tells one story, over and over: four things you never get to (`pile`) are cut up (`cut`) and put within reach (`fold`).
 * Then a day goes by. For each mood a piece comes out (`pick`), plays (`play`) and goes back done (`back`).
 * They open again (`open`), the rest gets done as well (`sum`), and they are whole and finished (`whole`). That makes room for the next (`clear`).
 */
export type Act = 'pile' | 'cut' | 'fold' | 'pick' | 'play' | 'back' | 'open' | 'sum' | 'whole' | 'clear';
type Step = { act: Act; ms: number; at?: number };

export const PLAY_MS = 3400;
export const TURN_MS = 750 + PLAY_MS + 500;
export const STEPS: readonly Step[] = [
  { act: 'pile', ms: 2100 },
  { act: 'cut', ms: 1300 },
  { act: 'fold', ms: 850 },
  ...MOODS.flatMap((_, at): Step[] => [{ act: 'pick', ms: 750, at }, { act: 'play', ms: PLAY_MS, at }, { act: 'back', ms: 500, at }]),
  { act: 'open', ms: 850 },
  { act: 'sum', ms: 1100 },
  { act: 'whole', ms: 2700 },
  { act: 'clear', ms: 550 },
];
const turn = (act: Act, at: number) => STEPS.findIndex((step) => step.act === act && step.at === at);

const lessMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const never = () => () => {};

export function useStory(stage: RefObject<HTMLElement | null>) {
  const [told, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  /** Whose turn it is because somebody pressed it, so only that is read out. */
  const [asked, setAsked] = useState<number>();
  const [seen, setSeen] = useState(true);
  useEffect(() => whenOpen(() => setOpen(true)), []);

  // Somebody who asked for less motion gets the pictures without the film: the first piece, playing.
  const calm = useSyncExternalStore(never, lessMotion, () => false);
  const step = calm && asked === undefined ? turn('play', 0) : told;

  // Nobody misses a part of it by scrolling on or by looking at another tab.
  useEffect(() => {
    let inView = true;
    const look = () => setSeen(inView && !document.hidden);
    const watcher = stage.current && 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; look(); }, { threshold: 0.25 }) : null;
    if (stage.current) watcher?.observe(stage.current);
    document.addEventListener('visibilitychange', look);
    return () => { watcher?.disconnect(); document.removeEventListener('visibilitychange', look); };
  }, [stage]);

  const running = open && seen && !calm && !paused;
  const rest = useRef({ step: -1, ms: 0 });
  useEffect(() => {
    if (!running) return;
    const ms = rest.current.step === step ? rest.current.ms : STEPS[step].ms;
    rest.current.step = -1;
    const began = performance.now();
    const timer = setTimeout(() => setStep((step + 1) % STEPS.length), ms);
    return () => { clearTimeout(timer); rest.current = { step, ms: Math.max(0, ms - (performance.now() - began)) }; };
  }, [step, running]);

  const go = useCallback((at: number) => {
    setPaused(false);
    setAsked(at);
    setStep((now) => (STEPS[now].at === at && STEPS[now].act !== 'back' ? now : turn(calm ? 'play' : 'pick', at)));
  }, [calm]);

  const { act, at } = STEPS[step];
  return { act, at, asked, open, calm, paused, running, go, toggle: () => setPaused((was) => !was) };
}
