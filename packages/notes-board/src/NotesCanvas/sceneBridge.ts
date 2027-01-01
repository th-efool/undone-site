import {
  applyOps,
  emptyDoc,
  parseCanvasDoc,
  type Asset,
  type CanvasDoc,
  type CanvasObject,
  type CanvasStore,
  type Op,
} from '@undone/canvas/core';
import { fromExcalidraw } from '@undone/canvas/import-excalidraw';
import type { CanvasSceneData } from '../types';
import { readTile, writeTile } from '../NotesTiles/tile';
import { hasTiles, lessonTiles, readElements, tileElements } from '../NotesTiles/elements';

const FONT_TO_EXCALIDRAW: Record<string, number> = {
  hand: 1,
  sans: 2,
  mono: 3,
  serif: 2,
};

function rehydrateAssetsFromFiles(doc: CanvasDoc, files?: Record<string, unknown>): CanvasDoc {
  if (!files || typeof files !== 'object') return doc;
  const assets: Record<string, Asset> = { ...doc.assets };
  let changed = false;
  for (const [assetId, asset] of Object.entries(assets)) {
    const file = files[assetId] as { dataURL?: string; mimeType?: string } | undefined;
    if (!asset.dataUrl && file && typeof file.dataURL === 'string' && file.dataURL.startsWith('data:')) {
      assets[assetId] = { ...asset, dataUrl: file.dataURL };
      changed = true;
    }
  }
  return changed ? { ...doc, assets } : doc;
}

/** Tiles come back as tiles, everything else as the drawing it is. */
function elementsToDoc(elements: readonly unknown[], appState: Record<string, unknown>, files: Record<string, unknown>): CanvasDoc {
  if (!hasTiles(elements)) return fromExcalidraw({ elements, appState, files }).doc;
  const { objects, assets, rest: others } = readElements(elements, files);
  const { tiles, rest } = lessonTiles(others);
  for (const { tile, h, mime } of tiles) {
    const file = tile.f ? (files[tile.f] as { dataURL?: string; mimeType?: string; assetHash?: string } | undefined) : undefined;
    objects[tile.id] = writeTile(tile, { w: tile.w, h }, file?.mimeType ?? mime);
    if (tile.f && file) assets[tile.f] = { id: tile.f, mime: file.mimeType ?? mime ?? 'image/png', ...(file.dataURL?.startsWith('data:') && { dataUrl: file.dataURL }), ...(file.assetHash && { hash: file.assetHash }) } as Asset;
  }
  const { doc } = fromExcalidraw({ elements: rest, appState, files });
  return { ...doc, objects: { ...doc.objects, ...objects }, assets: { ...doc.assets, ...assets } };
}

export function sceneToCanvasDoc(scene: CanvasSceneData | null): CanvasDoc {
  if (!scene) return emptyDoc({ background: '#000000' });

  if (scene.doc) {
    const parsed = parseCanvasDoc(scene.doc);
    if (parsed.ok) {
      const bg = parsed.doc.page.background;
      const explicitSurface = Boolean((parsed.doc.page as { surfaceSet?: boolean }).surfaceSet);
      const normalizedBg = explicitSurface ? bg : (!bg || bg === '#ffffff' ? '#000000' : bg);
      const withBg =
        normalizedBg === bg
          ? parsed.doc
          : { ...parsed.doc, page: { ...parsed.doc.page, background: normalizedBg } };
      return rehydrateAssetsFromFiles(withBg, scene.files);
    }
  }

  const elements = Array.isArray(scene.elements) ? scene.elements : [];
  const doc = elementsToDoc(elements, scene.appState ?? {}, scene.files ?? {});

  if (!doc.page.background || doc.page.background === '#ffffff') {
    return { ...doc, page: { ...doc.page, background: '#000000' } };
  }
  return doc;
}

