// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { ToastProvider } from '@/src/client/components/global/Toast/ToastProvider';
import { applyLessonOp, type LessonOp } from '@/src/modules/cohort/shared/lessons';
import type { DraftLesson, ManageHead, Outline } from '@/src/modules/cohort/shared/manage';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
import { Lessons } from '../Lessons';
import { HeadProvider } from '../useManage';

const lesson = (id: string): DraftLesson => ({ id, title: `Lesson ${id}`, description: '', hidden: false, kind: 'ARTICLE', minutes: 1, pieces: 1 });
let outline: Outline;
let sent: LessonOp[][];
beforeEach(() => {
  vi.stubGlobal('CSS', { escape: (text: string) => text });
  Element.prototype.getAnimations ??= () => [];
  Element.prototype.animate ??= vi.fn() as never;
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never;
  outline = [{ id: 's1', title: 'One', lessons: ['a', 'b'].map(lesson) }];
  sent = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.body) { const { steps } = JSON.parse(String(init.body)); sent.push(steps); for (const op of steps) outline = applyLessonOp(outline, op, new Set(), () => 'x'); return Response.json({ revision: sent.length }); }
    return Response.json(url.includes('overview') ? { numbers: { lessons: [] } } : { outline, draft: null, used: [], canEdit: true, chat: false });
  }));
  render(<QueryClientProvider client={new QueryClient()}><ToastProvider><HeadProvider value={{ id: 'co', title: 'Bread', role: 'owner', status: 'live', pictures: [], painted: '' } as unknown as ManageHead}><Lessons /></HeadProvider></ToastProvider></QueryClientProvider>);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('does only what the menu says, without opening the lesson too', async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'More for Lesson a' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Hide' }));
  await waitFor(() => expect(sent).toEqual([[{ do: 'hide-lesson', lessonId: 'a' }]]));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('moves with Alt and an arrow, and Ctrl+Z puts it back', async () => {
  fireEvent.keyDown(await screen.findByRole('button', { name: 'Lesson a' }), { key: 'ArrowDown', altKey: true });
  await waitFor(() => expect(outline[0].lessons.map((one) => one.id)).toEqual(['b', 'a']));
  fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
  await waitFor(() => expect(outline[0].lessons.map((one) => one.id)).toEqual(['a', 'b']));
});

it('asks before something is deleted, and offers no undo that could not work', async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'More for Lesson b' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
  expect(await screen.findByRole('dialog', { name: 'Delete “Lesson b”?' })).toBeTruthy();
  expect(sent).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(outline[0].lessons.map((one) => one.id)).toEqual(['a']));
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
});
