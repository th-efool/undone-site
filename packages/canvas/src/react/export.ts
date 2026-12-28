/**
 * Pure SVG string exporter (works in Node and browser) and browser PNG blob exporter.
 */
import { boundsOf, unionOf } from '../core/geometry.js';
import { paintOrder } from '../core/order.js';
import type { CanvasDoc, CanvasObject, FontFamily, Id } from '../core/types.js';
import { resolveConnectorPoints } from './connectors.js';
import {
  arrowheadPath,
  inkOutlinePath,
  shapeSvgPaths,
  sketchPolylinePath,
  strokeDasharray,
} from './geometrySvg.js';

export function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

const FONT_CSS: Record<FontFamily, string> = {
  sans: 'system-ui, -apple-system, sans-serif',
  serif: 'Georgia, serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  hand: '"Comic Sans MS", "Bradley Hand", cursive',
};

function renderObjectSvg(doc: CanvasDoc, obj: CanvasObject): string {
  const cx = obj.x + obj.w / 2;
  const cy = obj.y + obj.h / 2;
  const rot = obj.rotation ? ` transform="rotate(${(obj.rotation * 180) / Math.PI} ${cx} ${cy})"` : '';
  const opacity = obj.opacity < 1 ? ` opacity="${obj.opacity}"` : '';

  switch (obj.type) {
    case 'frame': {
      return [
        `<g${opacity}${rot}>`,
        `  <rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="8" fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.22)" stroke-width="1.5" stroke-dasharray="6 4" />`,
        `  <text x="${obj.x + 8}" y="${obj.y - 8}" fill="#94a3b8" font-size="13" font-family="${FONT_CSS.sans}">${xmlEscape(obj.title)}</text>`,
        `</g>`,
      ].join('\n');
    }

    case 'shape': {
      const { fillPath, strokePaths } = shapeSvgPaths(obj);
      const dash = strokeDasharray(obj.stroke.style, obj.stroke.width);
      const dashAttr = dash ? ` stroke-dasharray="${dash}"` : '';
      const paths = [
        `<path d="${fillPath}" fill="${obj.fill ?? 'none'}" stroke="none" />`,
        ...strokePaths.map(
          (d) =>
            `<path d="${d}" fill="none" stroke="${xmlEscape(obj.stroke.color)}" stroke-width="${obj.stroke.width}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`,
        ),
      ];
      if (obj.label) {
        paths.push(
          `<text x="${obj.w / 2}" y="${obj.h / 2}" fill="${xmlEscape(obj.stroke.color)}" font-size="16" font-family="${FONT_CSS.sans}" text-anchor="middle" dominant-baseline="central">${xmlEscape(obj.label)}</text>`,
        );
      }
      return `<g transform="translate(${obj.x} ${obj.y})${obj.rotation ? ` rotate(${(obj.rotation * 180) / Math.PI} ${obj.w / 2} ${obj.h / 2})` : ''}"${opacity}>\n  ${paths.join('\n  ')}\n</g>`;
    }

    case 'ink': {
      const d = inkOutlinePath(obj.points, obj.stroke.width);
      if (!d) return '';
      return `<g transform="translate(${obj.x} ${obj.y})"${opacity}><path d="${d}" fill="${xmlEscape(obj.stroke.color)}" /></g>`;
    }

    case 'connector': {
      const pts = resolveConnectorPoints(doc, obj);
      if (pts.length < 2) return '';
      const d = sketchPolylinePath(pts, obj.id, obj.stroke.sketch, false);
      const dash = strokeDasharray(obj.stroke.style, obj.stroke.width);
      const dashAttr = dash ? ` stroke-dasharray="${dash}"` : '';
      const startPt = pts[0]!;
      const nextPt = pts[1]!;
      const prevPt = pts[pts.length - 2]!;
      const endPt = pts[pts.length - 1]!;
      const startHead = arrowheadPath(
        { x: startPt[0], y: startPt[1] },
        { x: nextPt[0], y: nextPt[1] },
        obj.start.head,
        obj.stroke.width,
      );
      const endHead = arrowheadPath(
        { x: endPt[0], y: endPt[1] },
        { x: prevPt[0], y: prevPt[1] },
        obj.end.head,
        obj.stroke.width,
      );
      const parts = [
        `<path d="${d}" fill="none" stroke="${xmlEscape(obj.stroke.color)}" stroke-width="${obj.stroke.width}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`,
      ];
      if (startHead) {
        parts.push(
          `<path d="${startHead}" fill="${obj.start.head === 'triangle' || obj.start.head === 'dot' ? xmlEscape(obj.stroke.color) : 'none'}" stroke="${xmlEscape(obj.stroke.color)}" stroke-width="${obj.stroke.width}" stroke-linecap="round" stroke-linejoin="round" />`,
        );
      }
      if (endHead) {
        parts.push(
          `<path d="${endHead}" fill="${obj.end.head === 'triangle' || obj.end.head === 'dot' ? xmlEscape(obj.stroke.color) : 'none'}" stroke="${xmlEscape(obj.stroke.color)}" stroke-width="${obj.stroke.width}" stroke-linecap="round" stroke-linejoin="round" />`,
        );
      }
      if (obj.label) {
        const mid = pts[Math.floor(pts.length / 2)]!;
        parts.push(
          `<text x="${mid[0]}" y="${mid[1] - 8}" fill="${xmlEscape(obj.stroke.color)}" font-size="14" font-family="${FONT_CSS.sans}" text-anchor="middle">${xmlEscape(obj.label)}</text>`,
        );
      }
      return `<g${opacity}>${parts.join('')}</g>`;
    }

    case 'text': {
      const anchor = obj.align === 'center' ? 'middle' : obj.align === 'right' ? 'end' : 'start';
      const tx = obj.align === 'center' ? obj.x + obj.w / 2 : obj.align === 'right' ? obj.x + obj.w : obj.x;
      const lines = obj.text.split('\n');
      const tspans = lines
        .map((line, i) => `<tspan x="${tx}" dy="${i === 0 ? obj.fontSize : obj.fontSize * 1.25}">${xmlEscape(line)}</tspan>`)
        .join('');
      return `<text y="${obj.y}" fill="${xmlEscape(obj.color)}" font-size="${obj.fontSize}" font-family="${FONT_CSS[obj.font]}" text-anchor="${anchor}"${opacity}${rot}>${tspans}</text>`;
    }

    case 'media': {
      const asset = doc.assets[obj.assetId];
      if (asset?.dataUrl && obj.mime.startsWith('image/')) {
        return `<image href="${xmlEscape(asset.dataUrl)}" x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" preserveAspectRatio="xMidYMid meet"${opacity}${rot} />`;
      }
      return `<g${opacity}${rot}><rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="6" fill="#1e293b" stroke="#475569" /><text x="${cx}" y="${cy}" fill="#cbd5e1" font-size="13" font-family="${FONT_CSS.sans}" text-anchor="middle" dominant-baseline="central">${xmlEscape(obj.mime || 'media')}</text></g>`;
    }

    case 'block': {
      return `<g${opacity}${rot}><rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="10" fill="#111827" stroke="#334155" /><text x="${obj.x + 12}" y="${obj.y + 24}" fill="#e2e8f0" font-size="13" font-family="${FONT_CSS.sans}">${xmlEscape(obj.blockType)}</text></g>`;
    }
  }
}

