'use client';

import { useState } from 'react';
import { Play } from 'lucide-react';
import type { FilePart } from '../../../shared/chat';
import { albumOf } from './albumRows';
import styles from './Album.module.css';

function Picture({ file, onView }: { file: FilePart; onView: () => void }) {
  // The one I picked stays on screen when the server gives it another address.
  const [url] = useState(file.url);
  const [state, setState] = useState<'loading' | 'here' | 'gone'>('loading');
  const video = file.type.startsWith('video/');
  return (
    <button type="button" className={styles.picture} data-state={state} aria-label={video ? 'Play the video' : 'Open the photo'} onClick={onView}>
      {state === 'gone' ? <span>This {video ? 'video' : 'photo'} didn’t load</span> : video
        ? <video src={`${url}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} onLoadedData={() => setState('here')} onError={() => setState('gone')} />
        // eslint-disable-next-line @next/next/no-img-element -- behind a sign-in, and shown before it is uploaded
        : <img src={url} alt="" loading="lazy" decoding="async" draggable={false} onLoad={() => setState('here')} onError={() => setState('gone')} />}
      {video && state !== 'gone' && <i><Play aria-hidden="true" /></i>}
    </button>
  );
}

/** Photos and videos of one message, edge to edge. */
export function Album({ files, progress, onView }: { files: FilePart[]; progress?: number; onView: (fileId: string) => void }) {
  const rows = albumOf(files);
  const width = files.length === 1 ? Math.round(Math.min(340, 400 * rows[0].ratio)) : 380;
  return (
    <div className={styles.album} style={{ width }}>
      {rows.map(({ ratio, cells }) => (
        <div key={cells[0].index} className={styles.row} style={{ aspectRatio: ratio }}>
          {cells.map(({ file, index, ratio: share }) => <div key={index} style={{ flex: share }}><Picture file={file} onView={() => onView(file.id)} /></div>)}
        </div>
      ))}
      {progress !== undefined && <i className={styles.progress} role="progressbar" aria-label="Sending" aria-valuenow={Math.round(progress * 100)}><b style={{ transform: `scaleX(${progress})` }} /></i>}
    </div>
  );
}
