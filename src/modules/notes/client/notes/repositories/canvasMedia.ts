import { pictureIn } from '@/src/modules/notes/shared/sharing';
import { parseDataUrl } from '@/src/modules/notes/shared/personal-workspace/media';
import { computeSha256 } from '@/src/modules/notes/shared/personal-workspace/serialization';
import type { AssetRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import type { CanvasSceneData } from '../models/canvas.models';

type Element = Record<string, unknown>;

export const dataUrl = (asset: Pick<AssetRecord, 'mimeType' | 'base64Data'>) => `data:${asset.mimeType};base64,${asset.base64Data}`;

/** The size of a picture, or null when the browser cannot open it. */
async function sizeOf(url: string): Promise<[number, number] | null> {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image.naturalWidth && image.naturalHeight ? [image.naturalWidth, image.naturalHeight] : null;
  } catch {
    return null;
  }
}

/** The link of a pasted element, unless it leads somewhere on the web. */
function mediaOf(element: Element): { hash?: string; url?: string } | null {
  if (element.type !== 'embeddable' || element.isDeleted) return null;
  const { link, assetHash } = element;
  const hash = pictureIn(link);
  if (hash) return { hash };
  if (typeof link === 'string' && link.startsWith('data:')) return { url: link };
  // Excalidraw blanked the link, but the element still says which one it was.
  if ((!link || link === 'about:blank') && typeof assetHash === 'string') return { hash: assetHash };
  return null;
}

/**
 * Pasted and dropped media used to be an `embeddable` with the media itself as its link. Excalidraw refuses such
 * links when it opens a drawing and writes `about:blank` over them. This turns them into images that hold a file,
 * also the ones already blanked.
 */
export async function restorePastedMedia(
  scene: CanvasSceneData,
  getAsset: (hash: string) => Promise<AssetRecord | null>,
  measure: typeof sizeOf = sizeOf,
): Promise<CanvasSceneData> {
  const files = { ...scene.files };
  let changed = false;
  const elements = await Promise.all((scene.elements as Element[]).map(async (element) => {
    const media = element && mediaOf(element);
    if (!media) return element;
    const asset = media.hash ? await getAsset(media.hash) : null;
    const url = media.url ?? (asset && dataUrl(asset));
    const parsed = url ? parseDataUrl(url) : null;
    if (!url || !parsed) return element;

    const fileId = media.hash ?? computeSha256(Uint8Array.from(atob(parsed.base64Data), (letter) => letter.charCodeAt(0)));
    files[fileId] = { id: fileId, mimeType: parsed.mimeType, dataURL: url, created: 0 };
    changed = true;

    // It was shown whole inside its frame; an image fills its frame, so the frame takes its shape.
    const size = parsed.mimeType.startsWith('image/') ? await measure(url) : null;
    const [x, y, width, height] = [element.x, element.y, element.width, element.height].map(Number);
    const scale = size && Math.min(width / size[0], height / size[1]);
    const frame = size && scale
      ? { width: size[0] * scale, height: size[1] * scale, x: x + (width - size[0] * scale) / 2, y: y + (height - size[1] * scale) / 2 }
      : {};
    return {
      ...element, ...frame, type: 'image', fileId, link: null, status: 'saved', scale: [1, 1], crop: null,
      assetHash: fileId, assetMimeType: parsed.mimeType,
    };
  }));
  return changed ? { ...scene, elements, files } : scene;
}