export function exportToSvgString(
  doc: CanvasDoc,
  options: { padding?: number; background?: boolean; selectedIds?: ReadonlySet<Id> } = {},
): string {
  const padding = options.padding ?? 32;
  const includeBg = options.background ?? true;
  const ordered = paintOrder(doc).filter(
    (obj) => !options.selectedIds || options.selectedIds.size === 0 || options.selectedIds.has(obj.id),
  );

  const bounds = unionOf(ordered.map(boundsOf)) ?? { x: 0, y: 0, w: 400, h: 300 };
  const vx = bounds.x - padding;
  const vy = bounds.y - padding;
  const vw = Math.max(1, bounds.w + padding * 2);
  const vh = Math.max(1, bounds.h + padding * 2);

  const body = ordered.map((obj) => renderObjectSvg(doc, obj)).filter(Boolean);
  const bgRect = includeBg
    ? `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${xmlEscape(doc.page.background)}" />`
    : '';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">`,
    bgRect,
    ...body,
    `</svg>`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function exportToPngBlob(
  doc: CanvasDoc,
  options: { scale?: number; padding?: number; background?: boolean; selectedIds?: ReadonlySet<Id> } = {},
): Promise<Blob> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('exportToPngBlob requires a browser DOM environment.');
  }
  const scale = options.scale ?? 2;
  const svg = exportToSvgString(doc, options);
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to rasterize SVG for PNG export.'));
      el.src = url;
    });

    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create 2D context for PNG export.');
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas toBlob returned null.'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
