import React from 'react';
import type { BlockContext, BlockInteractionMode, BlockRegistry } from './registry.js';

interface BoundaryProps {
  blockType: string;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

export class BlockErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(_error: unknown): void {
    // Isolated per-block failure; avoid crashing the rest of the canvas.
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          data-block-error="true"
          style={{
            width: '100%',
            height: '100%',
            padding: 12,
            borderRadius: 10,
            border: '1px solid #ef4444',
            background: 'rgba(127, 29, 29, 0.35)',
            color: '#fecaca',
            fontSize: 13,
            fontFamily: 'system-ui, sans-serif',
            boxSizing: 'border-box',
          }}
        >
          Block failed to render: {this.props.blockType}
        </div>
      );
    }
    return this.props.children;
  }
}

export interface BlockShellProps {
  ctx: BlockContext<Record<string, unknown>>;
  interaction?: BlockInteractionMode;
  children: React.ReactNode;
}

function hasVerticalScrollContainer(target: EventTarget | null, root: HTMLElement): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== root) {
    if (node.scrollHeight > node.clientHeight + 1) return true;
    node = node.parentElement;
  }
  return false;
}

export const BlockShell: React.FC<BlockShellProps> = ({
  ctx,
  interaction = 'edit-only',
  children,
}) => {
  const interactive = !ctx.readOnly && (ctx.editing || interaction === 'always');

  return (
    <div
      data-block-shell="true"
      data-block-type={ctx.object.blockType}
      data-block-editing={String(ctx.editing)}
      onPointerDown={(e) => {
        if (interactive) e.stopPropagation();
      }}
      onDoubleClick={(e) => {
        if (ctx.editing) e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if (!ctx.editing) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          ctx.exitEdit();
          return;
        }
        e.stopPropagation();
      }}
      onWheel={(e) => {
        if (interactive && hasVerticalScrollContainer(e.target, e.currentTarget)) {
          e.stopPropagation();
        }
      }}
      style={{
        width: '100%',
        height: '100%',
        pointerEvents: interactive ? 'auto' : 'none',
        outline: ctx.editing ? '2px solid #38bdf8' : undefined,
        borderRadius: 10,
        boxSizing: 'border-box',
      }}
    >
      {children}
    </div>
  );
};

const BlockContent: React.FC<{ render: () => React.ReactNode }> = ({ render }) => <>{render()}</>;

export function createReactBlockRenderer(
  registry: BlockRegistry<React.ReactNode>,
  options: {
    fallback?: (ctx: BlockContext<Record<string, unknown>>) => React.ReactNode;
  } = {},
): (ctx: BlockContext<Record<string, unknown>>) => React.ReactNode {
  return (ctx) => {
    const def = registry.get(ctx.object.blockType);
    if (!def) {
      if (options.fallback) return options.fallback(ctx);
      return (
        <div
          data-block-unknown={ctx.object.blockType}
          style={{
            width: '100%',
            height: '100%',
            padding: 12,
            borderRadius: 10,
            border: '1px dashed #475569',
            background: '#0f172a',
            color: '#94a3b8',
            fontSize: 13,
            fontFamily: 'system-ui, sans-serif',
            boxSizing: 'border-box',
          }}
        >
          Unknown block: {ctx.object.blockType}
        </div>
      );
    }

    const normalizedProps = registry.normalizeBlockProps(ctx.object);
    const normalizedCtx: BlockContext<Record<string, unknown>> = {
      ...ctx,
      object: { ...ctx.object, props: normalizedProps },
    };

    return (
      <BlockShell ctx={normalizedCtx} interaction={def.interaction ?? 'edit-only'}>
        <BlockErrorBoundary blockType={ctx.object.blockType}>
          <BlockContent render={() => def.render(normalizedCtx)} />
        </BlockErrorBoundary>
      </BlockShell>
    );
  };
}
