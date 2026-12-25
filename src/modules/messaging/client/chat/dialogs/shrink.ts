export interface Facts { width?: number; height?: number }
const measure = (width: number, height: number, side: number) => { const scale = Math.min(1, side / Math.max(width, height)); return { width: Math.round(width * scale), height: Math.round(height * scale), scale }; };

/**
 * A photo no longer than `side` on its longest side, as webp (or jpeg where the browser cannot). A small photo, a moving one or
 * anything a browser cannot read stays as it is.
 */
export async function shrink(file: File, side: number): Promise<{ file: File } & Facts> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return { file };
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return { file };
  try {
    const { width, height, scale } = measure(picture.width, picture.height, side);
    if (scale === 1 || file.type === 'image/gif') return { file, width: picture.width, height: picture.height };
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(picture, 0, 0, width, height);
    const to = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.86));
    let blob = await to('image/webp');
    if (blob?.type !== 'image/webp') blob = await to('image/jpeg');
    if (!blob) return { file, width: picture.width, height: picture.height };
    return { file: new File([blob], `${file.name.replace(/\.\w+$/, '')}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`, { type: blob.type }), width, height };
  } finally {
    picture.close();
  }
}
export { measure as fitInto };

/** How large a film is, so its place in the chat is right before it loads. */
export function filmFacts(url: string): Promise<Facts> {
  return new Promise((done) => {
    const film = document.createElement('video');
    film.preload = 'metadata';
    film.onloadedmetadata = () => done(film.videoWidth ? { width: film.videoWidth, height: film.videoHeight } : {});
    film.onerror = () => done({});
    film.src = url;
  });
}
