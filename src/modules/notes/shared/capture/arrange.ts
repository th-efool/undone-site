/**
 * Where captures stand on a drawing. Pure: drawing in, drawing out.
 *
 * Two ways in: `insert` puts one new capture in its place and only moves things aside to make room;
 * `tidy` lays every capture out again, on request. What the person drew keeps its place next to what
 * it was drawn beside, and a capture they moved by hand is left alone by `insert`.
 */
import { clock, dayTitle, lessonName, type CaptureKind, type CaptureMeta, type CaptureSettings } from './contracts';

export type El = Record<string, unknown> & {
  id: string; type: string; x: number; y: number; width: number; height: number;
  isDeleted?: boolean; points?: [number, number][]; groupIds?: string[]; containerId?: string | null;
  customData?: Record<string, unknown>; version?: number; text?: string;
};
export interface Block { meta: CaptureMeta; elements: El[] }

export const WIDTH = 480;
const COLUMN_GAP = 80;
const ITEM_GAP = 36;
const HEAD_GAP = 20;
const HEAD_SIZE = 28;

interface Box { x: number; y: number; right: number; bottom: number }
interface Capture { meta: CaptureMeta; elements: El[]; box: Box; moved: boolean }
interface Group { key: string; sort: Sort; x: number; y: number; bottom: number; items: Capture[]; head?: El }
type Sort = (number | string)[];
/** `x` and `y` are where we put it; anything else means the person moved it. */
interface Placed { x: number; y: number }

const placedOf = (el: El) => (el.customData?.placed as Placed | undefined);
const metaOf = (el: El) => el.customData?.capture as CaptureMeta | undefined;
const headOf = (el: El) => (el.customData?.captureHead as { key: string } | undefined)?.key;

export const compare = (a: Sort, b: Sort): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const [one, two] = [a[i] ?? 0, b[i] ?? 0];
    if (one !== two) return one < two ? -1 : 1;
  }
  return 0;
};

function boxOf(elements: El[]): Box {
  const box = { x: Infinity, y: Infinity, right: -Infinity, bottom: -Infinity };
  for (const el of elements) {
    // A line starts at x and y, but its points may lie left of or above that.
    const xs = el.points?.length ? el.points.map(([x]) => el.x + x) : [el.x, el.x + el.width];
    const ys = el.points?.length ? el.points.map(([, y]) => el.y + y) : [el.y, el.y + el.height];
    box.x = Math.min(box.x, ...xs); box.right = Math.max(box.right, ...xs);
    box.y = Math.min(box.y, ...ys); box.bottom = Math.max(box.bottom, ...ys);
  }
  return box;
}

const touches = (a: Box, b: Box) => a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;

function move(el: El, dx: number, dy: number): El {
  if (!dx && !dy) return el;
  const placed = placedOf(el);
  return {
    ...el, x: el.x + dx, y: el.y + dy, version: (el.version ?? 1) + 1,
    ...(placed && { customData: { ...el.customData, placed: { x: placed.x + dx, y: placed.y + dy } } }),
  };
}

const place = (el: El, x: number, y: number): El => ({
  ...el, x, y, version: (el.version ?? 1) + 1, customData: { ...el.customData, placed: { x, y } },
});

/** A copy made in the editor gets new groups, so it is an ordinary drawing of theirs. */
const belongs = (el: El) => {
  const meta = metaOf(el);
  return Boolean(meta && !el.isDeleted && (el.groupIds ?? []).includes(meta.id));
};

function read(elements: El[]) {
  const captures = new Map<string, Capture>();
  const heads: El[] = [];
  const own: El[] = [];
  for (const el of elements) {
    if (el.isDeleted) continue;
    if (belongs(el)) {
      const meta = metaOf(el)!;
      const known = captures.get(meta.id);
      if (known) known.elements.push(el);
      else captures.set(meta.id, { meta, elements: [el], box: { x: 0, y: 0, right: 0, bottom: 0 }, moved: false });
    } else if (headOf(el)) heads.push(el);
    else own.push(el);
  }
  for (const capture of captures.values()) {
    capture.box = boxOf(capture.elements);
    const [first] = capture.elements;
    const placed = placedOf(first);
    capture.moved = !placed || Math.abs(first.x - placed.x) > 1 || Math.abs(first.y - placed.y) > 1;
  }
  return { captures: [...captures.values()], heads, own };
}

