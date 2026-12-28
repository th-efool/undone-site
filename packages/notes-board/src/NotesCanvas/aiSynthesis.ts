import { docToMarkdown, type BlockRegistry } from '@undone/canvas/blocks';
import {
  boundsOf,
  unionOf,
  zOnTop,
  type Box,
  type CanvasDoc,
  type CanvasObject,
  type Id,
  type Op,
} from '@undone/canvas/core';
import { anchorPointOnObject } from '@undone/canvas/react';
import { UNDONE_BLOCK_REGISTRY } from './undoneBlocks';

export interface SelectionContext {
  objectIds: Id[];
  bounds: Box;
  markdown: string;
  itemCount: number;
}

export type AiSynthesisPayload =
  | { kind: 'summary'; title: string; markdown: string }
  | {
      kind: 'flashcards';
      cards: Array<{ front: string; back: string; sourceChunkId?: string }>;
    }
  | {
      kind: 'concept-map';
      nodes: Array<{ key: string; label: string; color?: string }>;
      edges: Array<{ from: string; to: string; label?: string }>;
    };

const defaultIdGen = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `ai_${Math.random().toString(36).slice(2, 10)}`;

export function extractSelectionContext(
  doc: CanvasDoc,
  selectedIds?: ReadonlySet<Id>,
  registry: BlockRegistry<any> = UNDONE_BLOCK_REGISTRY,
): SelectionContext {
  const useFilter = Boolean(selectedIds && selectedIds.size > 0);
  const picked: CanvasObject[] = [];

  for (const obj of Object.values(doc.objects)) {
    if (!useFilter || selectedIds!.has(obj.id)) {
      picked.push(obj);
    }
  }

  const subDoc: CanvasDoc = {
    schemaVersion: doc.schemaVersion,
    objects: Object.fromEntries(picked.map((o) => [o.id, o])),
    assets: doc.assets,
    page: doc.page,
  };

  return {
    objectIds: picked.map((o) => o.id),
    bounds: unionOf(picked.map(boundsOf)) ?? { x: 0, y: 0, w: 320, h: 180 },
    markdown: docToMarkdown(subDoc, { registry, includeMissingMediaNote: false }),
    itemCount: picked.length,
  };
}

export function buildSynthesisOps(
  doc: CanvasDoc,
  payload: AiSynthesisPayload,
  anchorBox: Box,
  options: { idGenerator?: () => Id } = {},
): { ops: Op[]; createdIds: Id[] } {
  const nextId = options.idGenerator ?? defaultIdGen;
  const startX = anchorBox.x + anchorBox.w + 64;
  const startY = anchorBox.y;
  let nextZ = zOnTop(doc);

  const ops: Op[] = [];
  const createdIds: Id[] = [];

  if (payload.kind === 'summary') {
    const id = nextId();
    createdIds.push(id);
    ops.push(
      UNDONE_BLOCK_REGISTRY.createPutOp('undone:markdown', {
        id,
        x: startX,
        y: startY,
        w: 380,
        h: 240,
        z: nextZ++,
        props: { title: payload.title, markdown: payload.markdown },
      }),
    );
    return { ops, createdIds };
  }

  if (payload.kind === 'flashcards') {
    const cols = 2;
    const cardW = 320;
    const cardH = 190;
    const gap = 24;

    payload.cards.forEach((card, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const id = nextId();
      createdIds.push(id);
      ops.push(
        UNDONE_BLOCK_REGISTRY.createPutOp('undone:flashcard', {
          id,
          x: startX + col * (cardW + gap),
          y: startY + row * (cardH + gap),
          w: cardW,
          h: cardH,
          z: nextZ++,
          props: {
            front: card.front,
            back: card.back,
            mastery: 'new',
            ...(card.sourceChunkId ? { sourceChunkId: card.sourceChunkId } : {}),
          },
        }),
      );
    });
    return { ops, createdIds };
  }

  // concept-map
  const nodeMap = new Map<string, CanvasObject>();
  const cols = Math.max(1, Math.ceil(Math.sqrt(payload.nodes.length)));
  const nodeW = 200;
  const nodeH = 72;
  const gapX = 90;
  const gapY = 80;

  payload.nodes.forEach((node, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const id = nextId();
    const obj: CanvasObject = {
      id,
      type: 'shape',
      kind: 'rect',
      x: startX + col * (nodeW + gapX),
      y: startY + row * (nodeH + gapY),
      w: nodeW,
      h: nodeH,
      rotation: 0,
      z: nextZ++,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: { aiKey: node.key },
      stroke: { color: node.color ?? '#38bdf8', width: 2, style: 'solid', sketch: 1 },
      fill: 'rgba(15, 23, 42, 0.9)',
      label: node.label,
    };
    nodeMap.set(node.key, obj);
    createdIds.push(id);
    ops.push({ op: 'put', object: obj });
  });

  for (const edge of payload.edges) {
    const fromObj = nodeMap.get(edge.from);
    const toObj = nodeMap.get(edge.to);
    if (!fromObj || !toObj) continue;

    const fromCenter = { x: fromObj.x + fromObj.w / 2, y: fromObj.y + fromObj.h / 2 };
    const toCenter = { x: toObj.x + toObj.w / 2, y: toObj.y + toObj.h / 2 };
    const pStart = anchorPointOnObject(fromObj, toCenter);
    const pEnd = anchorPointOnObject(toObj, fromCenter);

    const minX = Math.min(pStart.x, pEnd.x);
    const minY = Math.min(pStart.y, pEnd.y);
    const id = nextId();
    createdIds.push(id);
    ops.push({
      op: 'put',
      object: {
        id,
        type: 'connector',
        x: minX,
        y: minY,
        w: Math.max(1, Math.abs(pEnd.x - pStart.x)),
        h: Math.max(1, Math.abs(pEnd.y - pStart.y)),
        rotation: 0,
        z: nextZ++,
        parentId: null,
        locked: false,
        opacity: 1,
        meta: {},
        points: [
          [pStart.x - minX, pStart.y - minY],
          [pEnd.x - minX, pEnd.y - minY],
        ],
        start: { bind: fromObj.id, head: 'none' },
        end: { bind: toObj.id, head: 'arrow' },
        stroke: { color: '#94a3b8', width: 2, style: 'solid', sketch: 1 },
        label: edge.label ?? '',
      },
    });
  }

  return { ops, createdIds };
}
