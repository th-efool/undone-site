'use client';

import React, { useEffect, useLayoutEffect, useRef } from 'react';
import type { CanvasStore } from '@undone/canvas/core';
import type { CanvasSceneData } from '../types';
import { sceneToCanvasDoc } from '../NotesCanvas/sceneBridge';
import { mountTiles, type OtherPage, type PageTask, type TilesHandle } from './engine';
import { escapeHtml } from './richtext';
import { readTile, type Tile } from './tile';
import './tiles.css';

/** Another note that Find looks in: a drawing, or the words of a board. */
export interface FindablePage { id: string; name: string; scene?: CanvasSceneData; text?: string }

/** What the app around the page gives it. All of it is optional: a shared note has none. */
export interface PageLink {
  name?: string;
  onTasks?: (tasks: PageTask[]) => void;
  /** Tasks ticked in the app's own list, by title. */
  tasksDone?: ReadonlyMap<string, boolean>;
  otherPages?: () => Promise<FindablePage[]>;
  openPage?: (id: string) => void;
  readPicture?: (dataUrl: string) => Promise<string>;
  /** Where in the app's bar the page puts its own tools. */
  toolbar?: HTMLElement | null;
}

const words = (id: string, text: string): Tile => ({
  id, k: 'text', x: 0, y: 0, w: 300, hue: 4, tone: 2, p: null, at: 0, html: text.split('\n').map((line) => `<div>${escapeHtml(line)}</div>`).join(''),
});

function toOtherPage({ id, name, scene, text }: FindablePage): OtherPage {
  if (!scene) return { id, name, tiles: text?.trim() ? [words(id, text)] : [] };
  const objects = Object.values(sceneToCanvasDoc(scene).objects);
  return { id, name, tiles: objects.flatMap((object) => readTile(object) ?? (object.type === 'text' && object.text.trim() ? words(object.id, object.text) : [])) };
}

export function NotesTiles({ store, noteId, isReadOnly, page }: { store: CanvasStore; noteId: string; isReadOnly: boolean; page?: PageLink }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<TilesHandle | null>(null);
  const pageRef = useRef(page);
  // Before the page is made, and again whenever what the app gives it changes.
  useLayoutEffect(() => {
    pageRef.current = page;
  });
  const reads = Boolean(page?.readPicture);
  const tells = Boolean(page?.onTasks);
  const toolbar = page?.toolbar;

  // A layout effect, so leaving a note saves what is being typed before the host stops listening.
  useLayoutEffect(() => {
    const handle = mountTiles(rootRef.current!, {
      store,
      noteId,
      readOnly: isReadOnly,
      name: () => pageRef.current?.name?.trim() || 'Untitled note',
      onTasks: tells ? (tasks) => pageRef.current?.onTasks?.(tasks) : undefined,
      readPicture: reads ? (dataUrl) => pageRef.current!.readPicture!(dataUrl) : undefined,
      otherPages: async () => ((await pageRef.current?.otherPages?.()) ?? []).map(toOtherPage),
      openPage: (id) => pageRef.current?.openPage?.(id),
      toolbar,
    });
    handleRef.current = handle;
    return () => {
      handleRef.current = null;
      handle.destroy();
    };
  }, [store, noteId, isReadOnly, reads, tells, toolbar]);

  const tasksDone = page?.tasksDone;
  useEffect(() => {
    if (tasksDone?.size) handleRef.current?.setTasksDone(tasksDone);
  }, [tasksDone, store]);

  return <div ref={rootRef} />;
}