const KINDS: Record<CaptureKind, [number, string]> = {
  picture: [0, 'Pictures'], text: [1, 'Written'], quote: [1, 'Written'], voice: [2, 'Voice'], moment: [3, 'Bookmarks'],
};

export function groupOf(meta: CaptureMeta, { groupBy }: CaptureSettings): { key: string; title: string | null; sort: Sort } {
  const { seasonOrder, lessonOrder, chunkOrder } = meta;
  switch (groupBy) {
    case 'piece': return { key: `piece:${meta.lessonId}:${meta.chunkId}`, title: meta.chunkTitle || meta.lessonTitle, sort: [seasonOrder, lessonOrder, chunkOrder] };
    case 'lesson': return { key: `lesson:${meta.lessonId}`, title: lessonName(meta), sort: [seasonOrder, lessonOrder] };
    case 'season': return { key: `season:${meta.cohortId}:${meta.seasonId ?? seasonOrder}`, title: meta.seasonTitle || `Season ${seasonOrder}`, sort: [seasonOrder] };
    case 'day': return { key: `day:${meta.day}`, title: dayTitle(meta.day), sort: [meta.day] };
    case 'kind': return { key: `kind:${KINDS[meta.kind][0]}`, title: KINDS[meta.kind][1], sort: [KINDS[meta.kind][0]] };
    case 'none': return { key: 'all', title: null, sort: [0] };
  }
}

const itemSort = (meta: CaptureMeta, { itemOrder }: CaptureSettings): Sort =>
  itemOrder === 'video'
    ? [meta.seasonOrder, meta.lessonOrder, meta.chunkOrder, meta.second ?? 0, meta.at]
    : [itemOrder === 'newest' ? -Date.parse(meta.at) : Date.parse(meta.at)];

/** The small line under a capture: what its heading does not say yet. */
export function captionOf(meta: CaptureMeta, { groupBy, noteFor }: CaptureSettings): string {
  const time = meta.second === undefined ? '' : clock(meta.second);
  const where = groupBy === 'piece' ? '' : groupBy === 'lesson' || noteFor === 'lesson' ? meta.chunkTitle : lessonName(meta);
  const parts = [where.length > 44 ? `${where.slice(0, 43).trimEnd()}…` : where, time].filter(Boolean);
  return parts.join(' · ') || 'From the lesson';
}

function heading(key: string, title: string, x: number, y: number): El {
  // Its box is one line high, so a very long title is cut instead of running into the first capture.
  const text = title.length > 32 ? `${title.slice(0, 31).trimEnd()}…` : title;
  return {
    ...baseElement(`head-${key}`), type: 'text', x, y, width: WIDTH, height: HEAD_SIZE * 1.25,
    text, originalText: text, fontSize: HEAD_SIZE, fontFamily: 2, textAlign: 'left', verticalAlign: 'top',
    containerId: null, autoResize: false, lineHeight: 1.25,
    customData: { captureHead: { key }, placed: { x, y } },
  };
}

export const baseElement = (id: string) => ({
  id, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1,
  strokeStyle: 'solid', roughness: 0, opacity: 100, groupIds: [] as string[], frameId: null, index: null,
  roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1,
  link: null as string | null, locked: false,
});

function groupsIn(scene: ReturnType<typeof read>, settings: CaptureSettings): Group[] {
  const groups = new Map<string, Group>();
  for (const capture of scene.captures) {
    if (capture.moved) continue;
    const { key, sort } = groupOf(capture.meta, settings);
    const { box } = capture;
    const watched = settings.groupOrder === 'watched';
    const group = groups.get(key) ?? { key, sort: watched ? [capture.meta.at] : sort, x: box.x, y: box.y, bottom: box.bottom, items: [] };
    if (watched && capture.meta.at < String(group.sort[0])) group.sort = [capture.meta.at];
    group.items.push(capture);
    group.x = Math.min(group.x, box.x);
    group.y = Math.min(group.y, box.y);
    group.bottom = Math.max(group.bottom, box.bottom);
    groups.set(key, group);
  }
  for (const head of scene.heads) {
    const group = groups.get(headOf(head)!);
    if (!group || Math.abs(head.x - group.x) > 1) continue;
    group.head = head;
    group.y = Math.min(group.y, head.y);
  }
  const all = [...groups.values()];
  for (const group of all) group.items.sort((a, b) => a.box.y - b.box.y);
  return all.sort((a, b) => (settings.direction === 'across' ? a.x - b.x : a.y - b.y));
}

