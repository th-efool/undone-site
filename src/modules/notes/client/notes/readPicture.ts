import type { Worker } from 'tesseract.js';

let worker: Promise<Worker> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

/** The words in a picture, read on this device. The reader is fetched the first time and let go when it has nothing to do. */
export async function readPicture(dataUrl: string): Promise<string> {
  clearTimeout(idle);
  worker ??= import('tesseract.js').then(({ createWorker }) => createWorker('eng'));
  try {
    const { data } = await (await worker).recognize(dataUrl);
    // Icons and noise come out as unsure, short scraps.
    return data.confidence > 40 ? data.text.replace(/\n{2,}/g, '\n').trim() : '';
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
