// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { takePicture } from '../frame';

afterEach(() => vi.restoreAllMocks());

const video = (readyState: number) => {
  const element = document.createElement('video');
  Object.defineProperties(element, { readyState: { value: readyState }, videoWidth: { value: 1920 }, videoHeight: { value: 1080 } });
  return element;
};
const canvas = (toDataURL: () => string) => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn(), getImageData: () => ({ data: [0, 0, 0, 255] }) } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(toDataURL);
};

it('keeps a dark moment of a video it can read, at a sensible size', async () => {
  canvas(() => 'data:image/webp;base64,AA');
  expect(await takePicture(video(4), null)).toEqual({ dataUrl: 'data:image/webp;base64,AA', mimeType: 'image/webp', width: 1600, height: 900 });
});

it('takes nothing before a video shows anything, or when nothing can be read', async () => {
  canvas(() => { throw new DOMException('tainted', 'SecurityError'); });
  expect(await takePicture(video(0), null)).toBe('none');
  expect(await takePicture(video(4), null)).toBe('none');
});
