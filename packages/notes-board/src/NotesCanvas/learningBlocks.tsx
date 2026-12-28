'use client';

import React, { useState } from 'react';
import type { BlockDefinition } from '@undone/canvas/blocks';
import type { CanvasDoc, Id } from '@undone/canvas/core';

function xmlEsc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

// ============================================================================
// 1. Flashcard Block (Active Recall)
// ============================================================================

export type FlashcardMastery = 'new' | 'learning' | 'mastered';

export interface FlashcardBlockProps extends Record<string, unknown> {
  front: string;
  back: string;
  mastery: FlashcardMastery;
  flipped?: boolean;
  sourceChunkId?: string;
}

const MASTERY_CYCLE: Record<FlashcardMastery, FlashcardMastery> = {
  new: 'learning',
  learning: 'mastered',
  mastered: 'new',
};

const MASTERY_COLOR: Record<FlashcardMastery, string> = {
  new: '#94a3b8',
  learning: '#facc15',
  mastered: '#4ade80',
};

export const flashcardBlock: BlockDefinition<FlashcardBlockProps, React.ReactNode> = {
  type: 'undone:flashcard',
  label: 'Flashcard',
  defaultSize: { w: 320, h: 190 },
  defaultProps: () => ({
    front: '',
    back: '',
    mastery: 'new',
    flipped: false,
  }),
  normalizeProps: (raw) => ({
    front: typeof raw.front === 'string' ? raw.front : '',
    back: typeof raw.back === 'string' ? raw.back : '',
    mastery:
      raw.mastery === 'learning' || raw.mastery === 'mastered' ? raw.mastery : 'new',
    flipped: raw.flipped === true,
    ...(typeof raw.sourceChunkId === 'string' && raw.sourceChunkId
      ? { sourceChunkId: raw.sourceChunkId }
      : {}),
  }),
  interaction: 'always',
  render: (ctx) => {
    const { front, back, mastery, flipped } = ctx.object.props;

    if (ctx.editing) {
      return (
        <div
          style={{
            width: '100%',
            height: '100%',
            padding: 12,
            borderRadius: 10,
            background: '#0f172a',
            border: '1px solid #334155',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            boxSizing: 'border-box',
          }}
        >
          <input
            autoFocus
            aria-label="Flashcard front"
            placeholder="Question / Prompt"
            defaultValue={front}
            onChange={(e) => ctx.updateProps({ front: e.target.value })}
            style={{
              background: '#1e293b',
              color: '#f8fafc',
              border: '1px solid #475569',
              borderRadius: 6,
              padding: '5px 8px',
              fontSize: 13,
            }}
          />
          <textarea
            aria-label="Flashcard back"
            placeholder="Answer / Explanation"
            defaultValue={back}
            onChange={(e) => ctx.updateProps({ back: e.target.value })}
            style={{
              flex: 1,
              background: '#1e293b',
              color: '#e2e8f0',
              border: '1px solid #475569',
              borderRadius: 6,
              padding: 8,
              fontSize: 13,
              resize: 'none',
            }}
          />
        </div>
      );
    }

    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: 14,
          borderRadius: 10,
          background: flipped ? '#172554' : '#111827',
          border: `1px solid ${MASTERY_COLOR[mastery]}`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 8,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', color: '#94a3b8' }}>
            {flipped ? 'Answer' : 'Question'}
          </span>
          <button
            type="button"
            aria-label={`Mastery: ${mastery}`}
            onClick={() => ctx.updateProps({ mastery: MASTERY_CYCLE[mastery] })}
            style={{
              padding: '2px 8px',
              borderRadius: 999,
              border: `1px solid ${MASTERY_COLOR[mastery]}`,
              background: 'transparent',
              color: MASTERY_COLOR[mastery],
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            {mastery}
          </button>
        </div>

        <div style={{ fontSize: 14, color: '#f8fafc', whiteSpace: 'pre-wrap', lineHeight: 1.4, overflow: 'auto' }}>
          {flipped ? back || 'No answer yet' : front || 'Double-click to add question'}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={() => ctx.updateProps({ flipped: !flipped })}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              border: '1px solid #38bdf8',
              background: 'rgba(56, 189, 248, 0.14)',
              color: '#e0f2fe',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Flip
          </button>
        </div>
      </div>
    );
  },
  toMarkdown: (obj) => {
    const q = obj.props.front.trim();
    const a = obj.props.back.trim();
    return [q ? `**Q:** ${q}` : '', a ? `**A:** ${a}` : ''].filter(Boolean).join('\n\n');
  },
  toThumbnailSvg: (obj) => {
    const q = obj.props.front.trim() || 'Flashcard';
    return `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" rx="8" fill="#111827" stroke="${MASTERY_COLOR[obj.props.mastery]}" stroke-width="1.5" /><text x="12" y="26" fill="#f8fafc" font-size="13" font-family="system-ui, sans-serif">${xmlEsc(q.slice(0, 36))}</text>`;
  },
};

// ============================================================================
// 2. Micro-Lesson Chunk Block
// ============================================================================

export interface ChunkBlockProps extends Record<string, unknown> {
  cohortId: string;
  lessonId?: string;
  chunkId: string;
  title: string;
  summary?: string;
  timestampSec?: number;
}

export function chunkDeepLink(props: Pick<ChunkBlockProps, 'cohortId' | 'lessonId' | 'chunkId' | 'timestampSec'>): string {
  const params = new URLSearchParams();
  if (props.cohortId) params.set('cohort', props.cohortId);
  if (props.lessonId) params.set('lesson', props.lessonId);
  if (props.chunkId) params.set('chunk', props.chunkId);
  if (typeof props.timestampSec === 'number' && Number.isFinite(props.timestampSec) && props.timestampSec >= 0) {
    params.set('t', String(Math.floor(props.timestampSec)));
  }
  const qs = params.toString();
  return qs ? `/play?${qs}` : '';
}

export const chunkBlock: BlockDefinition<ChunkBlockProps, React.ReactNode> = {
  type: 'undone:chunk',
  label: 'Lesson Chunk',
  defaultSize: { w: 360, h: 150 },
  defaultProps: () => ({ cohortId: '', chunkId: '', title: 'Micro-lesson' }),
  normalizeProps: (raw) => ({
    cohortId: typeof raw.cohortId === 'string' ? raw.cohortId : '',
    ...(typeof raw.lessonId === 'string' && raw.lessonId ? { lessonId: raw.lessonId } : {}),
    chunkId: typeof raw.chunkId === 'string' ? raw.chunkId : '',
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'Micro-lesson',
    ...(typeof raw.summary === 'string' ? { summary: raw.summary } : {}),
    ...(typeof raw.timestampSec === 'number' && Number.isFinite(raw.timestampSec)
      ? { timestampSec: raw.timestampSec }
      : {}),
  }),
  interaction: 'edit-only',
  render: (ctx) => {
    const href = chunkDeepLink(ctx.object.props);
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: 14,
          borderRadius: 10,
          background: '#0f172a',
          border: '1px solid #38bdf8',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 6,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 600, color: '#f8fafc' }}>
          {ctx.object.props.title}
        </div>
        {ctx.object.props.summary && (
          <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.4, overflow: 'hidden' }}>
            {ctx.object.props.summary}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: '#94a3b8' }}>Lesson Chunk</span>
          {href && (
            <a href={href} style={{ fontSize: 12, color: '#38bdf8', pointerEvents: 'auto' }}>
              Jump to lesson
            </a>
          )}
        </div>
      </div>
    );
  },
  toMarkdown: (obj) => {
    const href = chunkDeepLink(obj.props);
    const parts = [`### ${obj.props.title.trim()}`];
    if (obj.props.summary?.trim()) parts.push(obj.props.summary.trim());
    if (href) parts.push(`[Open lesson](${href})`);
    return parts.join('\n\n');
  },
  toThumbnailSvg: (obj) =>
    `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" rx="8" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5" /><text x="12" y="26" fill="#f8fafc" font-size="13" font-family="system-ui, sans-serif">${xmlEsc(obj.props.title.slice(0, 36))}</text>`,
};

