import { TALL, pictureOf, placeOf, thingOf, type Look } from '@/src/modules/social/shared/look';
import { arrange } from '@/src/modules/social/shared/photo';
import { WIDE } from './Picture';

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`No picture: ${src}`));
  image.src = src;
});
const W = 1600;
const H = 1000;
const EDGE = 28;
const MAT = 120;

/** The finished photo as one picture, drawn here in the browser, and handed to the phone's share sheet or saved. */
export async function sharePhoto({ place, people, me, caption }: { place: Look['place']; people: { look: Look }[]; me: number; caption: string }): Promise<'shared' | 'saved'> {
  const [backdrop, bodies, things] = await Promise.all([
    load(placeOf(place)), Promise.all(people.map(({ look }) => load(pictureOf(look)))),
    Promise.all(people.map(({ look }) => (look.company ? load(thingOf(look.company)) : null))), document.fonts.ready,
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, W, H);

  const [width, height] = [W - EDGE * 2, H - EDGE - MAT];
  pen.save();
  pen.translate(EDGE, EDGE);
  pen.beginPath();
  pen.rect(0, 0, width, height);
  pen.clip();
  const scale = Math.max(width / backdrop.width, height / backdrop.height);
  pen.drawImage(backdrop, (width - backdrop.width * scale) / 2, (height - backdrop.height * scale) * 0.8, backdrop.width * scale, backdrop.height * scale);
  const { poses } = arrange(people.length, me, WIDE);
  // The back row first, and from right to left: company stands to the right of its person, in front of the next one.
  const order = poses.map((_, index) => index).sort((a, b) => Number(poses[b].back) - Number(poses[a].back) || b - a);
  for (const index of order) {
    const pose = poses[index];
    const tall = (height * pose.h) / 100;
    const wide = (tall * 460) / 850;
    const left = (width * pose.x) / 100 - wide / 2;
    const feet = height - (height * pose.y) / 100;
    pen.drawImage(bodies[index], left, feet - tall * 0.986, wide, tall);
    const thing = things[index];
    const { company } = people[index].look;
    if (thing && company) {
      const size = tall * TALL[company];
      pen.drawImage(thing, left + wide * 0.68, feet - size + tall * 0.04, (size * thing.width) / thing.height, size);
    }
  }
  pen.restore();

  const root = getComputedStyle(document.documentElement);
  const font = root.getPropertyValue('--font-playfair-display') || getComputedStyle(document.body).getPropertyValue('--font-playfair-display') || 'serif';
  pen.fillStyle = '#08143d';
  pen.textBaseline = 'middle';
  pen.font = `600 46px ${font}`;
  pen.fillText(caption, EDGE + 8, H - MAT / 2);
  pen.textAlign = 'right';
  pen.fillStyle = '#5a6079';
  pen.font = `600 30px ${font}`;
  pen.fillText('Undone', W - EDGE - 8, H - MAT / 2);

  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((made) => (made ? resolve(made) : reject(new Error('No picture came out'))), 'image/jpeg', 0.92));
  const file = new File([blob], 'our-photo.jpg', { type: 'image/jpeg' });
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
