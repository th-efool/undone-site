'use client';

import React, { useEffect, useLayoutEffect, useRef } from 'react';
import type { Asset, CanvasObject, CanvasStore } from '@undone/canvas/core';
import type { CanvasSceneData } from '../types';
import { canvasDocToScene, sceneToCanvasDoc } from '../NotesCanvas/sceneBridge';
import { mountTiles, type OtherPage, type PagePerson, type PageName, type PageTask, type PdfPage, type TilesHandle } from './engine';
import type { GridStyleId, NotebookStyleRules } from '../surfaces';
import { escapeHtml } from './richtext';
import type { Memory } from './study';
import { readTile, type Tile } from './tile';
import { isTilePage } from './elements';
import './tiles.css';

/** Another note that Find looks in: a drawing, or the words of a board. */
export interface FindablePage {
  id: string;
  name: string;
  scene?: CanvasSceneData;
  text?: string;
  /** In the same notebook. */
  near?: boolean;
}

/** What the app around the page gives it. All of it is optional: a shared note has none. */
export interface PageLink {
  name?: string;
  onTasks?: (tasks: PageTask[]) => void;
  /** Tasks ticked in the app's own list, by title. */
  tasksDone?: ReadonlyMap<string, boolean | string>;
  /** Starts the app's timer for a task written here. */
  focusOn?: (title: string, minutes: number | null) => void;
  otherPages?: () => Promise<FindablePage[]>;
  openPage?: (id: string, tile?: string) => void;
  /** The other pages that notes can be linked and sent to. */
  pages?: () => PageName[];
  newPage?: (name: string) => Promise<string>;
  readPage?: (id: string) => Promise<CanvasSceneData | null>;
  writePage?: (id: string, scene: CanvasSceneData) => Promise<void>;
  address?: (tile?: string) => string;
  goTo?: () => string | null;
  readPicture?: (dataUrl: string) => Promise<string>;
  /** The pages of a PDF as pictures with their words. */
  readPdf?: (file: Blob, most: number, onPage: (page: PdfPage) => Promise<void>) => Promise<number>;
  /** Where the words in a picture stand, as parts of its width and height. */
  findWords?: (dataUrl: string) => Promise<[number, number, number, number][]>;
  /** The day this notebook is studied for, as `YYYY-MM-DD`. */
  examOn?: string | null;
  /** Who else is here, and where. */
  people?: readonly PagePerson[];
  /** I chose a note, or write in it. */
  onWhere?: (tile: string | null, writing: boolean) => void;
  /** Letting other people read this page. */
  share?: { on: boolean; open: () => void };
  /** Where in the app's bar the page puts its own tools. */
  toolbar?: HTMLElement | null;
  /** Notebook color / grid / randomness rules and opener. */
  notebookStyle?: () => NotebookStyleRules | undefined;
  onOpenNotebookStyle?: () => void;
  defaultPage?: { background?: string; gridStyle?: GridStyleId; gridSize?: number };
}

const words = (id: string, text: string): Tile => ({
  id, k: 'text', x: 0, y: 0, w: 300, hue: 4, tone: 2, p: null, at: 0, html: text.split('\n').map((line) => `<div>${escapeHtml(line)}</div>`).join(''),
});

function toOtherPage({ id, name, scene, text, near }: FindablePage): OtherPage {
  if (!scene) return { id, name, near, tiles: text?.trim() ? [words(id, text)] : [] };
  const doc = sceneToCanvasDoc(scene);
  const objects = Object.values(doc.objects);
  return { id, name, near, picture: (tile) => (tile.f && doc.assets[tile.f]?.dataUrl) || '', tiles: objects.flatMap((object) => readTile(object) ?? (object.type === 'text' && object.text.trim() ? words(object.id, object.text) : [])) };
}

/** The page with these notes under what it already has. New ids, so a copy never fights with where it came from. */
export function withNotes(scene: CanvasSceneData | null, objects: readonly CanvasObject[]): CanvasSceneData {
  const doc = sceneToCanvasDoc(scene);
  if (!isTilePage(doc, true)) throw new Error('That page is a drawing.');
  const there = Object.values(doc.objects);
  const top = there.length ? Math.max(...there.map((object) => object.y + object.h)) + 60 : 0;
  const left = there.length ? Math.min(...there.map((object) => object.x)) : 0;
  const [x, y] = [Math.min(...objects.map((object) => object.x)), Math.min(...objects.map((object) => object.y))];
  const ids = new Map(objects.map((object) => [object.id, doc.objects[object.id] ? crypto.randomUUID() : object.id]));
  const next = { ...doc, objects: { ...doc.objects }, assets: { ...doc.assets } };
  for (const object of objects) {
    const tile = readTile(object);
    if (!tile) continue;
    const { asset, ...meta } = (object.meta ?? {}) as { asset?: Asset } & Record<string, unknown>;
    if (asset) next.assets[asset.id] = asset;
    const kept = {
      ...((object.type === 'block' ? object.props.tile : meta.tile) as Record<string, unknown>),
      p: tile.p && ids.has(tile.p.id) ? { ...tile.p, id: ids.get(tile.p.id)! } : null,
      links: tile.links?.flatMap((link) => (ids.has(link.to) ? [{ ...link, to: ids.get(link.to)! }] : [])),
    };
    const id = ids.get(object.id)!;
    const placed = { ...object, id, x: object.x - x + left, y: object.y - y + top };
    next.objects[id] = (placed.type === 'block' ? { ...placed, props: { ...placed.props, tile: kept } } : { ...placed, meta: { ...meta, tile: kept } }) as CanvasObject;
  }
  return canvasDocToScene(next);
}

