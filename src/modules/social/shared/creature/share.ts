const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('A creature did not load'));
  image.src = src;
});
const W = 1600;
const H = 1000;
const FLOOR = 250;
const SIDE = 70;
/** Room beside and above a creature for what it wears. */
const EDGE = 20;
const HAT = 48;

/** Everybody on the stage as one picture, drawn here in the browser and never stored, handed to the phone's share sheet or saved. */
export async function shareStage(names: string[], caption: string): Promise<'shared' | 'saved'> {
  const bodies = await Promise.all([...document.querySelectorAll<SVGSVGElement>('[data-stage] [data-person] > svg')].map((svg) => {
    const copy = svg.cloneNode(true) as SVGSVGElement;
    // Hats and cups stick out of the body, and a picture of its own cuts at its edges.
    const own = svg.viewBox.baseVal;
    const [width, height] = [own.width + EDGE * 2, own.height + HAT + 4];
    copy.setAttribute('viewBox', `${own.x - EDGE} ${own.y - HAT} ${width} ${height}`);
    // Twice as large, so that it stays sharp.
    copy.setAttribute('width', String(width * 2));
    copy.setAttribute('height', String(height * 2));
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`);
  }));
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#dfeaf6';
  pen.fillRect(0, 0, W, H);
  pen.fillStyle = '#c3d6ea';
  pen.fillRect(0, H - FLOOR, W, FLOOR);
  const font = (name: string) => getComputedStyle(document.body).getPropertyValue(name) || 'serif';
  pen.fillStyle = '#0b1445';
  pen.textBaseline = 'middle';
  pen.font = `600 68px ${font('--font-playfair-display')}`;
  pen.fillText(caption, SIDE, 112);
  pen.textAlign = 'right';
  pen.font = `600 40px ${font('--font-playfair-display')}`;
  pen.fillText('Undone', W - SIDE, 112);
  pen.textAlign = 'center';
  const slot = (W - SIDE * 2) / bodies.length;
  const scale = Math.min(1.35, (slot * 0.92) / Math.max(...bodies.map(({ width }) => width)));
  pen.font = `700 ${Math.min(34, Math.max(20, slot / 5))}px ${font('--font-manrope-next')}`;
  bodies.forEach((body, index) => {
    const middle = SIDE + slot * (index + 0.5);
    pen.drawImage(body, middle - (body.width * scale) / 2, H - 150 - body.height * scale, body.width * scale, body.height * scale);
    pen.fillText(names[index] ?? '', middle, H - 100, slot - 12);
  });
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((made) => (made ? resolve(made) : reject(new Error('No picture came out'))), 'image/png'));
  const file = new File([blob], 'all-of-us.png', { type: 'image/png' });
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return 'shared';
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return 'saved';
}
