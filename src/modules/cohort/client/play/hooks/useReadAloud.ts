'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReadingBlock } from '@/src/modules/cohort-builder/shared/cohort-builder/reading-format';

const RATES = [1, 1.25, 1.5, 0.85] as const;

function blockSpeech(block: ReadingBlock): string {
  return block.kind === 'list' ? block.items.join('. ') : block.text;
}

/**
 * Reads blocks aloud with the browser's own speech engine (free, on-device), one block at a
 * time so the page can highlight and follow the block being read. Stops when `key` changes.
 */
export function useReadAloud(blocks: ReadingBlock[], key: string) {
  const [supported, setSupported] = useState(false);
  const [index, setIndex] = useState<number | null>(null);
  const [rate, setRate] = useState<number>(RATES[0]);
  const run = useRef(0);

  useEffect(() => {
    setSupported(typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined');
  }, []);

  const stop = useCallback(() => {
    run.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    setIndex(null);
  }, []);

  const speakFrom = useCallback((start: number, speed: number) => {
    if (!supported) return;
    const current = ++run.current;
    window.speechSynthesis.cancel();
    const say = (i: number) => {
      if (current !== run.current) return;
      if (i >= blocks.length) { setIndex(null); return; }
      const utterance = new SpeechSynthesisUtterance(blockSpeech(blocks[i]));
      utterance.rate = speed;
      utterance.onend = () => say(i + 1);
      utterance.onerror = () => { if (current === run.current) setIndex(null); };
      setIndex(i);
      window.speechSynthesis.speak(utterance);
    };
    say(start);
  }, [blocks, supported]);

  const toggle = useCallback(() => {
    if (index === null) speakFrom(0, rate);
    else stop();
  }, [index, rate, speakFrom, stop]);

  const cycleRate = useCallback(() => {
    const next = RATES[(RATES.indexOf(rate as (typeof RATES)[number]) + 1) % RATES.length];
    setRate(next);
    if (index !== null) speakFrom(index, next);
  }, [index, rate, speakFrom]);

  // A new item (or leaving the reader) always silences the previous one.
  useEffect(() => stop, [key, stop]);

  return { supported, speaking: index !== null, index, rate, toggle, cycleRate, stop };
}
