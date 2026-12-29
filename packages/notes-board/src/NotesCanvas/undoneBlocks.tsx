'use client';

import React from 'react';
import {
  BUILTIN_BLOCKS,
  createBlockRegistry,
  createReactBlockRenderer,
  safeHttpUrl,
  type BlockDefinition,
} from '@undone/canvas/blocks';
import { flatten, TILE } from '../NotesTiles/tile';
import { LEARNING_BLOCKS } from './learningBlocks';

function xmlEsc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export interface MarkdownBlockProps extends Record<string, unknown> {
  title: string;
  markdown: string;
}

export const markdownBlock: BlockDefinition<MarkdownBlockProps, React.ReactNode> = {
  type: 'undone:markdown',
  label: 'Markdown Note',
  defaultSize: { w: 340, h: 200 },
  defaultProps: () => ({ title: '', markdown: '' }),
  normalizeProps: (raw) => ({
    title: typeof raw.title === 'string' ? raw.title : '',
    markdown: typeof raw.markdown === 'string' ? raw.markdown : '',
  }),
  interaction: 'edit-only',
  render: (ctx) => {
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
            aria-label="Markdown title"
            placeholder="Heading"
            defaultValue={ctx.object.props.title}
            onChange={(e) => ctx.updateProps({ title: e.target.value })}
            style={{
              background: '#1e293b',
              color: '#f8fafc',
              border: '1px solid #475569',
              borderRadius: 6,
              padding: '4px 8px',
              fontSize: 14,
              fontWeight: 600,
            }}
          />
          <textarea
            autoFocus
            aria-label="Markdown body"
            placeholder="Write Markdown notes..."
            defaultValue={ctx.object.props.markdown}
            onChange={(e) => ctx.updateProps({ markdown: e.target.value })}
            style={{
              flex: 1,
              background: '#1e293b',
              color: '#e2e8f0',
              border: '1px solid #475569',
              borderRadius: 6,
              padding: 8,
              fontSize: 13,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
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
          background: '#0f172a',
          border: '1px solid #334155',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          overflow: 'auto',
          boxSizing: 'border-box',
        }}
      >
        {ctx.object.props.title && (
          <div style={{ fontSize: 15, fontWeight: 600, color: '#f8fafc' }}>
            {ctx.object.props.title}
          </div>
        )}
        <div style={{ fontSize: 13, color: '#cbd5e1', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
          {ctx.object.props.markdown || (!ctx.object.props.title ? 'Double-click to write Markdown...' : '')}
        </div>
      </div>
    );
  },
  toMarkdown: (obj) => {
    const parts: string[] = [];
    if (obj.props.title.trim()) parts.push(`### ${obj.props.title.trim()}`);
    if (obj.props.markdown.trim()) parts.push(obj.props.markdown.trim());
    return parts.join('\n\n');
  },
  toThumbnailSvg: (obj) => {
    const label = obj.props.title.trim() || 'Markdown';
    return `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" rx="8" fill="#0f172a" stroke="#475569" stroke-width="1.5" /><text x="12" y="26" fill="#f8fafc" font-size="14" font-family="system-ui, sans-serif">${xmlEsc(label.slice(0, 36))}</text>`;
  },
};

export interface CaptureBlockProps extends Record<string, unknown> {
  title?: string;
  quote?: string;
  caption?: string;
  link?: string;
}

function safeCaptureHref(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('/play?') || trimmed.startsWith('/play#')) return trimmed;
  return safeHttpUrl(trimmed);
}

export const captureBlock: BlockDefinition<CaptureBlockProps, React.ReactNode> = {
  type: 'undone:capture',
  label: 'Lesson Capture',
  defaultSize: { w: 420, h: 140 },
  defaultProps: () => ({ title: '', quote: '', caption: '', link: '' }),
  normalizeProps: (raw) => ({
    title: typeof raw.title === 'string' ? raw.title : '',
    quote: typeof raw.quote === 'string' ? raw.quote : '',
    caption: typeof raw.caption === 'string' ? raw.caption : '',
    link: typeof raw.link === 'string' ? raw.link : '',
  }),
  interaction: 'edit-only',
  render: (ctx) => {
    const href = safeCaptureHref(ctx.object.props.link);
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: 14,
          borderRadius: 10,
          background: '#111827',
          border: '1px solid #38bdf8',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 6,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        {ctx.object.props.title && (
          <div style={{ fontSize: 13, fontWeight: 600, color: '#38bdf8' }}>
            {ctx.object.props.title}
          </div>
        )}
        <div style={{ fontSize: 14, color: '#f1f5f9', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
          {ctx.object.props.quote || 'Lesson capture'}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#94a3b8' }}>
          <span>{ctx.object.props.caption}</span>
          {href && (
            <a href={href} style={{ color: '#38bdf8', pointerEvents: 'auto' }}>
              Open lesson
            </a>
          )}
        </div>
      </div>
    );
  },
  toMarkdown: (obj) => {
    const parts: string[] = [];
    if (obj.props.title?.trim()) parts.push(`**${obj.props.title.trim()}**`);
    if (obj.props.quote?.trim()) parts.push(`> ${obj.props.quote.trim()}`);
    if (obj.props.caption?.trim()) parts.push(`_${obj.props.caption.trim()}_`);
    const href = safeCaptureHref(obj.props.link);
    if (href) parts.push(href);
    return parts.join('\n\n');
  },
  toThumbnailSvg: (obj) => {
    const label = obj.props.title?.trim() || 'Lesson Capture';
    return `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" rx="8" fill="#111827" stroke="#38bdf8" stroke-width="1.5" /><text x="12" y="26" fill="#38bdf8" font-size="13" font-family="system-ui, sans-serif">${xmlEsc(label.slice(0, 36))}</text>`;
  },
};

/** A piece of a tile page in this editor, which happens when a lesson adds something to the page. Shown, not edited. */
export const tileBlock: BlockDefinition<{ tile: unknown; markdown: string }, React.ReactNode> = {
  type: TILE,
  label: 'Tile',
  defaultSize: { w: 300, h: 120 },
  defaultProps: () => ({ tile: null, markdown: '' }),
  normalizeProps: (raw) => ({ tile: raw.tile, markdown: typeof raw.markdown === 'string' ? raw.markdown : '' }),
  render: (ctx) => {
    const flat = flatten(ctx.object);
    return (
      <div style={{ width: '100%', height: '100%', boxSizing: 'border-box', padding: '12px 20px', borderRadius: 20, overflow: 'hidden', whiteSpace: 'pre-wrap', font: '500 16px/1.25 system-ui, sans-serif', background: flat?.fill, color: flat?.color }}>
        {flat?.lines.join('\n')}
      </div>
    );
  },
  toMarkdown: (obj) => obj.props.markdown,
  toThumbnailSvg: (obj) => `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" rx="20" fill="${flatten(obj)?.fill ?? '#fff'}" />`,
};

export const UNDONE_BLOCK_REGISTRY = createBlockRegistry<React.ReactNode>([
  ...BUILTIN_BLOCKS,
  markdownBlock,
  captureBlock,
  tileBlock,
  ...LEARNING_BLOCKS,
]);

export const undoneBlockRenderer = createReactBlockRenderer(UNDONE_BLOCK_REGISTRY);