// ============================================================================
// 3. Inline Mini-Kanban Block
// ============================================================================

export interface MiniKanbanItem {
  id: string;
  text: string;
  done?: boolean;
}

export interface MiniKanbanColumn {
  id: string;
  title: string;
  items: MiniKanbanItem[];
}

export interface MiniKanbanBlockProps extends Record<string, unknown> {
  title: string;
  columns: MiniKanbanColumn[];
}

const DEFAULT_COLUMNS = (): MiniKanbanColumn[] => [
  { id: 'todo', title: 'To Do', items: [] },
  { id: 'done', title: 'Done', items: [] },
];

export const miniKanbanBlock: BlockDefinition<MiniKanbanBlockProps, React.ReactNode> = {
  type: 'undone:mini-kanban',
  label: 'Task Board',
  defaultSize: { w: 420, h: 220 },
  defaultProps: () => ({ title: 'Study Tasks', columns: DEFAULT_COLUMNS() }),
  normalizeProps: (raw) => ({
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'Study Tasks',
    columns: Array.isArray(raw.columns)
      ? raw.columns.map((col: any, idx) => ({
          id: typeof col?.id === 'string' ? col.id : `col-${idx}`,
          title: typeof col?.title === 'string' ? col.title : 'Column',
          items: Array.isArray(col?.items)
            ? col.items.map((item: any, j: number) => ({
                id: typeof item?.id === 'string' ? item.id : `item-${j}`,
                text: typeof item?.text === 'string' ? item.text : '',
                done: item?.done === true,
              }))
            : [],
        }))
      : DEFAULT_COLUMNS(),
  }),
  interaction: 'always',
  render: (ctx) => {
    const [draft, setDraft] = useState('');
    const { title, columns } = ctx.object.props;

    const toggleItem = (colId: string, itemId: string) => {
      const nextCols = columns.map((col) =>
        col.id !== colId
          ? col
          : {
              ...col,
              items: col.items.map((it) => (it.id === itemId ? { ...it, done: !it.done } : it)),
            },
      );
      ctx.updateProps({ columns: nextCols });
    };

    const addItem = () => {
      const text = draft.trim();
      if (!text || columns.length === 0) return;
      const first = columns[0]!;
      const nextCols = columns.map((col, idx) =>
        idx !== 0
          ? col
          : {
              ...col,
              items: [...col.items, { id: `t_${Date.now()}`, text, done: false }],
            },
      );
      ctx.updateProps({ columns: nextCols });
      setDraft('');
      void first;
    };

    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: 12,
          borderRadius: 10,
          background: '#111827',
          border: '1px solid #334155',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 600, color: '#f8fafc' }}>{title}</div>
        <div style={{ display: 'flex', gap: 8, flex: 1, overflow: 'auto' }}>
          {columns.map((col) => (
            <div
              key={col.id}
              style={{
                flex: 1,
                minWidth: 120,
                background: '#1e293b',
                borderRadius: 6,
                padding: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8' }}>{col.title}</div>
              {col.items.map((item) => (
                <label
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    color: item.done ? '#64748b' : '#e2e8f0',
                    textDecoration: item.done ? 'line-through' : 'none',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(item.done)}
                    onChange={() => toggleItem(col.id, item.id)}
                  />
                  <span>{item.text}</span>
                </label>
              ))}
            </div>
          ))}
        </div>
        {!ctx.readOnly && (
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              aria-label="New task item"
              placeholder="Add task..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.stopPropagation();
                  addItem();
                }
              }}
              style={{
                flex: 1,
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #475569',
                borderRadius: 6,
                padding: '4px 8px',
                fontSize: 12,
              }}
            />
            <button
              type="button"
              onClick={addItem}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid #38bdf8',
                background: 'rgba(56, 189, 248, 0.16)',
                color: '#e0f2fe',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Add
            </button>
          </div>
        )}
      </div>
    );
  },
  toMarkdown: (obj) => {
    const lines = [`### ${obj.props.title.trim()}`];
    for (const col of obj.props.columns) {
      lines.push(`#### ${col.title}`);
      for (const item of col.items) {
        lines.push(`- [${item.done ? 'x' : ' '}] ${item.text}`);
      }
    }
    return lines.join('\n');
  },
  toThumbnailSvg: (obj) =>
    `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" rx="8" fill="#111827" stroke="#334155" stroke-width="1.5" /><text x="12" y="26" fill="#f8fafc" font-size="13" font-family="system-ui, sans-serif">${xmlEsc(obj.props.title.slice(0, 36))}</text>`,
};

