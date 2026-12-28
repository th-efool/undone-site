import { baseElement, captionOf, WIDTH, type Block, type El } from './arrange';
import type { CaptureInput, CaptureMeta, CaptureSettings } from './contracts';

type Measure = (line: string, size: number) => number;

let context: CanvasRenderingContext2D | null = null;
/** Helvetica and the fonts standing in for it on other systems share their widths; the rest is margin. */
const measureHere: Measure = (line, size) => {
  context ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!context) return line.length * size * 0.56;
  context.font = `${size}px Helvetica, Arial, sans-serif`;
  return context.measureText(line).width * 1.03;
};

/** Excalidraw shows the line breaks it is given, so they are made here. */
export function wrap(text: string, width: number, size: number, measure: Measure = measureHere): string {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (let word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, size) <= width) { line = next; continue; }
      if (line) out.push(line);
      line = '';
      while (measure(word, size) > width) {
        const letters = [...word]; // By character, so an emoji is never cut in half.
        let count = letters.length - 1;
        while (count > 1 && measure(letters.slice(0, count).join(''), size) > width) count -= 1;
        if (letters.length < 2) break;
        out.push(letters.slice(0, count).join(''));
        word = letters.slice(count).join('');
      }
      line = word;
    }
    out.push(line);
  }
  return out.join('\n');
}

export const lessonLink = ({ cohortId, lessonId, chunkId, second }: CaptureMeta, origin = window.location.origin) =>
  `${origin}/play?${new URLSearchParams({ cohort: cohortId, lesson: lessonId, chunk: chunkId, ...(second !== undefined && { t: String(Math.floor(second)) }) })}`;

export function buildBlock(input: CaptureInput, meta: CaptureMeta, settings: CaptureSettings, link: string): Block & { files: Record<string, { dataUrl: string; mimeType: string }> } {
  const files: Record<string, { dataUrl: string; mimeType: string }> = {};
  const elements: El[] = [];
  let y = 0;
  const tag = { groupIds: [meta.id], customData: { capture: meta } };
  const words = (text: string, size: number, id: string, extra: Partial<El> = {}): El => {
    const lines = wrap(text, WIDTH, size);
    return {
      ...baseElement(`${meta.id}-${id}`), ...tag, type: 'text', x: 0, y, width: WIDTH, height: lines.split('\n').length * size * 1.25,
      text: lines, originalText: text, fontSize: size, fontFamily: 2, textAlign: 'left', verticalAlign: 'top',
      containerId: null, autoResize: false, lineHeight: 1.25, ...extra,
    };
  };

  if (input.file) {
    const sound = input.kind === 'voice';
    const width = sound ? 320 : input.kind === 'moment' ? 240 : WIDTH;
    const height = sound ? 56 : Math.round(width * ((input.file.height ?? 9) / (input.file.width ?? 16)));
    files[`${meta.id}-file`] = input.file;
    elements.push({
      ...baseElement(`${meta.id}-media`), ...tag, type: 'image', x: 0, y, width, height, strokeColor: 'transparent',
      fileId: `${meta.id}-file`, status: 'saved', scale: [1, 1], crop: null, assetMimeType: input.file.mimeType,
    });
    y += height + 8;
  }
  if (input.text?.trim()) {
    const text = input.text.trim();
    const el = words(input.kind === 'quote' ? `“${text}”` : text, 20, 'text');
    elements.push(el);
    y += el.height + 8;
  }
  const caption = captionOf(meta, settings);
  elements.push(words(caption, 14, 'caption', {
    height: 14 * 1.25, text: caption, strokeColor: '#868e96', link, customData: { capture: meta, caption },
  }));
  return { meta, elements, files };
}