const GROWS = new Set(['rectangle', 'ellipse', 'diamond', 'frame', 'magicframe']);

/**
 * Pushes everything past `line` along by `by`. A shape or line drawn across it grows, so a box around two
 * captures still goes around both. A capture is never torn.
 */
function open(elements: El[], axis: 'x' | 'y', line: number, by: number, band?: [number, number]): El[] {
  const [size, end] = axis === 'x' ? (['width', 'right'] as const) : (['height', 'bottom'] as const);
  const shift = (el: El, amount: number) => (axis === 'x' ? move(el, amount, 0) : move(el, 0, amount));
  const captureBoxes = new Map(read(elements).captures.map((capture) => [capture.meta.id, capture.box]));
  const amounts = new Map<string, number>();
  const moved = elements.map((el) => {
    if (el.isDeleted || el.containerId) return el;
    const box = (belongs(el) && captureBoxes.get(metaOf(el)!.id)) || boxOf([el]);
    if (band && ((box.x + box.right) / 2 < band[0] || (box.x + box.right) / 2 >= band[1])) return el;
    if (box[end] <= line) return el;
    const straddles = box[axis] < line;
    if (straddles && !belongs(el)) {
      if (GROWS.has(el.type) && !el.angle) {
        amounts.set(el.id, by / 2);
        return { ...el, [size]: el[size] + by, version: (el.version ?? 1) + 1 };
      }
      if ((el.type === 'arrow' || el.type === 'line') && el.points) {
        const i = axis === 'x' ? 0 : 1;
        const startsPast = el[axis] >= line;
        const points = el.points.map((point) => {
          const past = el[axis] + point[i] >= line;
          const next: [number, number] = [point[0], point[1]];
          next[i] += (past ? by : 0) - (startsPast ? by : 0);
          return next;
        });
        const spread = points.map((point) => point[i]);
        const next = { ...el, points, [size]: Math.max(...spread) - Math.min(...spread), version: (el.version ?? 1) + 1 };
        return startsPast ? shift(next, by) : next;
      }
    }
    if (straddles && (box[axis] + box[end]) / 2 < line) return el;
    amounts.set(el.id, by);
    return shift(el, by);
  });
  // Words inside a shape go where the shape went.
  return moved.map((el) => (el.containerId && amounts.has(el.containerId) ? shift(el, amounts.get(el.containerId)!) : el));
}

/** The first spot at or after `at` where nothing stands, going down or to the right. */
function freeSpot(elements: El[], at: Placed, height: number, axis: 'x' | 'y'): Placed {
  const boxes = elements.filter((el) => !el.isDeleted).map((el) => boxOf([el]));
  const spot = { ...at };
  for (let guard = 0; guard <= boxes.length; guard += 1) {
    const here = { x: spot.x, y: spot.y, right: spot.x + WIDTH, bottom: spot.y + height };
    const hit = boxes.filter((box) => touches(here, box));
    if (!hit.length) break;
    if (axis === 'x') spot.x = Math.max(...hit.map((box) => box.right)) + COLUMN_GAP;
    else spot.y = Math.max(...hit.map((box) => box.bottom)) + ITEM_GAP;
  }
  return spot;
}

const put = (block: Block, at: Placed): El[] => {
  const box = boxOf(block.elements);
  return block.elements.map((el) => place(el, at.x + el.x - box.x, at.y + el.y - box.y));
};

