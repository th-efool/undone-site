'use client';

import clsx from 'clsx';
import { parseCanvasDoc } from '@undone/canvas/core';
import { docToThumbnailSvg } from '@undone/canvas/blocks';
import type { NoteDocument } from '../../models/notes.models';
import styles from './NotePreview.module.css';

/** The few Excalidraw element fields a thumbnail needs. */
export interface SceneElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  isDeleted?: boolean;
  points?: [number, number][];
  text?: string;
  fontSize?: number;
  backgroundColor?: string;
  strokeColor?: string;
  /** Part of a page of tiles, which keep their colours. */
  tile?: unknown;
  tileOf?: string;
}

function Shape({ element: e }: { element: SceneElement }) {
  if (e.points) return <polyline points={e.points.map(([x, y]) => `${e.x + x},${e.y + y}`).join(' ')} />;
  if (e.type === 'ellipse') {
    return <ellipse cx={e.x + e.width / 2} cy={e.y + e.height / 2} rx={e.width / 2} ry={e.height / 2} />;
  }
  if (e.type === 'diamond') {
    const [cx, cy] = [e.x + e.width / 2, e.y + e.height / 2];
    return <polygon points={`${cx},${e.y} ${e.x + e.width},${cy} ${cx},${e.y + e.height} ${e.x},${cy}`} />;
  }
  if (e.type === 'text') {
    const size = e.fontSize ?? 20;
    return (
      <text x={e.x} y={e.y + size} fontSize={size} style={e.tileOf ? { fill: e.strokeColor, fontFamily: 'inherit', fontWeight: 700 } : undefined}>
        {(e.text ?? '').split('\n').map((line, index) => (
          <tspan key={index} x={e.x} dy={index ? size * 1.25 : 0}>
            {line}
          </tspan>
        ))}
      </text>
    );
  }
  if (e.tile) return <rect x={e.x} y={e.y} width={e.width} height={e.height} rx={8} style={{ fill: e.backgroundColor, stroke: 'none' }} />;
  return <rect x={e.x} y={e.y} width={e.width} height={e.height} rx={4} className={e.type === 'image' ? styles.picture : undefined} />;
}

function CanvasDrawing({ elements }: { elements: SceneElement[] }) {
  const boxes = elements.map((e) => {
    const xs = e.points?.map(([x]) => x) ?? [0, e.width];
    const ys = e.points?.map(([, y]) => y) ?? [0, e.height];
    return [e.x + Math.min(...xs), e.y + Math.min(...ys), e.x + Math.max(...xs), e.y + Math.max(...ys)];
  });
  const left = Math.min(...boxes.map((b) => b[0]));
  const top = Math.min(...boxes.map((b) => b[1]));
  const width = Math.max(...boxes.map((b) => b[2])) - left;
  const height = Math.max(...boxes.map((b) => b[3])) - top;
  const pad = Math.max(width, height, 80) * 0.08;

  return (
    <svg viewBox={`${left - pad} ${top - pad} ${width + pad * 2} ${height + pad * 2}`}>
      {elements.map((e) => (
        <g
          key={e.id}
          transform={e.angle ? `rotate(${(e.angle * 180) / Math.PI} ${e.x + e.width / 2} ${e.y + e.height / 2})` : undefined}
        >
          <Shape element={e} />
        </g>
      ))}
    </svg>
  );
}

function BoardColumns({ note }: { note: NoteDocument }) {
  return (
    <div className={styles.board}>
      {(note.kanbanColumns ?? []).slice(0, 4).map((column) => (
        <div key={column.id} className={styles.column}>
          {(note.kanbanCards ?? [])
            .filter((card) => card.column === column.id && !card.archivedAt)
            .slice(0, 4)
            .map((card) => (
              <span key={card.id} />
            ))}
        </div>
      ))}
    </div>
  );
}

/** A sheet of paper showing what is really in the note. A blank note is a blank sheet. */
export function NotePreview({
  note,
  elements,
  doc,
  className,
}: {
  note: NoteDocument;
  elements: SceneElement[];
  doc?: unknown;
  className?: string;
}) {
  const parsedV2 = doc ? parseCanvasDoc(doc) : null;
  const v2Svg = parsedV2?.ok ? docToThumbnailSvg(parsedV2.doc) : '';

  return (
    <div className={clsx(styles.paper, elements.some((e) => e.tile) && styles.tiles, className)} aria-hidden="true">
      {note.contentType === 'kanban' ? (
        <BoardColumns note={note} />
      ) : v2Svg ? (
        <div dangerouslySetInnerHTML={{ __html: v2Svg }} />
      ) : (
        elements.length > 0 && <CanvasDrawing elements={elements} />
      )}
    </div>
  );
}
