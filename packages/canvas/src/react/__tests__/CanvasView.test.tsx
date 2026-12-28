// @vitest-environment jsdom
import React, { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createStore } from '../../core/store.js';
import { emptyDoc } from '../../core/types.js';
import { rect } from '../../core/__tests__/fixtures.js';
import { CanvasView, type CanvasHandle } from '../CanvasView.js';

afterEach(() => {
  cleanup();
});

describe('CanvasView', () => {
  it('renders visible objects, culls offscreen objects, and supports custom renderBlock', () => {
    const store = createStore(emptyDoc());
    store.apply([
      { op: 'put', object: rect('visible-rect', { x: 40, y: 40, w: 120, h: 60, label: 'Hello' }) },
      { op: 'put', object: rect('far-rect', { x: 50000, y: 50000, w: 100, h: 50, label: 'Far' }) },
      {
        op: 'put',
        object: {
          id: 'blk-1',
          type: 'block',
          x: 200,
          y: 40,
          w: 220,
          h: 100,
          rotation: 0,
          z: 2,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          blockType: 'undone:capture',
          props: { title: 'Lesson 1' },
        },
      },
    ]);

    const { container } = render(
      <div style={{ width: 800, height: 600 }}>
        <CanvasView
          store={store}
          renderBlock={({ object }) => (
            <div data-testid="custom-block">{String(object.props.title)}</div>
          )}
        />
      </div>,
    );

    expect(container.querySelector('[data-object-id="visible-rect"]')).not.toBeNull();
    expect(container.querySelector('[data-object-id="far-rect"]')).toBeNull();
    expect(screen.getByTestId('custom-block').textContent).toBe('Lesson 1');
  });

  it('reacts to remote store ops immediately without polling', () => {
    const store = createStore(emptyDoc());
    const { container } = render(<CanvasView store={store} />);
    expect(container.querySelector('[data-object-id="remote-1"]')).toBeNull();

    act(() => {
      store.apply(
        [{ op: 'put', object: rect('remote-1', { x: 30, y: 30, w: 100, h: 50, label: 'Synced' }) }],
        { origin: 'remote' },
      );
    });

    expect(container.querySelector('[data-object-id="remote-1"]')).not.toBeNull();
    expect(store.canUndo()).toBe(false);
  });

  it('switches tools via toolbar, supports readOnly mode, and exposes CanvasHandle', () => {
    const store = createStore(emptyDoc());
    store.apply([{ op: 'put', object: rect('r1', { x: 20, y: 20, w: 100, h: 60 }) }]);
    const ref = createRef<CanvasHandle>();

    const { rerender, container } = render(<CanvasView store={store} canvasRef={ref} />);
    expect(container.querySelector('[data-canvas-toolbar="true"]')).not.toBeNull();

    fireEvent.click(screen.getByLabelText('Rectangle (R)'));
    expect(ref.current?.getController().getState().tool).toBe('rect');
    expect(ref.current?.exportSvg()).toContain('<svg');

    rerender(<CanvasView store={store} readOnly canvasRef={ref} />);
    expect(container.querySelector('[data-canvas-toolbar="true"]')).toBeNull();
  });

  it('renders live peer cursors via PresenceOverlay', () => {
    const store = createStore(emptyDoc());
    const { container } = render(
      <CanvasView
        store={store}
        peers={[{ peerId: 'p1', name: 'Arjun', color: '#4ade80', cursor: { x: 120, y: 80 } }]}
      />,
    );
    expect(container.querySelector('[data-peer-cursor="p1"]')?.textContent).toContain('Arjun');
  });
});
