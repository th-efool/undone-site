/**
 * Checks untrusted JSON (storage, sync, files) before it becomes a document. Unknown extra fields are kept.
 */
import { OBJECT_TYPES, SCHEMA_VERSION, type CanvasDoc, type ObjectType } from './types.js';

export type ParseResult = { ok: true; doc: CanvasDoc } | { ok: false; error: string };

const GRID_MODES = new Set(['none', 'dots', 'lines']);
const NUMBER_FIELDS = ['x', 'y', 'w', 'h', 'rotation', 'z', 'opacity'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const fail = (error: string): ParseResult => ({ ok: false, error });

function objectProblem(key: string, value: unknown): string | null {
  if (!isRecord(value)) return 'must be an object';
  if (value.id !== key) return 'id must match its key';
  if (!OBJECT_TYPES.includes(value.type as ObjectType)) return `unknown type "${String(value.type)}"`;
  for (const field of NUMBER_FIELDS) {
    if (!isFiniteNumber(value[field])) return `${field} must be a finite number`;
  }
  if (value.parentId !== null && typeof value.parentId !== 'string') return 'parentId must be a string or null';
  if (typeof value.locked !== 'boolean') return 'locked must be a boolean';
  if (!isRecord(value.meta)) return 'meta must be an object';
  switch (value.type) {
    case 'ink':
    case 'connector':
      return Array.isArray(value.points) ? null : 'points must be an array';
    case 'text':
      return typeof value.text === 'string' && isFiniteNumber(value.fontSize) ? null : 'text and fontSize are required';
    case 'media':
      return typeof value.assetId === 'string' ? null : 'assetId must be a string';
    case 'block':
      return typeof value.blockType === 'string' && isRecord(value.props) ? null : 'blockType and props are required';
    default:
      return null;
  }
}

export function parseCanvasDoc(input: unknown): ParseResult {
  if (!isRecord(input)) return fail('the canvas must be an object');
  if (input.schemaVersion !== SCHEMA_VERSION) return fail(`schemaVersion must be ${SCHEMA_VERSION}`);
  if (!isRecord(input.objects) || !isRecord(input.assets) || !isRecord(input.page)) {
    return fail('objects, assets and page are required');
  }
  for (const [key, value] of Object.entries(input.objects)) {
    const problem = objectProblem(key, value);
    if (problem) return fail(`objects.${key}: ${problem}`);
  }
  for (const [key, value] of Object.entries(input.assets)) {
    if (!isRecord(value) || value.id !== key || typeof value.mime !== 'string') {
      return fail(`assets.${key}: needs an id matching its key and a mime string`);
    }
  }
  const { background, grid } = input.page;
  if (typeof background !== 'string') return fail('page.background must be a string');
  if (!isRecord(grid) || !GRID_MODES.has(grid.mode as string) || !isFiniteNumber(grid.size) || grid.size <= 0) {
    return fail('page.grid needs a mode (none, dots, lines) and a positive size');
  }
  return { ok: true, doc: input as unknown as CanvasDoc };
}
