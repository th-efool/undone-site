// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { cohortWorkspaceSchema } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';

vi.mock('@/src/client/interaction/hooks', () => ({
  useDispatchAction: () => async () => true,
}));

import { CurriculumStageView } from '../stages/CurriculumStageView';

const workspace = cohortWorkspaceSchema.parse({
  schemaVersion: 1, title: 'Distributed Systems', intent: 'Learn consensus', audience: 'Engineers', dailyMinutes: 30,
  sources: [{ id: 'source-1', version: 0, label: 'Notes', text: 'Consensus notes', checksum: 'a'.repeat(64), state: 'ready' }],
  chunks: [{ id: 'chunk-1', sourceId: 'source-1', sourceVersion: 0, start: 0, end: 15, text: 'Consensus', checksum: 'b'.repeat(64) }],
  lessons: [{ id: 'lesson-1', version: 0, title: 'Quorum basics', objective: 'Explain quorum intersection', sourceChunkIds: ['chunk-1'], pinned: true }],
  processing: { status: 'ready', stage: 'done', generation: 1, sourceFingerprint: 'c'.repeat(64), error: null },
});

describe('Journey Checkpoint 5: editable final preview', () => {
  afterEach(cleanup);
  const renderPreview = (dispatchAction = vi.fn(async () => true)) => render(<CurriculumStageView workspace={workspace} workspaceId="ws-1" dispatchAction={dispatchAction} onSelectLessonForChat={() => undefined} />);

  it('shows exactly Overview and Lessons without final-step source or community administration', () => {
    renderPreview();
    expect(screen.getByRole('button', { name: 'Overview' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Moments' })).toBeTruthy();
    expect(screen.queryByText(/Source material/i)).toBeNull();
    expect(screen.queryByText(/Community/i)).toBeNull();
    expect(screen.queryByText(/About the creator/i)).toBeNull();
  });

  it('saves a title via a display-only presentation action', async () => {
    const dispatchAction = vi.fn(async () => true);
    renderPreview(dispatchAction);
    fireEvent.click(screen.getByRole('button', { name: 'Edit cohort title' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Cohort title' }), { target: { value: 'Reliable systems' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(dispatchAction).toHaveBeenCalledWith({ type: 'edit_presentation', title: 'Reliable systems' }, undefined));
  });

  it('shows no invented level or outcomes, and saves a picked level', async () => {
    const dispatchAction = vi.fn(async () => true);
    renderPreview(dispatchAction);
    expect(screen.queryByText(/Build practical mastery/)).toBeNull();
    expect(screen.getAllByText('Nothing added yet.')).toHaveLength(2);
    const level = screen.getByRole('combobox', { name: 'Level' }) as HTMLSelectElement;
    expect(level.value).toBe('');
    fireEvent.change(level, { target: { value: 'ADVANCED' } });
    await waitFor(() => expect(dispatchAction).toHaveBeenCalledWith({ type: 'edit_presentation', difficulty: 'ADVANCED' }));
    await waitFor(() => expect(level.disabled).toBe(false));
    fireEvent.change(level, { target: { value: '' } });
    await waitFor(() => expect(dispatchAction).toHaveBeenLastCalledWith({ type: 'edit_presentation', difficulty: null }));
  });

  it('edits the pinned lesson title deliberately and opens the real public publish flow', async () => {
    const dispatchAction = vi.fn(async () => true);
    renderPreview(dispatchAction);
    fireEvent.click(screen.getByRole('button', { name: 'Moments' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit lesson 1' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Lesson title' }), { target: { value: 'Quorum reasoning' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(dispatchAction).toHaveBeenCalledWith(expect.objectContaining({ type: 'edit_lesson', lessonId: 'lesson-1', title: 'Quorum reasoning' }), [{ kind: 'lesson', id: 'lesson-1', version: 0 }]));
    fireEvent.click(screen.getByRole('button', { name: /Go live/ }));
    expect(screen.getByRole('dialog', { name: 'Publish cohort' })).toBeTruthy();
    // Private by default; public is an explicit opt-in.
    expect(screen.getByRole('radio', { name: /Just me/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: /Everyone/ }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('button', { name: /Start learning/ })).toBeTruthy();
  });
});
