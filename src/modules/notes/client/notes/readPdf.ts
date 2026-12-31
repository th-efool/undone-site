export interface PdfPage { n: number; image: Blob; ar: number; said: [number, number, number, number, string][] }

/** The pages of a PDF as pictures, with their words and where they stand. Read on this device. Gives back how many pages there are. */
export async function readPdf(file: Blob, most: number, onPage: (page: PdfPage) => Promise<void>): Promise<number> {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    for (let n = 1; n <= Math.min(pdf.numPages, most); n += 1) {
      const page = await pdf.getPage(n);
      const plain = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 1400 / Math.max(plain.width, plain.height)) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
      const image = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture'))), 'image/webp', 0.85));
      const { items } = await page.getTextContent();
      const said: PdfPage['said'] = [];
      for (const item of items) {
        if (!('str' in item) || !item.str.trim()) continue;
        // Its corner in the picture, whatever way the page is turned.
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]) as [number, number];
        const h = (Math.hypot(item.transform[2], item.transform[3]) * viewport.scale) / canvas.height;
        const w = (item.width * viewport.scale) / canvas.width;
        const [left, top] = [x / canvas.width, y / canvas.height - h];
        const last = said[said.length - 1];
        // Pieces of one line are one line.
        if (last && Math.abs(last[1] - top) < h * 0.4 && left >= last[0] && left - (last[0] + last[2]) < (h * canvas.height * 1.5) / canvas.width) {
          const space = left - (last[0] + last[2]) > (h * canvas.height * 0.12) / canvas.width && !/\s$/.test(last[4]) ? ' ' : '';
          last[4] += space + item.str;
          last[2] = left + w - last[0];
          continue;
        }
        if (left < 0 || top < 0 || left > 1 || top > 1) continue;
        said.push([left, top, Math.min(1 - left, w), Math.min(1 - top, h * 1.15), item.str]);
      }
      const round = (v: number) => Number(Math.max(0, Math.min(1, v)).toFixed(4));
      await onPage({ n, image, ar: canvas.width / canvas.height, said: said.slice(0, 400).map(([a, b, c, d, words]) => [round(a), round(b), round(c), round(d), words.trim()]) });
      page.cleanup();
    }
    return pdf.numPages;
  } finally {
    await task.destroy();
  }
}