/** The page with these cards remembered, and nothing else touched. */
export function withMemory(scene: CanvasSceneData, how: Readonly<Record<string, Record<string, Memory>>>): CanvasSceneData {
  const doc = sceneToCanvasDoc(scene);
  const objects = { ...doc.objects };
  for (const [id, cards] of Object.entries(how)) {
    const object = objects[id];
    if (!object || !readTile(object)) continue;
    const keep = (tile: unknown) => ({ ...(tile as Tile), sr: { ...(tile as Tile).sr, ...cards } });
    objects[id] = (object.type === 'block' ? { ...object, props: { ...object.props, tile: keep(object.props.tile) } } : { ...object, meta: { ...object.meta, tile: keep(object.meta.tile) } }) as CanvasObject;
  }
  return canvasDocToScene({ ...doc, objects });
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
  const pdfs = Boolean(page?.readPdf);
  const finds = Boolean(page?.findWords);
  const tells = Boolean(page?.onTasks);
  const times = Boolean(page?.focusOn);
  const toolbar = page?.toolbar;
  const links = Boolean(page?.pages && page.newPage && page.readPage && page.writePage && page.address);

  // A layout effect, so leaving a note saves what is being typed before the host stops listening.
  useLayoutEffect(() => {
    const handle = mountTiles(rootRef.current!, {
      store,
      noteId,
      readOnly: isReadOnly,
      name: () => pageRef.current?.name?.trim() || 'Untitled note',
      onTasks: tells ? (tasks) => pageRef.current?.onTasks?.(tasks) : undefined,
      focusOn: times ? (title, minutes) => pageRef.current?.focusOn?.(title, minutes) : undefined,
      readPicture: reads ? (dataUrl) => pageRef.current!.readPicture!(dataUrl) : undefined,
      findWords: finds ? (dataUrl) => pageRef.current!.findWords!(dataUrl) : undefined,
      readPdf: pdfs ? (file, most, onPage) => pageRef.current!.readPdf!(file, most, onPage) : undefined,
      share: () => pageRef.current?.share ?? null,
      examOn: () => pageRef.current?.examOn ?? null,
      onWhere: (tile, writing) => pageRef.current?.onWhere?.(tile, writing),
      notebookStyle: () => pageRef.current?.notebookStyle?.(),
      onOpenNotebookStyle: () => pageRef.current?.onOpenNotebookStyle?.(),
      defaultPage: pageRef.current?.defaultPage,
      otherPages: async () => ((await pageRef.current?.otherPages?.()) ?? []).map(toOtherPage),
      openPage: (id, tile) => pageRef.current?.openPage?.(id, tile),
      ...(links && {
        pages: () => pageRef.current?.pages?.() ?? [],
        newPage: (name: string) => pageRef.current!.newPage!(name),
        send: async (id: string, objects: CanvasObject[]) => pageRef.current!.writePage!(id, withNotes(await pageRef.current!.readPage!(id), objects)),
        remember: async (id: string, how: Record<string, Record<string, Memory>>) => {
          const scene = await pageRef.current!.readPage!(id);
          if (scene) await pageRef.current!.writePage!(id, withMemory(scene, how));
        },
        address: (tile?: string) => pageRef.current!.address!(tile),
        goTo: () => pageRef.current?.goTo?.() ?? null,
      }),
      toolbar,
    });
    handleRef.current = handle;
    return () => {
      handleRef.current = null;
      handle.destroy();
    };
  }, [store, noteId, isReadOnly, reads, finds, pdfs, tells, times, links, toolbar]);

  const shared = page?.share?.on;
  useEffect(() => handleRef.current?.refreshTools(), [shared, store]);

  const people = page?.people;
  useEffect(() => handleRef.current?.setPeople(people ?? []), [people, store, toolbar]);

  const tasksDone = page?.tasksDone;
  useEffect(() => {
    if (tasksDone?.size) handleRef.current?.setTasksDone(tasksDone);
  }, [tasksDone, store]);

  return <div ref={rootRef} />;
}
