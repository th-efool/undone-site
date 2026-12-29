// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emptyDoc } from '@undone/canvas/core';
import { NotesCanvas } from '../NotesCanvas';
import type { CanvasSceneData } from '../../types';

afterEach(cleanup);

describe('NotesCanvas (@undone/canvas)', () => {
  it('renders legacy v1 Excalidraw scenes cleanly', () => {
    const legacyScene: CanvasSceneData = {
      elements: [
        {
          id: 'rect-1',
          type: 'rectangle',
          x: 20,
          y: 20,
          width: 140,
          height: 60,
          angle: 0,
          strokeColor: '#e9ecef',
          backgroundColor: 'transparent',
          strokeWidth: 2,
          strokeStyle: 'solid',
          roughness: 1,
          opacity: 100,
          isDeleted: false,
        },
        {
          id: 'text-1',
          type: 'text',
          x: 20,
          y: 120,
          width: 120,
          height: 30,
          text: 'Legacy Note',
          originalText: 'Legacy Note',
          fontSize: 18,
          fontFamily: 2,
          textAlign: 'left',
          strokeColor: '#ffffff',
          isDeleted: false,
        },
      ],
      appState: { viewBackgroundColor: '#000000', gridSize: 20 },
      files: {},
    };

    const { container } = render(
      <NotesCanvas noteId="n-v1" initialScene={legacyScene} onSceneChange={vi.fn()} />,
    );

    expect(container.querySelector('[data-object-id="rect-1"]')).not.toBeNull();
    expect(container.querySelector('[data-object-id="text-1"]')?.textContent).toBe('Legacy Note');
  });

  it('renders native v2 media (GIF/video) and Undone blocks without MediaOverlay', () => {
    const doc = emptyDoc({ background: '#000000' });
    doc.assets['gif-asset'] = {
      id: 'gif-asset',
      mime: 'image/gif',
      dataUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
    };
    doc.assets['vid-asset'] = {
      id: 'vid-asset',
      mime: 'video/mp4',
      dataUrl: 'data:video/mp4;base64,AAAA',
    };
    doc.objects['m-gif'] = {
      id: 'm-gif',
      type: 'media',
      x: 20,
      y: 20,
      w: 120,
      h: 90,
      rotation: 0,
      z: 1,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: {},
      assetId: 'gif-asset',
      mime: 'image/gif',
      alt: 'gif',
    };
    doc.objects['m-vid'] = {
      id: 'm-vid',
      type: 'media',
      x: 160,
      y: 20,
      w: 200,
      h: 120,
      rotation: 0,
      z: 2,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: {},
      assetId: 'vid-asset',
      mime: 'video/mp4',
      alt: 'video',
    };
    doc.objects['cap-1'] = {
      id: 'cap-1',
      type: 'block',
      x: 20,
      y: 160,
      w: 320,
      h: 120,
      rotation: 0,
      z: 3,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: {},
      blockType: 'undone:capture',
      props: { title: 'Chunk 1', quote: 'Active recall works', caption: '0:42', link: '/play?cohort=c1' },
    };

    const { container } = render(
      <NotesCanvas
        noteId="n-v2"
        initialScene={{ doc: doc as unknown as Record<string, unknown>, elements: [], appState: { viewBackgroundColor: '#000000' }, files: {} }}
        onSceneChange={vi.fn()}
      />,
    );

    expect(container.querySelector('img')?.src).toContain('data:image/gif');
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.loop).toBe(true);
    expect(video?.playsInline).toBe(true);
    expect(screen.getByText('Active recall works')).toBeTruthy();
  });

  it('inserts Undone blocks, emits v2 doc in onSceneChange, and applies incoming updates', () => {
    const onSceneChange = vi.fn();
    const { container, rerender } = render(
      <NotesCanvas noteId="n-edit" forLessons initialScene={null} onSceneChange={onSceneChange} />,
    );

    fireEvent.click(screen.getByText('+ Markdown'));
    expect(onSceneChange).toHaveBeenCalled();
    const emitted = onSceneChange.mock.calls[0]![0] as CanvasSceneData;
    expect(emitted.doc).toBeDefined();
    expect(Object.values((emitted.doc as any).objects)).toHaveLength(1);

    const done = vi.fn();
    rerender(
      <NotesCanvas
        noteId="n-edit"
        forLessons
        initialScene={null}
        onSceneChange={onSceneChange}
        incoming={{
          merge: (shown) => [
            ...shown,
            { id: 'ext-1', type: 'text', x: 10, y: 10, width: 100, height: 30, text: 'Captured', isDeleted: false },
          ],
          files: {},
          done,
        }}
      />,
    );
    expect(done).toHaveBeenCalled();
    expect(container.querySelector('[data-object-id="ext-1"]')?.textContent).toBe('Captured');
  });

  it('hides block insert bar and toolbar in isReadOnly mode', () => {
    const { container } = render(
      <NotesCanvas noteId="n-ro" forLessons initialScene={null} onSceneChange={vi.fn()} isReadOnly />,
    );
    expect(screen.queryByText('+ Note Card')).toBeNull();
    expect(container.querySelector('[data-canvas-toolbar="true"]')).toBeNull();
  });
});
