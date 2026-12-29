import type { Worker } from 'tesseract.js';

type Spot = [number, number, number, number];
let worker: Promise<Worker> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

/** The words in a picture, read on this device. The reader is fetched the first time and let go when it has nothing to do. */
export async function readPicture(dataUrl: string): Promise<string> {
  return withReader(async (reader) => {
    const { data } = await reader.recognize(dataUrl);
    // Icons and noise come out as unsure, short scraps.
    return data.confidence > 40 ? data.text.replace(/\n{2,}/g, '\n').trim() : '';
  });
}

/** Where its words stand, line by line, as parts of the picture. */
export async function findWords(dataUrl: string): Promise<Spot[]> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const [w, h] = [image.naturalWidth, image.naturalHeight];
  return withReader(async (reader) => {
    const { data } = await reader.recognize(dataUrl);
    return (data.lines ?? []).filter((line) => line.confidence > 50 && /[\p{L}\d]{2}/u.test(line.text)).map(({ bbox: b }): Spot => {
      const [x, y] = [Math.max(0, b.x0 / w - 0.004), Math.max(0, b.y0 / h - 0.004)];
      return [x, y, Math.min(1 - x, (b.x1 - b.x0) / w + 0.008), Math.min(1 - y, (b.y1 - b.y0) / h + 0.008)];
    });
  });
}

async function withReader<T>(run: (reader: Worker) => Promise<T>): Promise<T> {
  clearTimeout(idle);
  worker ??= import('tesseract.js').then(({ createWorker }) => createWorker('eng'));
  try {
    return await run(await worker);
  } catch (error) {
    worker = null;
    throw error;
  } finally {
    clearTimeout(idle);
    idle = setTimeout(() => {
      void worker?.then((one) => one.terminate()).catch(() => undefined);
      worker = null;
    }, 60_000);
  }
}
