// @vitest-environment jsdom
import React, { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createStore } from '../../core/store.js';
import { emptyDoc } from '../../core/types.js';
import { CanvasView, type CanvasHandle } from '../../react/CanvasView.js';
import { BUILTIN_BLOCKS } from '../builtins.js';
import { createReactBlockRenderer } from '../focus.js';
import { createBlockRegistry } from '../registry.js';

afterEach(() => {
  cleanup();
});

describe('BlockShell + createReactBlockRenderer inside CanvasView', () => {
  it('isolates pointer events until editing, enters edit on Enter, updates props, and exits on Escape', () => {
    const registry = createBlockRegistry(BUILTIN_BLOCKS);
    const renderBlock = createReactBlockRenderer(registry);
    const store = createStore(emptyDoc());
    store.apply([
      registry.createPutOp('note-card', {
        id: 'nc-1',
        x: 40,
        y: 40,
        z: 1,
        props: { title: 'Initial', body: 'Hello' },
      }),
    ]);

    const ref = createRef<CanvasHandle>();
    const { container } = render(
      <CanvasView store={store} canvasRef={ref} renderBlock={renderBlock} />,
    );

    const shell = container.querySelector('[data-block-shell="true"]') as HTMLElement;
    expect(shell.dataset.blockEditing).toBe('false');
    expect(shell.style.pointerEvents).toBe('none');

    // Select block and press Enter to enter edit mode
    ref.current!.getController().setSelection(['nc-1']);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;
    fireEvent.keyDown(root, { key: 'Enter' });

    expect(shell.dataset.blockEditing).toBe('true');
    expect(shell.style.pointerEvents).toBe('auto');

    const titleInput = screen.getByLabelText('Card title') as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'Updated Title' } });
    expect((store.getDoc().objects['nc-1'] as any).props.title).toBe('Updated Title');

    // Pressing Escape inside the block exits editing cleanly
    fireEvent.keyDown(titleInput, { key: 'Escape' });
    expect(shell.dataset.blockEditing).toBe('false');
  });

  it('sanitizes unsafe URLs in embedBlock and isolates throwing blocks with BlockErrorBoundary', () => {
    const registry = createBlockRegistry(BUILTIN_BLOCKS);
    registry.register({
      type: 'broken',
      label: 'Broken',
      defaultSize: { w: 200, h: 100 },
      defaultProps: () => ({}),
      render: () => {
        throw new Error('Boom');
      },
    });
    const renderBlock = createReactBlockRenderer(registry);
    const store = createStore(emptyDoc());
    store.apply([
      registry.createPutOp('embed', {
        id: 'em-bad',
        x: 20,
        y: 20,
        z: 1,
        props: { url: 'javascript:alert(1)', title: 'Unsafe' },
      }),
      registry.createPutOp('embed', {
        id: 'em-ok',
        x: 20,
        y: 160,
        z: 2,
        props: { url: 'https://undone.dev', title: 'Undone' },
      }),
      registry.createPutOp('broken', { id: 'brk-1', x: 400, y: 20, z: 3 }),
    ]);

    const { container } = render(<CanvasView store={store} renderBlock={renderBlock} />);
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(container.querySelector('a[href="https://undone.dev"]')).not.toBeNull();
    expect(container.querySelector('[data-block-error="true"]')?.textContent).toContain('broken');
  });
});