export function insert(elements: El[], block: Block, settings: CaptureSettings): El[] {
  const { meta } = block;
  const box = boxOf(block.elements);
  const height = box.bottom - box.y;
  const scene = read(elements);
  const groups = groupsIn(scene, settings);
  const { key, title, sort: courseSort } = groupOf(meta, settings);
  const sort: Sort = settings.groupOrder === 'watched' ? [meta.at] : courseSort;
  const across = settings.direction === 'across';
  const group = groups.find((one) => one.key === key);

  if (!group) {
    const headHeight = title ? HEAD_SIZE * 1.25 + HEAD_GAP : 0;
    const total = headHeight + height;
    const next = groups.find((one) => compare(one.sort, sort) > 0);
    let result = elements;
    let at: Placed;
    if (next) {
      at = across ? { x: next.x, y: Math.min(...groups.map((one) => one.y)) } : { x: next.x, y: next.y };
      result = across
        ? open(elements, 'x', next.x - COLUMN_GAP / 2, WIDTH + COLUMN_GAP)
        : open(elements, 'y', next.y - COLUMN_GAP / 2, total + COLUMN_GAP);
    } else if (groups.length) {
      const last = groups[groups.length - 1];
      at = across
        ? { x: last.x + WIDTH + COLUMN_GAP, y: Math.min(...groups.map((one) => one.y)) }
        : { x: last.x, y: last.bottom + COLUMN_GAP };
      at = freeSpot(elements, at, total, across ? 'x' : 'y');
    } else {
      const all = elements.filter((el) => !el.isDeleted);
      const taken = all.length ? boxOf(all) : null;
      at = taken ? { x: taken.x, y: taken.bottom + COLUMN_GAP } : { x: 0, y: 0 };
    }
    // A heading left behind, its captures all gone or moved away, is replaced by the new one.
    const kept = result.filter((el) => headOf(el) !== key || el.isDeleted);
    return [
      ...kept,
      ...(title ? [heading(key, title, at.x, at.y)] : []),
      ...put(block, { x: at.x, y: at.y + headHeight }),
    ];
  }

  const own = itemSort(meta, settings);
  const next = group.items.find((item) => compare(itemSort(item.meta, settings), own) > 0);
  const band: [number, number] | undefined = across ? [group.x - COLUMN_GAP / 2, group.x + WIDTH + COLUMN_GAP / 2] : undefined;
  if (next) {
    return [
      ...open(elements, 'y', next.box.y - ITEM_GAP / 2, height + ITEM_GAP, band),
      ...put(block, { x: group.x, y: next.box.y }),
    ];
  }
  const after = across ? undefined : groups[groups.indexOf(group) + 1];
  // On one long page the next heading gives way, so only what stands before it can be in the way.
  const before = after ? elements.filter((el) => boxOf([el]).y < after.y - COLUMN_GAP / 2) : elements;
  const at = freeSpot(before, { x: group.x, y: group.bottom + ITEM_GAP }, height, 'y');
  const short = after ? at.y + height + COLUMN_GAP - after.y : 0;
  return [
    ...(after && short > 0 ? open(elements, 'y', after.y - COLUMN_GAP / 2, short) : elements),
    ...put(block, at),
  ];
}

/** Takes captures out. A heading with nothing left under it goes too. */
export function remove(elements: El[], ids: ReadonlySet<string>, settings: CaptureSettings): El[] {
  const left = elements.filter((el) => !(belongs(el) && ids.has(metaOf(el)!.id)));
  const keys = new Set(read(left).captures.map((capture) => groupOf(capture.meta, settings).key));
  return left.filter((el) => !headOf(el) || keys.has(headOf(el)!));
}

export const capturesIn = (elements: El[]): CaptureMeta[] => read(elements).captures.map((capture) => capture.meta);

/** One capture as a loose block, to be put somewhere else, with what was drawn on it. */
export function lift(elements: El[], id: string): Block & { drawn: El[] } | null {
  const scene = read(elements);
  const capture = scene.captures.find((one) => one.meta.id === id);
  if (!capture) return null;
  return { meta: capture.meta, elements: capture.elements, drawn: scene.own.filter((el) => on(el, capture, scene.own)) };
}

function on(el: El, capture: Capture, own: El[]): boolean {
  const holder = el.containerId ? own.find((one) => one.id === el.containerId) : null;
  const box = boxOf([holder ?? el]);
  const [x, y] = [(box.x + box.right) / 2, (box.y + box.bottom) / 2];
  // A box drawn around several captures belongs to none of them.
  const larger = box.right - box.x > (capture.box.right - capture.box.x) * 1.5 || box.bottom - box.y > (capture.box.bottom - capture.box.y) * 1.5;
  return !larger && x > capture.box.x - 16 && x < capture.box.right + 16 && y > capture.box.y - 16 && y < capture.box.bottom + 16;
}