export function toCompatElements(doc: CanvasDoc): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];

  // What stands behind everything else is drawn first.
  const isArea = (obj: CanvasObject) => Number(obj.type === 'block' && (obj.props.tile as { k?: string } | undefined)?.k === 'area');
  for (const obj of Object.values(doc.objects).sort((a, b) => isArea(b) - isArea(a))) {
    const tile = tileElements(obj);
    if (tile) {
      out.push(...tile);
      continue;
    }
    const customData = obj.meta?.customData as Record<string, unknown> | undefined;
    const groupIds = Array.isArray(obj.meta?.groupIds) ? obj.meta.groupIds : [];
    const link = typeof obj.meta?.link === 'string' ? obj.meta.link : null;
    const base = {
      id: obj.id,
      x: obj.x,
      y: obj.y,
      width: obj.w,
      height: obj.h,
      angle: obj.rotation,
      frameId: obj.parentId,
      locked: obj.locked,
      opacity: Math.round(obj.opacity * 100),
      isDeleted: false,
      groupIds,
      ...(customData && { customData }),
      ...(link !== null && { link }),
    };

    switch (obj.type) {
      case 'shape':
        out.push({
          ...base,
          type: obj.kind === 'rect' ? 'rectangle' : obj.kind,
          strokeColor: obj.stroke.color,
          strokeWidth: obj.stroke.width,
          strokeStyle: obj.stroke.style,
          roughness: obj.stroke.sketch,
          backgroundColor: obj.fill ?? 'transparent',
          ...(obj.label && { text: obj.label }),
        });
        break;
      case 'ink':
        out.push({
          ...base,
          type: 'freedraw',
          points: obj.points.map(([px, py]) => [px, py]),
          pressures: obj.points.map(([, , p]) => p),
          strokeColor: obj.stroke.color,
          strokeWidth: obj.stroke.width,
          strokeStyle: obj.stroke.style,
        });
        break;
      case 'connector':
        out.push({
          ...base,
          type: obj.end.head !== 'none' || obj.start.head !== 'none' ? 'arrow' : 'line',
          points: obj.points,
          startBinding: obj.start.bind ? { elementId: obj.start.bind } : null,
          endBinding: obj.end.bind ? { elementId: obj.end.bind } : null,
          startArrowhead: obj.start.head === 'none' ? null : obj.start.head,
          endArrowhead: obj.end.head === 'none' ? null : obj.end.head,
          strokeColor: obj.stroke.color,
          strokeWidth: obj.stroke.width,
          strokeStyle: obj.stroke.style,
        });
        break;
      case 'text':
        out.push({
          ...base,
          type: 'text',
          text: obj.text,
          originalText: obj.text,
          fontSize: obj.fontSize,
          fontFamily: FONT_TO_EXCALIDRAW[obj.font] ?? 2,
          textAlign: obj.align,
          strokeColor: obj.color,
        });
        break;
      case 'media':
        out.push({
          ...base,
          type: 'image',
          fileId: obj.assetId,
          assetMimeType: obj.mime,
          ...(typeof obj.meta?.assetHash === 'string' && { assetHash: obj.meta.assetHash }),
        });
        break;
      case 'frame':
        out.push({
          ...base,
          type: 'frame',
          name: obj.title,
        });
        break;
      case 'block':
        out.push({
          ...base,
          type: 'embeddable',
          link:
            typeof obj.props.url === 'string'
              ? obj.props.url
              : typeof obj.props.link === 'string'
                ? obj.props.link
                : link,
        });
        break;
    }
  }

  return out;
}

export function toCompatFiles(doc: CanvasDoc): Record<string, unknown> {
  const files: Record<string, unknown> = {};
  for (const [id, asset] of Object.entries(doc.assets)) {
    files[id] = {
      id,
      mimeType: asset.mime,
      dataURL: asset.dataUrl ?? (asset.hash ? `asset://${asset.hash}` : ''),
      ...(asset.hash && { assetHash: asset.hash }),
      created: 0,
    };
  }
  return files;
}

export function canvasDocToScene(doc: CanvasDoc): CanvasSceneData {
  return {
    doc: doc as unknown as Record<string, unknown>,
    elements: toCompatElements(doc),
    appState: {
      viewBackgroundColor: doc.page.background,
      theme: 'dark',
      gridSize: doc.page.grid.size,
      gridModeEnabled: doc.page.grid.mode !== 'none',
    },
    files: toCompatFiles(doc),
  };
}

/** What somebody else changed: the elements as they are now, and the ids of what is gone. Nothing else is touched. */
export interface ScenePatch { puts: readonly unknown[]; dels: readonly string[]; background?: string; files?: Record<string, unknown> }
export function patchOps(doc: CanvasDoc, { puts, dels, background, files = {} }: ScenePatch): Op[] {
  const shown = { viewBackgroundColor: background || doc.page.background, gridSize: doc.page.grid.size, gridModeEnabled: doc.page.grid.mode !== 'none' };
  const next = elementsToDoc(puts, shown, files);
  let top = Math.max(0, ...Object.values(doc.objects).map(({ z }) => z));
  return [
    ...Object.values(next.assets).map((asset): Op => ({ op: 'putAsset', asset })),
    ...Object.values(next.objects).map((object): Op => ({ op: 'put', object: { ...object, z: doc.objects[object.id]?.z ?? (readTile(object) ? object.z : (top += 1)) } as CanvasObject })),
    ...dels.filter((id) => doc.objects[id]).map((id): Op => ({ op: 'remove', id })),
    ...(background && background !== doc.page.background ? [{ op: 'page', set: { background, surfaceSet: true } } as Op] : []),
  ];
}
/** The same for a page that is not open. */
export function patchScene(scene: CanvasSceneData, change: ScenePatch): CanvasSceneData {
  const doc = sceneToCanvasDoc(scene);
  return canvasDocToScene(applyOps(doc, patchOps(doc, change)).doc);
}

export function applyIncomingScene(
  store: CanvasStore,
  mergedElements: readonly unknown[],
  files: Record<string, unknown>,
): void {
  const current = store.getDoc();
  const incomingDoc = elementsToDoc(
    mergedElements,
    {
      viewBackgroundColor: current.page.background,
      gridSize: current.page.grid.size,
      gridModeEnabled: current.page.grid.mode !== 'none',
    },
    files,
  );

  const ops: Op[] = [];
  for (const asset of Object.values(incomingDoc.assets)) {
    ops.push({ op: 'putAsset', asset });
  }
  for (const obj of Object.values(incomingDoc.objects)) {
    ops.push({ op: 'put', object: obj });
  }
  for (const existing of Object.values(current.objects)) {
    if (!incomingDoc.objects[existing.id] && (existing.type !== 'block' || tileElements(existing))) {
      ops.push({ op: 'remove', id: existing.id });
    }
  }

  if (ops.length > 0) {
    store.apply(ops, { origin: 'remote' });
  }
}
