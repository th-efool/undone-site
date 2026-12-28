/**
 * Lightweight pure-SVG thumbnail generator for CanvasDoc documents.
 * Framework-free: runs in browsers, workers, and Node.
 */
import { boundsOf, unionOf } from '../core/geometry.js';
import { paintOrder } from '../core/order.js';
import type { BlockObject, CanvasDoc, CanvasObject, InkPoint } from '../core/types.js';
import type { BlockRegistry } from './registry.js';

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function downsampleInk(points: readonly InkPoint[], maxPts = 48): readonly InkPoint[] {
  if (points.length <= maxPts) return points;
  const step = (points.length - 1) / (maxPts - 1);
  const out: InkPoint[] = [];
  for (let i = 0; i < maxPts; i += 1) {
    out.push(points[Math.round(i * step)]!);
  }
  return out;
}

function renderThumbObject(obj: CanvasObject, registry?: BlockRegistry<unknown>): string {
  const cx = obj.x + obj.w / 2;
  const cy = obj.y + obj.h / 2;
  const rot = obj.rotation ? ` transform="rotate(${(obj.rotation * 180) / Math.PI} ${cx} ${cy})"` : '';

  switch (obj.type) {
    case 'frame':
      return `<rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="6" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="1.5" stroke-dasharray="4 4"${rot} />`;

    case 'shape': {
      const fill = obj.fill ? xmlEscape(obj.fill) : 'none';
      const stroke = xmlEscape(obj.stroke.color);
      if (obj.kind === 'ellipse') {
        return `<ellipse cx="${cx}" cy="${cy}" rx="${obj.w / 2}" ry="${obj.h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${obj.stroke.width}"${rot} />`;
      }
      if (obj.kind === 'diamond') {
        const pts = `${cx},${obj.y} ${obj.x + obj.w},${cy} ${cx},${obj.y + obj.h} ${obj.x},${cy}`;
        return `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${obj.stroke.width}"${rot} />`;
      }
      return `<rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${obj.stroke.width}"${rot} />`;
    }

    case 'ink': {
      const pts = downsampleInk(obj.points)
        .map(([px, py]) => `${obj.x + px},${obj.y + py}`)
        .join(' ');
      if (!pts) return '';
      return `<polyline points="${pts}" fill="none" stroke="${xmlEscape(obj.stroke.color)}" stroke-width="${Math.max(1.5, obj.stroke.width)}" stroke-linecap="round" stroke-linejoin="round" />`;
    }

    case 'connector': {
      const pts = obj.points.map(([px, py]) => `${obj.x + px},${obj.y + py}`).join(' ');
      if (!pts) return '';
      return `<polyline points="${pts}" fill="none" stroke="${xmlEscape(obj.stroke.color)}" stroke-width="${Math.max(1.5, obj.stroke.width)}" stroke-linecap="round" stroke-linejoin="round" />`;
    }

    case 'text': {
      const lines = obj.text.split('\n').slice(0, 6);
      const tspans = lines
        .map((line, i) => `<tspan x="${obj.x}" dy="${i === 0 ? obj.fontSize : obj.fontSize * 1.25}">${xmlEscape(line.slice(0, 80))}</tspan>`)
        .join('');
      return `<text y="${obj.y}" fill="${xmlEscape(obj.color)}" font-size="${obj.fontSize}" font-family="system-ui, sans-serif"${rot}>${tspans}</text>`;
    }

    case 'media':
      return `<rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="6" fill="rgba(148,163,184,0.16)" stroke="rgba(148,163,184,0.4)" stroke-width="1.5"${rot} />`;

    case 'block': {
      const def = registry?.get(obj.blockType);
      const normalized = registry
        ? ({ ...obj, props: registry.normalizeBlockProps(obj) } as BlockObject)
        : obj;
      if (def?.toThumbnailSvg) {
        const inner = def.toThumbnailSvg(normalized);
        if (inner) return `<g transform="translate(${obj.x} ${obj.y})">${inner}</g>`;
      }
      return `<g${rot}><rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="8" fill="#111827" stroke="#334155" stroke-width="1.5" /><text x="${obj.x + 10}" y="${obj.y + 22}" fill="#e2e8f0" font-size="13" font-family="system-ui, sans-serif">${xmlEscape(obj.blockType)}</text></g>`;
    }
  }
}

export function docToThumbnailSvg(
  doc: CanvasDoc,
  options: { registry?: BlockRegistry<unknown>; padding?: number; background?: boolean } = {},
): string {
  const ordered = paintOrder(doc);
  if (ordered.length === 0) return '';

  const bounds = unionOf(ordered.map(boundsOf));
  if (!bounds) return '';

  const pad = options.padding ?? Math.max(bounds.w, bounds.h, 80) * 0.08;
  const vx = bounds.x - pad;
  const vy = bounds.y - pad;
  const vw = Math.max(1, bounds.w + pad * 2);
  const vh = Math.max(1, bounds.h + pad * 2);

  const bg = options.background
    ? `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${xmlEscape(doc.page.background)}" />`
    : '';
  const body = ordered.map((obj) => renderThumbObject(obj, options.registry)).filter(Boolean);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}">`,
    bg,
    ...body,
    `</svg>`,
  ]
    .filter(Boolean)
    .join('');
}