// ============================================================================
// 4. Backlink Block ([[Note]] Spatial Graph)
// ============================================================================

export interface BacklinkBlockProps extends Record<string, unknown> {
  noteId: string;
  title: string;
  excerpt?: string;
}

export const backlinkBlock: BlockDefinition<BacklinkBlockProps, React.ReactNode> = {
  type: 'undone:backlink',
  label: 'Note Link',
  defaultSize: { w: 280, h: 110 },
  defaultProps: () => ({ noteId: '', title: 'Linked Note', excerpt: '' }),
  normalizeProps: (raw) => ({
    noteId: typeof raw.noteId === 'string' ? raw.noteId : '',
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'Linked Note',
    ...(typeof raw.excerpt === 'string' ? { excerpt: raw.excerpt } : {}),
  }),
  interaction: 'edit-only',
  render: (ctx) => {
    const { noteId, title, excerpt } = ctx.object.props;
    if (ctx.editing) {
      return (
        <div
          style={{
            width: '100%',
            height: '100%',
            padding: 12,
            borderRadius: 10,
            background: '#0f172a',
            border: '1px solid #475569',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            boxSizing: 'border-box',
          }}
        >
          <input
            autoFocus
            aria-label="Linked note title"
            placeholder="Note title"
            defaultValue={title}
            onChange={(e) => ctx.updateProps({ title: e.target.value })}
            style={{
              background: '#1e293b',
              color: '#f8fafc',
              border: '1px solid #475569',
              borderRadius: 6,
              padding: '4px 8px',
              fontSize: 13,
            }}
          />
          <input
            aria-label="Linked note id"
            placeholder="Note ID"
            defaultValue={noteId}
            onChange={(e) => ctx.updateProps({ noteId: e.target.value })}
            style={{
              background: '#1e293b',
              color: '#94a3b8',
              border: '1px solid #475569',
              borderRadius: 6,
              padding: '4px 8px',
              fontSize: 12,
            }}
          />
        </div>
      );
    }

    const href = noteId ? `/notes?note=${encodeURIComponent(noteId)}` : '';
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: 14,
          borderRadius: 10,
          background: '#0f172a',
          border: '1px solid #c084fc',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 4,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 600, color: '#e9d5ff' }}>
          [[{title}]]
        </div>
        {excerpt && (
          <div style={{ fontSize: 12, color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {excerpt}
          </div>
        )}
        {href && (
          <a href={href} style={{ fontSize: 12, color: '#c084fc', pointerEvents: 'auto' }}>
            Open note
          </a>
        )}
      </div>
    );
  },
  toMarkdown: (obj) => `[[${obj.props.title.trim()}]]`,
  toThumbnailSvg: (obj) =>
    `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" rx="8" fill="#0f172a" stroke="#c084fc" stroke-width="1.5" /><text x="12" y="26" fill="#e9d5ff" font-size="13" font-family="system-ui, sans-serif">[[${xmlEsc(obj.props.title.slice(0, 32))}]]</text>`,
};

