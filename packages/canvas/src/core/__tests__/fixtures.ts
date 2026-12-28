import type { ShapeObject } from '../types.js';

export const rect = (id: string, extra: Partial<ShapeObject> = {}): ShapeObject => ({
  id,
  type: 'shape',
  kind: 'rect',
  x: 0,
  y: 0,
  w: 100,
  h: 50,
  rotation: 0,
  z: 1,
  parentId: null,
  locked: false,
  opacity: 1,
  meta: {},
  stroke: { color: '#fff', width: 2, style: 'solid', sketch: 0 },
  fill: null,
  label: '',
  ...extra,
});
