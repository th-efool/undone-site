/**
 * Framework-agnostic registry for first-class canvas block types.
 * Zero DOM or React dependencies; hosts supply their own renderer type `TNode`.
 */
import type { Op } from '../core/ops.js';
import type { BlockObject, Id } from '../core/types.js';

export interface BlockContext<TProps extends Record<string, unknown> = Record<string, unknown>> {
  object: BlockObject & { props: TProps };
  selected: boolean;
  editing: boolean;
  readOnly: boolean;
  zoom: number;
  updateProps: (patch: Partial<TProps>) => void;
  exitEdit: () => void;
}

export type BlockInteractionMode = 'edit-only' | 'always';

export interface BlockDefinition<
  TProps extends Record<string, unknown> = Record<string, unknown>,
  TNode = unknown,
> {
  type: string;
  label: string;
  defaultSize: { w: number; h: number };
  defaultProps: () => TProps;
  normalizeProps?: (raw: Record<string, unknown>) => TProps;
  render: (ctx: BlockContext<TProps>) => TNode;
  toMarkdown?: (object: BlockObject & { props: TProps }) => string;
  toThumbnailSvg?: (object: BlockObject & { props: TProps }) => string;
  interaction?: BlockInteractionMode;
}

export interface BlockPlacement {
  id: Id;
  x: number;
  y: number;
  z: number;
  w?: number;
  h?: number;
  parentId?: Id | null;
  props?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  opacity?: number;
  rotation?: number;
  locked?: boolean;
}

export interface BlockRegistry<TNode = unknown> {
  register<TProps extends Record<string, unknown>>(
    def: BlockDefinition<TProps, TNode>,
    options?: { replace?: boolean },
  ): BlockRegistry<TNode>;
  unregister(type: string): boolean;
  get(type: string): BlockDefinition<Record<string, unknown>, TNode> | undefined;
  has(type: string): boolean;
  list(): Array<BlockDefinition<Record<string, unknown>, TNode>>;
  normalizeBlockProps(object: BlockObject): Record<string, unknown>;
  createObject(type: string, placement: BlockPlacement): BlockObject;
  createPutOp(type: string, placement: BlockPlacement): Op;
}

export function createBlockRegistry<TNode = unknown>(
  initial: ReadonlyArray<BlockDefinition<any, TNode>> = [],
): BlockRegistry<TNode> {
  const defs = new Map<string, BlockDefinition<Record<string, unknown>, TNode>>();

  const registry: BlockRegistry<TNode> = {
    register(def, options = {}) {
      if (!def.type || typeof def.type !== 'string' || !def.type.trim()) {
        throw new Error('BlockDefinition.type must be a non-empty string.');
      }
      if (defs.has(def.type) && !options.replace) {
        throw new Error(`Block type "${def.type}" is already registered.`);
      }
      defs.set(def.type, def as unknown as BlockDefinition<Record<string, unknown>, TNode>);
      return registry;
    },

    unregister(type) {
      return defs.delete(type);
    },

    get(type) {
      return defs.get(type);
    },

    has(type) {
      return defs.has(type);
    },

    list() {
      return [...defs.values()];
    },

    normalizeBlockProps(object) {
      const def = defs.get(object.blockType);
      const raw = object.props && typeof object.props === 'object' ? object.props : {};
      if (!def) return { ...raw };
      if (def.normalizeProps) return def.normalizeProps(raw);
      return { ...def.defaultProps(), ...raw };
    },

    createObject(type, placement) {
      const def = defs.get(type);
      if (!def) {
        throw new Error(`Cannot create block of unregistered type "${type}".`);
      }
      const mergedRaw = { ...def.defaultProps(), ...(placement.props ?? {}) };
      const props = def.normalizeProps ? def.normalizeProps(mergedRaw) : mergedRaw;
      return {
        id: placement.id,
        type: 'block',
        x: placement.x,
        y: placement.y,
        w: placement.w ?? def.defaultSize.w,
        h: placement.h ?? def.defaultSize.h,
        rotation: placement.rotation ?? 0,
        z: placement.z,
        parentId: placement.parentId ?? null,
        locked: placement.locked ?? false,
        opacity: placement.opacity ?? 1,
        meta: placement.meta ? { ...placement.meta } : {},
        blockType: def.type,
        props,
      };
    },

    createPutOp(type, placement) {
      return { op: 'put', object: registry.createObject(type, placement) };
    },
  };

  for (const def of initial) {
    registry.register(def);
  }

  return registry;
}
