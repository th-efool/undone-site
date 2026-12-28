// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createAssetRecord } from '@/src/modules/notes/shared/personal-workspace/media';
import { restorePastedMedia } from '../canvasMedia';

const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const asset = createAssetRecord(GIF);
const getAsset = async (hash: string) => (hash === asset.hash ? asset : null);
const wide = async (): Promise<[number, number]> => [600, 200];
const pasted = (more: object) => ({ id: 'p', type: 'embeddable', x: 60, y: 120, width: 400, height: 300, ...more });
const scene = (...elements: object[]) => ({ elements, appState: { viewBackgroundColor: '#000000' }, files: {} });

describe('restorePastedMedia', () => {
  it.each([
    ['stored', { link: `asset://${asset.hash}`, assetHash: asset.hash }],
    ['already blanked by the editor', { link: 'about:blank', assetHash: asset.hash }],
    ['still in the crash buffer', { link: GIF }],
  ])('turns a pasted picture into an image with its file: %s', async (_, more) => {
    const { elements, files } = await restorePastedMedia(scene(pasted(more)), getAsset, wide);
    expect(elements[0]).toMatchObject({ type: 'image', fileId: asset.hash, link: null, assetHash: asset.hash, x: 60, width: 400 });
    expect((elements[0] as { height: number }).height).toBeCloseTo(133.33, 1);
    expect((elements[0] as { y: number }).y).toBeCloseTo(203.33, 1);
    expect(files[asset.hash]).toMatchObject({ mimeType: 'image/gif', dataURL: GIF });
  });

  it('keeps the frame of sound', async () => {
    const sound = createAssetRecord('data:audio/webm;base64,AAAA');
    const { elements } = await restorePastedMedia(scene(pasted({ link: 'about:blank', assetHash: sound.hash, width: 320, height: 60 })), async () => sound, wide);
    expect(elements[0]).toMatchObject({ type: 'image', width: 320, height: 60, assetMimeType: 'audio/webm' });
  });

  it('leaves web embeds, erased elements and media that is gone as they are', async () => {
    const before = scene(
      pasted({ link: 'https://www.youtube.com/watch?v=x' }), pasted({ link: 'about:blank' }),
      pasted({ link: 'about:blank', assetHash: 'f'.repeat(64) }), pasted({ link: `asset://${asset.hash}`, isDeleted: true }),
    );
    expect(await restorePastedMedia(before, getAsset, wide)).toBe(before);
  });
});
