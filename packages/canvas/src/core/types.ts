/**
 * The canvas document: a flat map of typed objects, a map of assets, and page settings.
 * Plain JSON. No framework, no DOM, no host app concepts.
 */

export const SCHEMA_VERSION = 2 as const;

export type Id = string;

export interface Vec {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';

export interface Stroke {
  color: string;
  width: number;
  style: StrokeStyle;
  /** 0 draws clean geometry; 1 and 2 draw a hand-drawn wobble. */
  sketch: number;
}

interface BaseObject {
  id: Id;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Radians, clockwise, around the centre of the object's box. */
  rotation: number;
  /** Paint order: larger paints on top. Equal values paint in id order. */
  z: number;
  /** The frame that holds this object, if any. */
  parentId: Id | null;
  locked: boolean;
  /** 0 to 1. */
  opacity: number;
  /** Whatever a host or importer keeps with the object. The engine never reads it. */
  meta: Record<string, unknown>;
}

export type ShapeKind = 'rect' | 'ellipse' | 'diamond';

export interface ShapeObject extends BaseObject {
  type: 'shape';
  kind: ShapeKind;
  stroke: Stroke;
  fill: string | null;
  label: string;
}

/** Relative to the object's x and y. Pressure is 0 to 1. */
export type InkPoint = [x: number, y: number, pressure: number];

export interface InkObject extends BaseObject {
  type: 'ink';
  points: InkPoint[];
  stroke: Stroke;
}

export type Arrowhead = 'none' | 'arrow' | 'triangle' | 'dot' | 'bar';

export interface Endpoint {
  /** The object this end is attached to. */
  bind: Id | null;
  head: Arrowhead;
}

export interface ConnectorObject extends BaseObject {
  type: 'connector';
  /** Relative to the object's x and y. */
  points: Array<[x: number, y: number]>;
  start: Endpoint;
  end: Endpoint;
  stroke: Stroke;
  label: string;
}

export type FontFamily = 'sans' | 'serif' | 'mono' | 'hand';
export type TextAlign = 'left' | 'center' | 'right';

export interface TextObject extends BaseObject {
  type: 'text';
  text: string;
  fontSize: number;
  font: FontFamily;
  align: TextAlign;
  color: string;
}

export interface MediaObject extends BaseObject {
  type: 'media';
  assetId: Id;
  mime: string;
  alt: string;
}

export interface FrameObject extends BaseObject {
  type: 'frame';
  title: string;
}

/** The extension point: any React (or other) component a host registers under `blockType`. */
export interface BlockObject extends BaseObject {
  type: 'block';
  blockType: string;
  props: Record<string, unknown>;
}

export type CanvasObject =
  | ShapeObject
  | InkObject
  | ConnectorObject
  | TextObject
  | MediaObject
  | FrameObject
  | BlockObject;

export type ObjectType = CanvasObject['type'];

export const OBJECT_TYPES: readonly ObjectType[] = ['shape', 'ink', 'connector', 'text', 'media', 'frame', 'block'];

export interface Asset {
  id: Id;
  mime: string;
  /** Inline data, until the host moves the bytes into its own store. */
  dataUrl?: string;
  hash?: string;
  width?: number;
  height?: number;
}

export type GridMode = 'none' | 'dots' | 'lines';

export interface Page {
  background: string;
  grid: { mode: GridMode; size: number };
}

export interface CanvasDoc {
  schemaVersion: typeof SCHEMA_VERSION;
  objects: Record<Id, CanvasObject>;
  assets: Record<Id, Asset>;
  page: Page;
}

export const DEFAULT_PAGE: Page = { background: '#000000', grid: { mode: 'dots', size: 20 } };

export function emptyDoc(page: Partial<Page> = {}): CanvasDoc {
  return { schemaVersion: SCHEMA_VERSION, objects: {}, assets: {}, page: { ...DEFAULT_PAGE, ...page } };
}
