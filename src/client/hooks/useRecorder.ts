'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface Recorded { file: File; url: string; seconds: number; wave: number[] }
const TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const STEP_MS = 80;
const BARS = 48;

/** The wave as it is kept: at most as many bars, each 0 to 100. */
export function squeeze(levels: number[], most = BARS): number[] {
  const loud = Math.max(...levels, 0.05);
  const count = Math.min(most, levels.length);
  const at = (bar: number) => Math.floor((bar * levels.length) / count);
  return Array.from({ length: count }, (_, bar) => Math.round((Math.max(...levels.slice(at(bar), at(bar + 1))) / loud) * 100));
}

/** Records one voice message, at most `maxSeconds` long. `levels` grows while it runs; `recorded` is there after `stop`. */
export function useRecorder(onError: (message: string) => void, { maxSeconds, before }: { maxSeconds: number; before?: () => void }) {
  const [state, setState] = useState<'off' | 'asking' | 'on' | 'done'>('off');
  const [levels, setLevels] = useState<number[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [recorded, setRecorded] = useState<Recorded | null>(null);
  const now = useRef<{ stop: (keep: boolean) => Promise<Recorded | null> } | null>(null);
  const wanted = useRef(false);

  const cancel = useCallback(() => {
    wanted.current = false;
    void now.current?.stop(false);
    now.current = null;
    setState('off');
    setLevels([]);
    setSeconds(0);
    setRecorded((last) => { if (last) URL.revokeObjectURL(last.url); return null; });
  }, []);

  const stop = useCallback(async () => {
    wanted.current = false;
    const result = await now.current?.stop(true) ?? null;
    now.current = null;
    if (result && result.seconds >= 0.6) { setRecorded(result); setState('done'); return result; }
    cancel();
    return null;
  }, [cancel]);

  const start = useCallback(async () => {
    before?.();
    wanted.current = true;
    setState('asking');
    const type = typeof MediaRecorder === 'undefined' ? undefined : TYPES.find((one) => MediaRecorder.isTypeSupported(one));
    const stream = type && await navigator.mediaDevices?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch((error: DOMException) => {
      onError(error.name === 'NotAllowedError' ? 'Undone may not use your microphone. Allow it in your browser to record your voice.' : 'No microphone found.');
      return null;
    });
    if (!type || stream === undefined) onError('This browser can’t record your voice.');
    if (!stream) { setState('off'); return; }
    if (!wanted.current) { stream.getTracks().forEach((track) => track.stop()); return; }

    const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 48_000 });
    const parts: Blob[] = [];
    recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
    const sound = new AudioContext();
    const listener = sound.createAnalyser();
    listener.fftSize = 1024;
    sound.createMediaStreamSource(stream).connect(listener);
    const sample = new Float32Array(listener.fftSize);
    const heard: number[] = [];
    const began = performance.now();
    recorder.start(1000);
    const timer = setInterval(() => {
      listener.getFloatTimeDomainData(sample);
      heard.push(Math.min(1, Math.sqrt(sample.reduce((sum, one) => sum + one * one, 0) / sample.length) * 5));
      const past = (performance.now() - began) / 1000;
      setLevels(heard.slice(-90));
      setSeconds(past);
      if (past >= maxSeconds) void stop();
    }, STEP_MS);
    now.current = {
      stop: (keep) => new Promise((done) => {
        clearInterval(timer);
        const long = (performance.now() - began) / 1000;
        recorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop());
          void sound.close();
          if (!keep) { done(null); return; }
          const mime = type.split(';')[0];
          const file = new File(parts, `voice.${mime.split('/')[1]}`, { type: mime });
          done({ file, url: URL.createObjectURL(file), seconds: Math.max(1, Math.round(long)), wave: squeeze(heard) });
        };
        recorder.stop();
      }),
    };
    setState('on');
  }, [onError, stop, maxSeconds, before]);

  useEffect(() => cancel, [cancel]);
  return { state, levels, seconds, recorded, start, stop, cancel };
}
