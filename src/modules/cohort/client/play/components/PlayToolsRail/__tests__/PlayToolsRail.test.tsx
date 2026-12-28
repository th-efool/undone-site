/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CaptureTools } from '@/src/modules/notes/shared/capture/useLessonCapture';
import { PlayToolsRail } from '../PlayToolsRail';

afterEach(cleanup);
const tools = (more: Partial<CaptureTools> = {}): CaptureTools => ({
  picture: vi.fn(), write: vi.fn(), record: vi.fn(), bookmark: vi.fn(), toggleList: vi.fn(), open: null, busy: false, count: 0, ...more,
});

it('runs each tool', () => {
  const given = tools();
  render(<PlayToolsRail bookmarked={false} tools={given} />);
  for (const [name, run] of [
    ['Save a picture', given.picture], ['Write a note', given.write], ['Record a voice note', given.record],
    ['Bookmark', given.bookmark], ['Saved from this lesson', given.toggleList],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name }));
    expect(run).toHaveBeenCalledTimes(1);
  }
});

it('shows what is on and the saved count', () => {
  render(<PlayToolsRail bookmarked tools={tools({ open: 'record', busy: true, count: 5 })} />);
  expect(screen.getByRole('button', { name: 'Remove bookmark' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: 'Stop and save the voice note' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save a picture' }).disabled).toBe(true);
  expect(screen.getByRole('button', { name: '5 saved from this lesson' })).toBeDefined();
});
