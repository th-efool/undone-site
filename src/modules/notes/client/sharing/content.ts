import type { AssetRecord, NoteRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { extractAssetsFromKanbanCards } from '@/src/modules/notes/shared/personal-workspace/media';
import { DRAWN, SHARE_LIMITS, pictureIn, type SharedContentInput } from '@/src/modules/notes/shared/sharing';
import type { PersonalWorkspaceRepository } from '@/src/modules/notes/client/personal-workspace/local/repository';
import { storedPictures } from '../notes/repositories/canvas.repository';

type Body = SharedContentInput['body'];
type Element = Extract<Body, { kind: 'canvas' }>['elements'][number];
export interface Prepared {
  body: Body;
  /** Its pictures as they are on this device, by hash. */
  pictures: Map<string, AssetRecord>;
  /** It has video or sound, which only stays here. */
  left: boolean;
}

const isPicture = (asset: AssetRecord) => asset.mimeType.startsWith('image/');

/** A note of this device, ready to be read by others. `skip`: pictures nobody could open. */
export async function prepare(repository: PersonalWorkspaceRepository, note: NoteRecord, skip: ReadonlySet<string>): Promise<Prepared> {
  const pictures = new Map<string, AssetRecord>();
  if (note.contentType === 'kanban') {
    const liveCards = note.kanbanData.cards.filter((card) => !card.archivedAt);
    const { cleanCards, extractedAssets } = extractAssetsFromKanbanCards(liveCards);
    const own = new Map(extractedAssets.map((asset) => [asset.hash, asset]));
    const cards = await Promise.all(cleanCards.map(async (card) => {
      const hash = pictureIn(card.cover);
      const asset = hash && !skip.has(hash) ? own.get(hash) ?? await repository.getAsset(hash) : null;
      if (asset && isPicture(asset)) pictures.set(asset.hash, asset);
      const { assetFileIds: _a, attachments: _b, updatedAt: _c, createdAt: _d, history: _e, noteIds: _f, archivedAt: _g, revisionStep: _h, returnAt: _i, ...publicCard } = card;
      return { ...publicCard, cover: asset && isPicture(asset) ? card.cover : undefined };
    }));
    const columns = note.kanbanData.columns.map(({ id, title, order, hue, limit, folded, finishes }) => ({
      id,
      title,
      order,
      ...(hue !== undefined ? { hue } : {}),
      ...(limit !== undefined ? { limit } : {}),
      ...(folded !== undefined ? { folded } : {}),
      ...(finishes !== undefined ? { finishes } : {}),
    }));
    return {
      body: {
        kind: 'kanban',
        columns,
        cards,
        ...(note.kanbanData.labels ? { labels: note.kanbanData.labels } : {}),
        ...(note.kanbanData.background ? { background: note.kanbanData.background } : {}),
        ...(note.kanbanData.dayLimitMinutes ? { dayLimitMinutes: note.kanbanData.dayLimitMinutes } : {}),
        ...(note.kanbanData.customFields ? { customFields: note.kanbanData.customFields } : {}),
      },
      pictures,
      left: false,
    };
  }
  if (note.contentType !== 'canvas') throw new Error('This note can’t be shared.');

  let left = false;
  const files: Record<string, string> = {};
  for (const [fileId, asset] of await storedPictures(repository, note.canvasData)) {
    if (!isPicture(asset)) { left = true; continue; }
    if (skip.has(asset.hash)) continue;
    files[fileId] = asset.hash;
    pictures.set(asset.hash, asset);
  }
  const elements: Element[] = [];
  for (const element of note.canvasData.elements as Element[]) {
    if (element.isDeleted || !(DRAWN as readonly string[]).includes(element.type)) continue;
    if (element.type === 'image' && !files[element.fileId ?? '']) continue;
    const hash = element.type === 'embeddable' && pictureIn(element.link);
    if (hash) {
      const asset = skip.has(hash) ? null : await repository.getAsset(hash);
      if (!asset || !isPicture(asset)) { left ||= Boolean(asset); continue; }
      pictures.set(asset.hash, asset);
    }
    elements.push(element);
  }
  return { body: { kind: 'canvas', elements, files, background: String(note.canvasData.appState?.viewBackgroundColor ?? '') }, pictures, left };
}

const bytesOf = ({ base64Data, mimeType }: AssetRecord) => new Blob([Uint8Array.from(atob(base64Data), (letter) => letter.charCodeAt(0))], { type: mimeType });
const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

async function open<T>(source: Blob, look: (image: HTMLImageElement) => T | Promise<T>): Promise<T> {
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return await look(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** Some SVGs do not say how large they are. */
const natural = ({ naturalWidth, naturalHeight }: HTMLImageElement) => [naturalWidth || 800, naturalHeight || 600] as const;
const sizeOf = (asset: AssetRecord) => open(bytesOf(asset), natural);

/** At most 1600 pixels a side. A GIF stays as it is, so it keeps moving. Fails when the browser cannot open it. */
export async function shrink(asset: AssetRecord): Promise<Blob> {
  const source = bytesOf(asset);
  const fits = source.size <= SHARE_LIMITS.pictureBytes;
  if (source.type === 'image/gif' && fits) return source;
  return open(source, async (image) => {
    const [width, height] = natural(image);
    const scale = Math.min(1, SHARE_LIMITS.pictureSide / Math.max(width, height));
    if (scale === 1 && source.type === 'image/webp' && fits) return source;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const [type, quality] of [['image/webp', 0.85], ['image/jpeg', 0.8]] as const) {
      const made = await toBlob(canvas, type, quality);
      if (made && made.size <= SHARE_LIMITS.pictureBytes) return made;
    }
    throw new Error('Too large');
  });
}

const PREVIEW_SIDE = 640;

/** The whole page in one small picture, in base64. Nothing for an empty page. */
export async function drawPreview({ body, pictures }: Prepared): Promise<string | null> {
  const canvas = body.kind === 'kanban' ? drawBoard(body) : await drawDrawing(body, pictures);
  if (!canvas) return null;
  for (const quality of [0.8, 0.4]) {
    const made = await toBlob(canvas, 'image/webp', quality);
    if (made && made.size <= SHARE_LIMITS.previewBytes) {
      const bytes = new Uint8Array(await made.arrayBuffer());
      let text = '';
      for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
      return btoa(text);
    }
  }
  return null;
}

async function drawDrawing(body: Extract<Body, { kind: 'canvas' }>, pictures: Map<string, AssetRecord>): Promise<HTMLCanvasElement | null> {
  if (!body.elements.length) return null;
  const { fromExcalidraw } = await import('@undone/canvas/import-excalidraw');
  const { exportToSvgString } = await import('@undone/canvas/react');

  const files: Record<string, unknown> = {};
  const add = (id: string, hash: string) => {
    const asset = pictures.get(hash);
    if (asset) files[id] = { id, mimeType: asset.mimeType, dataURL: `data:${asset.mimeType};base64,${asset.base64Data}`, created: 0 };
  };
  Object.entries(body.files).forEach(([id, hash]) => add(id, hash));
  const elements = await Promise.all(body.elements.map(async (element) => {
    const hash = element.type === 'embeddable' && pictureIn(element.link);
    const asset = hash && pictures.get(hash);
    if (!asset) return element;
    add(hash, hash);
    const [wide, high] = await sizeOf(asset);
    const scale = Math.min(element.width / wide, element.height / high);
    const [width, height] = [wide * scale, high * scale];
    return {
      ...element, width, height, x: element.x + (element.width - width) / 2, y: element.y + (element.height - height) / 2,
      type: 'image', fileId: hash, link: null, status: 'saved', scale: [1, 1], crop: null,
    };
  }));

  const { doc } = fromExcalidraw({
    elements,
    appState: { viewBackgroundColor: '#ffffff', gridModeEnabled: false },
    files,
  });
  const svg = exportToSvgString(doc as Parameters<typeof exportToSvgString>[0], { padding: 16, background: false });
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const [wide, high] = natural(image);
    const scale = Math.min(1, PREVIEW_SIDE / Math.max(wide, high));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(wide * scale));
    canvas.height = Math.max(1, Math.round(high * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const COLUMN_FILLS: Record<string, string> = {
  teal: '#d9eeec',
  amber: '#fdeecc',
  plum: '#f7e4eb',
  blue: '#e3eff7',
  red: '#fbe1da',
  grey: '#f1eff2',
};

function drawBoard({ columns, cards, background }: Extract<Body, { kind: 'kanban' }>): HTMLCanvasElement | null {
  if (!columns.length) return null;
  const [column, gap, card, top, pad] = [170, 12, 54, 40, 12];
  const lists = [...columns].sort((a, b) => a.order - b.order).map(({ id, title, hue }) => ({
    title,
    fill: COLUMN_FILLS[hue ?? 'grey'] ?? '#f1eff2',
    cards: cards.filter(({ columnId }) => columnId === id).sort((a, b) => a.order - b.order),
  }));
  const width = pad * 2 + lists.length * (column + gap) - gap;
  const height = pad * 2 + top + Math.max(1, ...lists.map((list) => list.cards.length)) * (card + 8) + 4;
  const scale = Math.min(2, PREVIEW_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const pen = canvas.getContext('2d')!;
  pen.scale(scale, scale);
  const box = (x: number, y: number, w: number, h: number, r: number, fill: string) => { pen.fillStyle = fill; pen.beginPath(); pen.roundRect(x, y, w, h, r); pen.fill(); };
  box(0, 0, width, height, 0, background || '#d3e2e1');
  const write = (text: string, x: number, y: number, room: number) => {
    let line = text.trim().split('\n')[0].slice(0, 60);
    if (pen.measureText(line).width > room) { while (line && pen.measureText(`${line}…`).width > room) line = line.slice(0, -1); line += '…'; }
    pen.fillText(line, x, y);
  };
  lists.forEach((list, index) => {
    const x = pad + index * (column + gap);
    box(x, pad, column, height - pad * 2, 14, list.fill);
    pen.fillStyle = '#241326';
    pen.font = '700 14px Manrope, sans-serif';
    write(list.title, x + 12, pad + 25, column - 24);
    list.cards.forEach((item, at) => {
      const y = pad + top + at * (card + 8);
      box(x + 8, y, column - 16, card, 10, '#ffffff');
      pen.fillStyle = '#241326';
      pen.font = '600 13px Manrope, sans-serif';
      write(item.title, x + 18, y + 31, column - 36);
    });
  });
  return canvas;
}