/** Lays every capture out again, also those moved by hand. Drawings go along with the capture they were made on or under. */
export function tidy(elements: El[], settings: CaptureSettings): El[] {
  const scene = read(elements);
  if (!scene.captures.length) return elements;
  const start = boxOf([...scene.captures.flatMap((one) => one.elements), ...scene.heads]);

  const along = new Map<string, El[]>();
  const loose: El[] = [];
  for (const el of scene.own) {
    const box = boxOf([el]);
    const middle = (box.x + box.right) / 2;
    const under = scene.captures
      .filter((one) => middle > one.box.x - COLUMN_GAP / 2 && middle < one.box.x + WIDTH + COLUMN_GAP / 2 && box.y >= one.box.y && box.y - one.box.bottom < 300 && box.right - box.x < WIDTH * 1.5)
      .sort((a, b) => b.box.y - a.box.y)[0];
    const holder = scene.captures.find((one) => on(el, one, scene.own)) ?? under;
    if (holder) along.set(holder.meta.id, [...(along.get(holder.meta.id) ?? []), el]);
    else loose.push(el);
  }

  const groups = new Map<string, { title: string | null; sort: Sort; items: Capture[] }>();
  for (const capture of scene.captures) {
    const { key, title, sort } = groupOf(capture.meta, settings);
    const group = groups.get(key) ?? { title, sort: settings.groupOrder === 'watched' ? [capture.meta.at] : sort, items: [] };
    if (settings.groupOrder === 'watched' && capture.meta.at < String(group.sort[0])) group.sort = [capture.meta.at];
    group.items.push(capture);
    groups.set(key, group);
  }

  const done: El[] = [];
  const at = { x: start.x, y: start.y };
  for (const [key, group] of [...groups].sort(([, a], [, b]) => compare(a.sort, b.sort))) {
    let { y } = at;
    let wide = WIDTH;
    if (group.title) {
      const old = scene.heads.find((el) => headOf(el) === key);
      done.push(old ? place(old, at.x, y) : heading(key, group.title, at.x, y));
      y += HEAD_SIZE * 1.25 + HEAD_GAP;
    }
    for (const item of group.items.sort((a, b) => compare(itemSort(a.meta, settings), itemSort(b.meta, settings)))) {
      const drawn = along.get(item.meta.id) ?? [];
      const box = boxOf([...item.elements, ...drawn]);
      const [dx, dy] = [at.x - item.box.x, y - box.y];
      done.push(...item.elements.map((el) => recaption(place(el, el.x + dx, el.y + dy), item.meta, settings)), ...drawn.map((el) => move(el, dx, dy)));
      wide = Math.max(wide, box.right - item.box.x);
      y += box.bottom - box.y + ITEM_GAP;
    }
    if (settings.direction === 'across') at.x += wide + COLUMN_GAP;
    else at.y = y - ITEM_GAP + COLUMN_GAP;
  }

  // Loose drawings stay, unless the captures now stand there.
  const area = boxOf(done);
  const hit = loose.filter((el) => done.some((one) => touches(boxOf([one]), boxOf([el]))));
  const down = hit.length ? area.bottom + COLUMN_GAP - boxOf(hit).y : 0;
  const ids = new Set(hit.map((el) => el.id));
  return [...loose.map((el) => (ids.has(el.id) ? move(el, 0, down) : el)), ...done];
}

/** A caption nobody edited says what the new layout needs it to say. */
export function recaption(el: El, meta: CaptureMeta, settings: CaptureSettings): El {
  const written = el.customData?.caption as string | undefined;
  if (written === undefined || el.text !== written) return el;
  const text = captionOf(meta, settings);
  return { ...el, text, originalText: text, customData: { ...el.customData, caption: text } };
}

/**
 * The drawing in an editor and the stored one, after somebody else kept or took out captures meanwhile.
 * `known` are the captures the editor started from: stored but not known came from elsewhere, known but
 * no longer stored was taken out elsewhere.
 */
export function mergeCaptures(editor: El[], stored: El[], known: ReadonlySet<string>, settings: CaptureSettings): El[] {
  const here = new Set(capturesIn(editor).map((meta) => meta.id));
  const there = new Set(capturesIn(stored).map((meta) => meta.id));
  const gone = new Set([...known].filter((id) => here.has(id) && !there.has(id)));
  let result = gone.size ? remove(editor, gone, settings) : editor;
  for (const id of there) {
    if (known.has(id) || here.has(id)) continue;
    const block = lift(stored, id);
    if (block) result = insert(result, block, settings);
  }
  return result;
}
