'use client';

import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCw, ZoomIn } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { WHOLE, moved, paint, turned, type Crop } from './crop';
import styles from './Sheets.module.css';

const SIZE = 512;
const STEPS: Record<string, [number, number]> = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] };

/** Picks a photo, moves it about in a circle, and hands over a small square one. */
export function PhotoSheet({ has, busy, onSave, onRemove, onClose }: { has: boolean; busy: boolean; onSave: (photo: Blob) => void; onRemove: () => void; onClose: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>(WHOLE);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => { if (image && canvas.current) paint(canvas.current, image, crop); }, [image, crop]);

  const take = async (picked: File | undefined) => {
    if (!picked) return;
    setProblem(null);
    const next = new Image();
    next.src = URL.createObjectURL(picked);
    try {
      await next.decode();
      setCrop(WHOLE);
      setImage(next);
    } catch {
      setProblem('We can’t open that file. A JPG, PNG or WebP works.');
    } finally {
      URL.revokeObjectURL(next.src);
    }
  };
  const save = () => {
    const small = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
    paint(small, image!, crop);
    small.toBlob((blob) => (blob ? onSave(blob) : setProblem('That didn’t work. Try another photo.')), 'image/webp', 0.9);
  };
  const drag = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { width } = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.movementX / width, event.movementY / width];
    setCrop((now) => moved(image!, now, x, y));
  };

  return (
    <PaperSheet
      title="Your photo" size="medium" onClose={onClose}
      footer={image
        ? <><button type="button" className={paper.soft} onClick={() => file.current?.click()}>Another one</button><button type="button" className={paper.main} disabled={busy} onClick={save}>Use it</button></>
        : has && <button type="button" className={paper.soft} disabled={busy} onClick={onRemove}>Take my photo away</button>}
    >
      <input ref={file} type="file" accept="image/*" hidden onChange={(event) => { void take(event.target.files?.[0]); event.target.value = ''; }} />
      <div
        className={styles.crop} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); void take(event.dataTransfer.files[0]); }}
      >
        {image ? (
          <>
            <div className={styles.round}>
              <canvas
                ref={canvas} width={560} height={560} tabIndex={0} role="img" aria-label="Your photo. Move it with the arrow keys"
                onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={drag}
                onKeyDown={(event) => { const step = STEPS[event.key]; if (step) { event.preventDefault(); setCrop((now) => moved(image, now, ...step)); } }}
              />
            </div>
            <div className={styles.zoom}>
              <ZoomIn aria-hidden="true" />
              <input type="range" min={1} max={4} step={0.01} value={crop.zoom} aria-label="Zoom" onChange={(event) => { const zoom = Number(event.target.value); setCrop((now) => moved(image, { ...now, zoom }, 0, 0)); }} />
              <button type="button" aria-label="Turn it" onClick={() => setCrop(turned)}><RotateCw aria-hidden="true" /></button>
            </div>
          </>
        ) : (
          <button type="button" className={`${styles.round} ${styles.drop}`} data-over={over || undefined} onClick={() => file.current?.click()}>
            <ImagePlus aria-hidden="true" /><span>Pick a photo</span><small>or drop one here</small>
          </button>
        )}
        {problem && <p className={paper.quiet} role="alert">{problem}</p>}
      </div>
    </PaperSheet>
  );
}
