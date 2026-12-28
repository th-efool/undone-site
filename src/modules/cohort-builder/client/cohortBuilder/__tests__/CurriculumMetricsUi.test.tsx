// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { cohortWorkspaceSchema, type CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { CurriculumStageView } from '../stages/CurriculumStageView';
import { PhoneProvider } from '../mobile/phone';

afterEach(() => {
  cleanup();
});

function buildWorkspace(): CohortWorkspace {
  return cohortWorkspaceSchema.parse({
    schemaVersion: 1,
    title: 'Distributed Systems',
    intent: 'Learn consensus protocols',
    audience: 'Backend engineers',
    dailyMinutes: 20,
    sources: [
      {
        id: 'source-1',
        version: 0,
        label: 'Raft Paper Notes',
        text: 'Raft decomposes consensus into leader election and log replication.',
        checksum: 'a'.repeat(64),
        state: 'ready',
      },
    ],
    chunks: [
      {
        id: 'chunk-1',
        sourceId: 'source-1',
        sourceVersion: 0,
        start: 0,
        end: 66,
        text: 'Raft decomposes consensus into leader election and log replication.',
        checksum: 'b'.repeat(64),
      },
    ],
    chunkMetrics: {
      'chunk-1': {
        rating: 4.2,
        isKeyConcept: true,
        dimensions: { cognitive_load: 0.7 },
      },
    },
    lessons: [
      {
        id: 'lesson-1',
        version: 1,
        title: 'Leader Election Basics',
        objective: 'Explain how Raft elects a single leader per term.',
        sourceChunkIds: ['chunk-1'],
        pinned: false,
        metrics: {
          rating: 4.8,
          estimatedMinutes: 12,
          dimensions: {
            cognitive_load: 0.65,
            scaffolding_guidance: 0.8,
          },
        },
      },
    ],
    processing: {
      status: 'ready',
      stage: 'done',
      generation: 1,
      sourceFingerprint: 'c'.repeat(64),
      error: null,
    },
    journey: {
      version: 1,
      step: 'review',
      branch: 'have_material',
      processingStarted: true,
      intentVersion: 0,
    },
  });
}

describe('CurriculumMetricsUi', () => {
  it('renders lesson and chunk metrics badges and dispatches edit_lesson and edit_chunk_metrics', async () => {
    const dispatchAction = vi.fn().mockResolvedValue(true);
    const onOpenMcp = vi.fn();

    render(
      <CurriculumStageView
        workspace={buildWorkspace()}
        workspaceId="ws-1"
        revision={1}
        dispatchAction={dispatchAction}
        onSelectLessonForChat={() => undefined}
        onOpenMcp={onOpenMcp}
      />
    );

    // Desktop AI / MCP button triggers onOpenMcp
    fireEvent.click(screen.getByRole('button', { name: /AI \/ MCP/i }));
    expect(onOpenMcp).toHaveBeenCalledTimes(1);

    // Switch to Moments tab
    fireEvent.click(screen.getByRole('button', { name: 'Moments' }));

    // Lesson metrics badge & chunk metrics badge
    expect(screen.getByText(/★ 4\.8\/5/)).toBeTruthy();
    expect(screen.getByText(/~12 min/)).toBeTruthy();
    expect(screen.getByText(/2D metrics tuned/)).toBeTruthy();
    expect(screen.getByText(/★ 4\.2\/5 · Key concept · 1D tuned/)).toBeTruthy();

    // Tune chunk metrics in EvidenceDrawer
    const chunkRatingInput = screen.getByLabelText('Rating (0–5)');
    fireEvent.change(chunkRatingInput, { target: { value: '4.6' } });
    const chunkSlider = screen.getByLabelText('Chunk Cognitive load');
    fireEvent.change(chunkSlider, { target: { value: '0.85' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save chunk metrics' }));
    });
    expect(dispatchAction).toHaveBeenCalledWith({
      type: 'edit_chunk_metrics',
      updates: [
        {
          chunkId: 'chunk-1',
          rating: 4.6,
          isKeyConcept: true,
          isStrictlyLinear: false,
          dimensions: { cognitive_load: 0.85 },
        },
      ],
    });

    // Open lesson edit dialog and update rating + 12D dimension slider
    fireEvent.click(screen.getByRole('button', { name: 'Edit lesson 1' }));
    const dialog = screen.getByRole('dialog');
    const ratingInput = within(dialog).getByLabelText('Quality rating (0–5)');
    fireEvent.change(ratingInput, { target: { value: '4.9' } });
    const cogSlider = within(dialog).getByLabelText('Cognitive load');
    fireEvent.change(cogSlider, { target: { value: '0.5' } });

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    });

    expect(dispatchAction).toHaveBeenCalledWith(
      {
        type: 'edit_lesson',
        lessonId: 'lesson-1',
        title: 'Leader Election Basics',
        objective: 'Explain how Raft elects a single leader per term.',
        metrics: {
          rating: 4.9,
          estimatedMinutes: 12,
          dimensions: {
            cognitive_load: 0.5,
            scaffolding_guidance: 0.8,
          },
        },
      },
      [{ kind: 'lesson', id: 'lesson-1', version: 1 }]
    );
  });

  it('renders lesson metrics badges and AI / MCP button on mobile review', () => {
    const dispatchAction = vi.fn().mockResolvedValue(true);
    const onOpenMcp = vi.fn();

    render(
      <PhoneProvider hint={true}>
        <CurriculumStageView
          workspace={buildWorkspace()}
          workspaceId="ws-1"
          revision={1}
          dispatchAction={dispatchAction}
          onSelectLessonForChat={() => undefined}
          onOpenMcp={onOpenMcp}
        />
      </PhoneProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /AI \/ MCP/i }));
    expect(onOpenMcp).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Moments' }));
    expect(screen.getByText('★ 4.8/5')).toBeTruthy();
    expect(screen.getByText('~12m')).toBeTruthy();
    expect(screen.getByText('2D tuned')).toBeTruthy();
  });
});
