/** How a photo lies in its square: how far in, where its middle is (in parts of the square), and quarter turns. */
export interface Crop { zoom: number; x: number; y: number; turn: number }
export const WHOLE: Crop = { zoom: 1, x: 0, y: 0, turn: 0 };
type Sized = Pick<HTMLImageElement, 'naturalWidth' | 'naturalHeight'>;

/** Moves it, but never so far that the square shows an empty edge. */
export function moved({ naturalWidth, naturalHeight }: Sized, crop: Crop, x: number, y: number): Crop {
  const short = Math.min(naturalWidth, naturalHeight);
  const [wide, tall] = crop.turn % 2 ? [naturalHeight, naturalWidth] : [naturalWidth, naturalHeight];
  const within = (value: number, side: number) => { const spare = ((side / short) * crop.zoom - 1) / 2; return Math.max(-spare, Math.min(spare, value)); };
  return { ...crop, x: within(crop.x + x, wide), y: within(crop.y + y, tall) };
}
/** A quarter turn clockwise, around the middle of the square. */
export const turned = (crop: Crop): Crop => ({ ...crop, x: -crop.y, y: crop.x, turn: (crop.turn + 1) % 4 });

export function paint(canvas: HTMLCanvasElement, image: HTMLImageElement, { zoom, x, y, turn }: Crop) {
  const { width: size } = canvas;
  const context = canvas.getContext('2d')!;
  const { naturalWidth: wide, naturalHeight: tall } = image;
  const scale = (size / Math.min(wide, tall)) * zoom;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size, size);
  context.translate(size * (0.5 + x), size * (0.5 + y));
  context.rotate((turn * Math.PI) / 2);
  context.scale(scale, scale);
  context.drawImage(image, -wide / 2, -tall / 2);
}