export const LEARNING_BLOCKS: ReadonlyArray<BlockDefinition<any, React.ReactNode>> = [
  flashcardBlock,
  chunkBlock,
  miniKanbanBlock,
  backlinkBlock,
];

// ============================================================================
// Pure Knowledge Graph & Recall Extractors
// ============================================================================

export interface ExtractedFlashcard {
  id: Id;
  front: string;
  back: string;
  mastery: FlashcardMastery;
  sourceChunkId?: string;
}

export function extractFlashcards(doc: CanvasDoc): ExtractedFlashcard[] {
  const out: ExtractedFlashcard[] = [];
  for (const obj of Object.values(doc.objects)) {
    if (obj.type !== 'block' || obj.blockType !== 'undone:flashcard') continue;
    const props = flashcardBlock.normalizeProps!(obj.props);
    out.push({
      id: obj.id,
      front: props.front,
      back: props.back,
      mastery: props.mastery,
      ...(props.sourceChunkId ? { sourceChunkId: props.sourceChunkId } : {}),
    });
  }
  return out;
}

export interface ExtractedBacklink {
  objectId: Id;
  noteId: string | null;
  title: string;
}

const WIKILINK_RE = /\[\[([^\]]+)\]\]/g;

export function extractBacklinks(doc: CanvasDoc): ExtractedBacklink[] {
  const seen = new Set<string>();
  const out: ExtractedBacklink[] = [];

  const push = (objectId: Id, noteId: string | null, rawTitle: string) => {
    const title = rawTitle.trim();
    if (!title) return;
    const key = `${noteId ?? ''}::${title.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ objectId, noteId, title });
  };

  for (const obj of Object.values(doc.objects)) {
    if (obj.type === 'block' && obj.blockType === 'undone:backlink') {
      const props = backlinkBlock.normalizeProps!(obj.props);
      push(obj.id, props.noteId || null, props.title);
      continue;
    }

    const texts: string[] = [];
    if (obj.type === 'text') texts.push(obj.text);
    else if (obj.type === 'block') {
      for (const key of ['title', 'body', 'markdown', 'text'] as const) {
        if (typeof obj.props[key] === 'string') texts.push(obj.props[key] as string);
      }
    }
    for (const t of texts) {
      for (const match of t.matchAll(WIKILINK_RE)) {
        if (match[1]) push(obj.id, null, match[1]);
      }
    }
  }

  return out;
}
