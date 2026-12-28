import React from 'react';
import type { BlockDefinition } from './registry.js';

export function safeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

function xmlEsc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export interface EmbedBlockProps extends Record<string, unknown> {
  url: string;
  title?: string;
}

export const embedBlock: BlockDefinition<EmbedBlockProps, React.ReactNode> = {
  type: 'embed',
  label: 'Embed Link',
  defaultSize: { w: 360, h: 120 },
  defaultProps: () => ({ url: '', title: '' }),
  normalizeProps: (raw) => ({
    url: typeof raw.url === 'string' ? raw.url : '',
    title: typeof raw.title === 'string' ? raw.title : '',
  }),
  interaction: 'edit-only',
  render: (ctx) => {
    const safeUrl = safeHttpUrl(ctx.object.props.url);
    const title = (ctx.object.props.title ?? '').trim() || safeUrl || 'Empty embed';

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
            aria-label="Embed title"
            placeholder="Title (optional)"
            defaultValue={ctx.object.props.title ?? ''}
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
            autoFocus
            aria-label="Embed URL"
            placeholder="https://..."
            defaultValue={ctx.object.props.url}
            onChange={(e) => ctx.updateProps({ url: e.target.value })}
            style={{
              background: '#1e293b',
              color: '#38bdf8',
              border: '1px solid #475569',
              borderRadius: 6,
              padding: '4px 8px',
              fontSize: 13,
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
          justifyContent: 'center',
          gap: 6,
          fontFamily: 'system-ui, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 600, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {title}
        </div>
        {safeUrl ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: 12, color: '#38bdf8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', pointerEvents: 'auto' }}
          >
            {safeUrl}
          </a>
        ) : (
          <span style={{ fontSize: 12, color: '#64748b' }}>Double-click to add an https:// link</span>
        )}
      </div>
    );
  },
  toMarkdown: (obj) => {
    const safeUrl = safeHttpUrl(obj.props.url);
    const title = (obj.props.title ?? '').trim();
    if (!safeUrl) return title;
    return title ? `[${title}](${safeUrl})` : safeUrl;
  },
  toThumbnailSvg: (obj) => {
    const label = (obj.props.title ?? '').trim() || safeHttpUrl(obj.props.url) || 'Embed';
    return `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" rx="8" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5" /><text x="12" y="28" fill="#e2e8f0" font-size="13" font-family="system-ui, sans-serif">${xmlEsc(label.slice(0, 40))}</text>`;
  },
};

export interface NoteCardProps extends Record<string, unknown> {
  title: string;
  body: string;
}

export const noteCardBlock: BlockDefinition<NoteCardProps, React.ReactNode> = {
  type: 'note-card',
  label: 'Note Card',
  defaultSize: { w: 320, h: 180 },
  defaultProps: () => ({ title: '', body: '' }),
  normalizeProps: (raw) => ({
    title: typeof raw.title === 'string' ? raw.title : '',
    body: typeof raw.body === 'string' ? raw.body : '',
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
            background: '#111827',
            border: '1px solid #334155',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            boxSizing: 'border-box',
          }}
        >
          <input
            aria-label="Card title"
            placeholder="Card title"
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
            aria-label="Card body"
            placeholder="Write notes..."
            defaultValue={ctx.object.props.body}
            onChange={(e) => ctx.updateProps({ body: e.target.value })}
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
          background: '#111827',
          border: '1px solid #334155',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          fontFamily: 'system-ui, sans-serif',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        {ctx.object.props.title && (
          <div style={{ fontSize: 15, fontWeight: 600, color: '#f8fafc' }}>
            {ctx.object.props.title}
          </div>
        )}
        <div style={{ fontSize: 13, color: '#cbd5e1', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
          {ctx.object.props.body || (!ctx.object.props.title ? 'Double-click to write...' : '')}
        </div>
      </div>
    );
  },
  toMarkdown: (obj) => {
    const parts: string[] = [];
    if (obj.props.title.trim()) parts.push(`### ${obj.props.title.trim()}`);
    if (obj.props.body.trim()) parts.push(obj.props.body.trim());
    return parts.join('\n\n');
  },
  toThumbnailSvg: (obj) => {
    const title = obj.props.title.trim() || 'Note Card';
    return `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" rx="8" fill="#111827" stroke="#475569" stroke-width="1.5" /><text x="12" y="26" fill="#f8fafc" font-size="14" font-family="system-ui, sans-serif">${xmlEsc(title.slice(0, 36))}</text>`;
  },
};

export const BUILTIN_BLOCKS: ReadonlyArray<BlockDefinition<any, React.ReactNode>> = [
  embedBlock,
  noteCardBlock,
];
