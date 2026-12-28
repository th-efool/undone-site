/**
 * One-way import of an Excalidraw scene. Ids are kept, so anything that refers to an element by id
 * (bindings, frames, host metadata) still finds it. Excalidraw `customData`, `link` and `groupIds`
 * are kept in `meta`.
 */
import {
  SCHEMA_VERSION,
  type Arrowhead,
  type Asset,
  type CanvasDoc,
  type CanvasObject,
  type FontFamily,
  type Page,
  type Stroke,
  type TextAlign,
} from '../core/types.js';

export interface ExcalidrawScene {
  elements: readonly unknown[];
  appState?: Record<string, unknown> | null;
  files?: Record<string, unknown> | null;
}

export interface ImportReport {
  converted: number;
  skipped: Array<{ id: string; type: string; reason: string }>;
}

type Raw = Record<string, unknown>;

const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const str = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);

const FONTS: Record<number, FontFamily> = { 1: 'hand', 2: 'sans', 3: 'mono', 5: 'hand', 6: 'sans', 7: 'sans', 8: 'mono' };
const ALIGNS = new Set<TextAlign>(['left', 'center', 'right']);
const HEADS: Record<string, Arrowhead> = {
  arrow: 'arrow',
  triangle: 'triangle',
  triangle_outline: 'triangle',
  diamond: 'triangle',
  diamond_outline: 'triangle',
  dot: 'dot',
  circle: 'dot',
  circle_outline: 'dot',
  bar: 'bar',
};

const headOf = (value: unknown): Arrowhead => (value == null ? 'none' : HEADS[String(value)] ?? 'arrow');
const textOf = (el: Raw) => str(el.originalText, str(el.text, ''));

function strokeOf(el: Raw): Stroke {
  const style = el.strokeStyle === 'dashed' || el.strokeStyle === 'dotted' ? el.strokeStyle : 'solid';
  return { color: str(el.strokeColor, '#1e1e1e'), width: num(el.strokeWidth, 2), style, sketch: num(el.roughness, 1) };
}

function metaOf(el: Raw): Record<string, unknown> {
  const meta: Record<string, unknown> = {};
  if (isRaw(el.customData)) meta.customData = el.customData;
  if (typeof el.link === 'string' && el.link) meta.link = el.link;
  if (Array.isArray(el.groupIds) && el.groupIds.length) meta.groupIds = [...el.groupIds];
  if (typeof el.assetHash === 'string') meta.assetHash = el.assetHash;
  return meta;
}

function pointList(value: unknown): Array<[number, number]> {
  if (!Array.isArray(value)) return [];
  return value.filter((p): p is unknown[] => Array.isArray(p)).map((p) => [num(p[0], 0), num(p[1], 0)]);
}

export function fromExcalidraw(scene: ExcalidrawScene): { doc: CanvasDoc; report: ImportReport } {
  const report: ImportReport = { converted: 0, skipped: [] };
  const live = scene.elements.filter(isRaw).filter((el) => !el.isDeleted && typeof el.id === 'string');
  const byId = new Map(live.map((el) => [el.id as string, el]));
  const isLabel = (el: Raw) => el.type === 'text' && typeof el.containerId === 'string' && byId.has(el.containerId);
  const labels = new Map<string, string>();
  for (const el of live) if (isLabel(el)) labels.set(el.containerId as string, textOf(el));
  const bindingOf = (value: unknown) =>
    isRaw(value) && typeof value.elementId === 'string' && byId.has(value.elementId) ? value.elementId : null;

  const files = isRaw(scene.files) ? scene.files : {};
  const objects: Record<string, CanvasObject> = {};
  const assets: Record<string, Asset> = {};

  live.forEach((el, index) => {
    if (isLabel(el)) return;
    const id = el.id as string;
    const type = str(el.type, 'unknown');
    const base = {
      id,
      x: num(el.x, 0),
      y: num(el.y, 0),
      w: num(el.width, 0),
      h: num(el.height, 0),
      rotation: num(el.angle, 0),
      z: index + 1,
      parentId: typeof el.frameId === 'string' && byId.has(el.frameId) ? el.frameId : null,
      locked: el.locked === true,
      opacity: num(el.opacity, 100) / 100,
      meta: metaOf(el),
    };

    let object: CanvasObject | null = null;
    switch (type) {
      case 'rectangle':
      case 'ellipse':
      case 'diamond': {
        const fill = str(el.backgroundColor, 'transparent');
        object = {
          ...base,
          type: 'shape',
          kind: type === 'rectangle' ? 'rect' : type,
          stroke: strokeOf(el),
          fill: fill === 'transparent' || fill === '' ? null : fill,
          label: labels.get(id) ?? '',
        };
        break;
      }
      case 'text':
        object = {
          ...base,
          type: 'text',
          text: textOf(el),
          fontSize: num(el.fontSize, 20),
          font: FONTS[num(el.fontFamily, 2)] ?? 'sans',
          align: ALIGNS.has(el.textAlign as TextAlign) ? (el.textAlign as TextAlign) : 'left',
          color: str(el.strokeColor, '#1e1e1e'),
        };
        break;
      case 'freedraw': {
        const pressures = Array.isArray(el.pressures) ? el.pressures : [];
        object = {
          ...base,
          type: 'ink',
          points: pointList(el.points).map(([x, y], i) => [x, y, num(pressures[i], 0.5)]),
          stroke: strokeOf(el),
        };
        break;
      }
      case 'line':
      case 'arrow':
        object = {
          ...base,
          type: 'connector',
          points: pointList(el.points),
          start: { bind: bindingOf(el.startBinding), head: headOf(el.startArrowhead) },
          end: {
            bind: bindingOf(el.endBinding),
            head: type === 'arrow' && el.endArrowhead === undefined ? 'arrow' : headOf(el.endArrowhead),
          },
          stroke: strokeOf(el),
          label: labels.get(id) ?? '',
        };
        break;
      case 'image': {
        if (typeof el.fileId !== 'string') break;
        const file = files[el.fileId];
        const fileMime = isRaw(file) ? str(file.mimeType, '') : '';
        const mime = str(el.assetMimeType, fileMime || 'image/png');
        if (isRaw(file) && !assets[el.fileId]) {
          assets[el.fileId] = {
            id: el.fileId,
            mime: fileMime || mime,
            ...(typeof file.dataURL === 'string' && { dataUrl: file.dataURL }),
          };
        }
        object = { ...base, type: 'media', assetId: el.fileId, mime, alt: '' };
        break;
      }
      case 'frame':
      case 'magicframe':
        object = { ...base, type: 'frame', title: str(el.name, 'Frame') };
        break;
      case 'embeddable':
      case 'iframe':
        object = { ...base, type: 'block', blockType: 'embed', props: { url: str(el.link, '') } };
        break;
    }

    if (!object) {
      report.skipped.push({ id, type, reason: type === 'image' ? 'image without a fileId' : 'no matching object type' });
      return;
    }
    objects[id] = object;
    report.converted += 1;
  });

  const app = isRaw(scene.appState) ? scene.appState : {};
  const background = str(app.viewBackgroundColor, '');
  const gridSize = num(app.gridSize, 20);
  const page: Page = {
    background: background && background !== 'transparent' ? background : '#000000',
    grid: { mode: app.gridModeEnabled === false ? 'none' : 'dots', size: gridSize > 0 ? gridSize : 20 },
  };

  return { doc: { schemaVersion: SCHEMA_VERSION, objects, assets, page }, report };
}
