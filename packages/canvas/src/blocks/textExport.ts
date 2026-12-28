/**
 * Semantic Markdown and plain-text extraction from CanvasDoc documents.
 * Framework-free: runs in browsers, workers, and Node.
 */
import type { BlockObject, CanvasDoc, CanvasObject } from '../core/types.js';
import type { BlockRegistry } from './registry.js';

const byReadingOrder = (a: CanvasObject, b: CanvasObject) =>
  a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function fallbackBlockMarkdown(obj: BlockObject): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const key of ['title', 'markdown', 'text', 'url'] as const) {
    const val = obj.props[key];
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        parts.push(trimmed);
      }
    }
  }
  return parts.join('\n\n');
}

function extractObjectMarkdown(
  obj: CanvasObject,
  registry?: BlockRegistry<unknown>,
): { text: string; hasVisualOnly: boolean } {
  let text = '';
  let hasVisualOnly = false;

  switch (obj.type) {
    case 'text':
      text = obj.text.trim();
      break;
    case 'shape':
    case 'connector':
      text = obj.label.trim();
      if (!text) hasVisualOnly = true;
      break;
    case 'ink':
    case 'media':
      hasVisualOnly = true;
      break;
    case 'frame':
      break;
    case 'block': {
      const def = registry?.get(obj.blockType);
      const normalized = registry
        ? ({ ...obj, props: registry.normalizeBlockProps(obj) } as BlockObject)
        : obj;
      if (def?.toMarkdown) {
        text = def.toMarkdown(normalized).trim();
      } else {
        text = fallbackBlockMarkdown(normalized);
      }
      break;
    }
  }

  const link = obj.meta?.link;
  if (typeof link === 'string' && /^https?:\/\//i.test(link.trim())) {
    const url = link.trim();
    if (!text.includes(url)) {
      text = text ? `${text}\n${url}` : url;
    }
  }

  return { text, hasVisualOnly };
}

export function docToMarkdown(
  doc: CanvasDoc,
  options: { registry?: BlockRegistry<unknown>; includeMissingMediaNote?: boolean } = {},
): string {
  const all = Object.values(doc.objects);
  if (all.length === 0) return '';

  const frames = all.filter((o) => o.type === 'frame').sort(byReadingOrder);
  const frameIds = new Set(frames.map((f) => f.id));
  const sections: string[] = [];
  let hasVisualOnly = false;

  for (const frame of frames) {
    if (frame.type !== 'frame') continue;
    const children = all.filter((o) => o.parentId === frame.id && o.type !== 'frame').sort(byReadingOrder);
    const childTexts: string[] = [];
    for (const child of children) {
      const res = extractObjectMarkdown(child, options.registry);
      if (res.hasVisualOnly) hasVisualOnly = true;
      if (res.text) childTexts.push(res.text);
    }
    const title = frame.title.trim();
    if (title || childTexts.length > 0) {
      const header = title ? `## ${title}` : '';
      sections.push([header, ...childTexts].filter(Boolean).join('\n\n'));
    }
  }

  const topLevel = all
    .filter((o) => o.type !== 'frame' && (!o.parentId || !frameIds.has(o.parentId)))
    .sort(byReadingOrder);

  for (const obj of topLevel) {
    const res = extractObjectMarkdown(obj, options.registry);
    if (res.hasVisualOnly) hasVisualOnly = true;
    if (res.text) sections.push(res.text);
  }

  if (options.includeMissingMediaNote && hasVisualOnly) {
    sections.push('_This note also has drawings or pictures that are not in this copy._');
  }

  return sections.join('\n\n');
}

export function docToPlainText(
  doc: CanvasDoc,
  options: { registry?: BlockRegistry<unknown> } = {},
): string {
  const md = docToMarkdown(doc, { registry: options.registry, includeMissingMediaNote: false });
  if (!md) return '';
  return md
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/`{1,3}([^`]+)`{1,3}/g, '$1')
    .replace(/(\*\*|__|\*|_)(.*?)\1/g, '$2')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
