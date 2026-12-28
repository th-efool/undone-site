/** Pictures of what is playing. A video of our own is drawn as it is; anything else is taken from this very tab. */

export interface Picture { dataUrl: string; mimeType: string; width: number; height: number }
/** `none`: this browser cannot. `refused`: the person said no, or chose something other than this tab. */
export type PictureResult = Picture | 'none' | 'refused';

const WIDEST = 1600;

type TabTrack = MediaStreamTrack & { restrictTo?: (target: unknown) => Promise<void>; cropTo?: (target: unknown) => Promise<void> };
type Targets = { RestrictionTarget?: { fromElement(el: Element): Promise<unknown> }; CropTarget?: { fromElement(el: Element): Promise<unknown> } };

let tab: { stream: MediaStream; video: HTMLVideoElement; element?: Element } | null = null;

export const canTakeTab = () =>
  typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia) && ('RestrictionTarget' in window || 'CropTarget' in window);

/** The browser shows that a tab is shared for as long as this is on. */
export function letGoOfTab() {
  tab?.stream.getTracks().forEach((track) => track.stop());
  tab = null;
}

async function draw(source: CanvasImageSource, wide: number, high: number, fromScreen = false): Promise<Picture | null> {
  if (!wide || !high) return null;
  const scale = Math.min(1, WIDEST / wide);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(wide * scale);
  canvas.height = Math.round(high * scale);
  // No see-through parts, so that the drawing can show lines over it.
  const context = canvas.getContext('2d', { alpha: false })!;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (fromScreen && isBlack(context, canvas)) return null;
  let dataUrl = canvas.toDataURL('image/webp', 0.82);
  if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  return { dataUrl, mimeType: dataUrl.slice(5, dataUrl.indexOf(';')), width: canvas.width, height: canvas.height };
}

/** Protected video comes out black on the screen. In a video we can read, black is just a dark moment. */
function isBlack(context: CanvasRenderingContext2D, { width, height }: HTMLCanvasElement) {
  for (let i = 1; i < 12; i += 1) {
    for (let j = 1; j < 12; j += 1) {
      const [r, g, b] = context.getImageData(Math.floor((width * i) / 12), Math.floor((height * j) / 12), 1, 1).data;
      if (r + g + b > 24) return false;
    }
  }
  return true;
}

const nextFrame = (video: HTMLVideoElement) => new Promise<void>((done) => {
  // A paused video sends no new frames; then the last one is the right one.
  const timer = setTimeout(done, 700);
  video.requestVideoFrameCallback?.(() => { clearTimeout(timer); done(); });
});

async function openTab(): Promise<typeof tab> {
  if (tab?.stream.active) return tab;
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'browser', frameRate: 30 }, audio: false,
    preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude',
  } as DisplayMediaStreamOptions);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  tab = { stream, video };
  stream.getVideoTracks()[0].addEventListener('ended', () => { if (tab?.stream === stream) tab = null; });
  return tab;
}

async function fromTab(element: HTMLElement): Promise<PictureResult> {
  let open: typeof tab;
  try {
    open = await openTab();
  } catch {
    return 'refused';
  }
  const track = open!.stream.getVideoTracks()[0] as TabTrack;
  if (open!.element !== element) {
    const { RestrictionTarget, CropTarget } = window as Targets;
    // Only an element that stands on its own can be taken without what lies over it.
    element.style.isolation = 'isolate';
    let taken = false;
    if (RestrictionTarget && track.restrictTo) {
      taken = await RestrictionTarget.fromElement(element).then((target) => track.restrictTo!(target)).then(() => true, () => false);
    }
    if (!taken && CropTarget && track.cropTo) {
      taken = await CropTarget.fromElement(element).then((target) => track.cropTo!(target)).then(() => true, () => false);
    }
    if (!taken) {
      // Another tab or a window was picked. Nothing of that is kept.
      letGoOfTab();
      return 'refused';
    }
    open!.element = element;
    await nextFrame(open!.video);
  }
  await nextFrame(open!.video);
  const { video } = open!;
  return (await draw(video, video.videoWidth, video.videoHeight, true)) ?? 'none';
}

export async function takePicture(video: HTMLVideoElement | null, surface: HTMLElement | null): Promise<PictureResult> {
  if (video) {
    // Nothing on screen yet, so there is nothing to take.
    if (video.readyState < 2) return 'none';
    try {
      return (await draw(video, video.videoWidth, video.videoHeight)) ?? 'none';
    } catch {
      // A video from another site may be watched but not read.
    }
  }
  const element = video ?? surface;
  return element && canTakeTab() ? fromTab(element) : 'none';
}

/** The cover of a lesson, through our own image route, since other sites do not let us read theirs. */
export async function readCover(url: string | null | undefined): Promise<Picture | null> {
  if (!url) return null;
  try {
    const own = url.startsWith('/') ? url : `/_next/image?url=${encodeURIComponent(url)}&w=640&q=75`;
    const response = await fetch(own);
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob());
    return await draw(bitmap, bitmap.width, bitmap.height);
  } catch {
    return null;
  }
}

export const readFile = (file: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result));
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(file);
});
