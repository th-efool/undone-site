// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render as testingRender, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '@/src/client/components/global/Toast/ToastProvider';

const render = (ui: React.ReactElement, options?: Parameters<typeof testingRender>[1]) =>
  testingRender(ui, { wrapper: ToastProvider, ...options });
import { cohortWorkspaceSchema, type CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { computeSourceEvidenceFingerprint } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';

const fake = vi.hoisted(() => ({
  actions: [] as unknown[],
  fetchResponses: [] as { ok: boolean; status: number; body: unknown }[],
}));

vi.mock('@/src/client/interaction/hooks', () => ({
  useDispatchAction: () => async (action: unknown) => {
    fake.actions.push(action);
    return true;
  },
}));

import { ReleasePanel } from '../components/ReleasePanel';

const baseWorkspace: CohortWorkspace = cohortWorkspaceSchema.parse({
  schemaVersion: 1,
  title: 'Distributed Systems',
  intent: 'Master distributed consensus and fault-tolerance',
  audience: 'Software Engineers',
  dailyMinutes: 30,
  lessons: [
    {
      id: 'lesson-1',
      version: 0,
      title: 'Paxos and Raft',
      objective: 'Understand quorum consensus',
      sourceChunkIds: [],
      pinned: false,
    },
  ],
  sources: [],
  chunks: [],
  understanding: [],
  analyses: [],
  processing: { status: 'idle', stage: 'done', generation: 0, sourceFingerprint: null, error: null },
});

describe('ReleasePanel UI Component', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    fake.actions = [];
    fake.fetchResponses = [];
    global.fetch = vi.fn().mockImplementation(async () => {
      const next = fake.fetchResponses.shift() ?? {
        ok: true,
        status: 200,
        body: {
          success: true,
          receipt: {
            cohortId: 'cohort-test-123',
            releasedAt: '2026-10-14T10:00:00.000Z',
            mode: 'private_activation',
            effectKey: 'test-effect',
            contentHash: 'a'.repeat(64),
            destinationUrl: '/play?cohort=cohort-test-123',
          },
          revision: 2,
        },
      };
      return {
        ok: next.ok,
        status: next.status,
        json: async () => next.body,
      } as Response;
    });
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
  });

  it('renders readiness badge and enabled release button for a valid workspace', () => {
    render(<ReleasePanel workspace={baseWorkspace} workspaceId="ws-1" />);

    expect(screen.getByText('Ready to launch')).toBeDefined();
    const releaseBtn = screen.getByRole('button', { name: /Start learning/ });
    expect((releaseBtn as HTMLButtonElement).disabled).toBe(false);
    // Private by default; public is an explicit opt-in; no internal IDs are shown.
    expect((screen.getByRole('checkbox', { name: /Also publish publicly/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByText(/Cohort ID|Content Hash/)).toBeNull();
  });

  it('displays blockers and disables release button when workspace has no lessons', () => {
    const unreadyWorkspace = cohortWorkspaceSchema.parse({
      ...baseWorkspace,
      lessons: [],
    });

    render(<ReleasePanel workspace={unreadyWorkspace} workspaceId="ws-1" />);

    expect(screen.getByText(/1 thing to fix/)).toBeDefined();
    expect(screen.getByText('Before you can launch')).toBeDefined();
    const releaseBtn = screen.getByRole('button', { name: /Start learning/ });
    expect((releaseBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('allows mode toggling and validates public release restrictions', () => {
    const restrictedWorkspace = cohortWorkspaceSchema.parse({
      ...baseWorkspace,
      sources: [
        {
          id: 'src-1',
          version: 0,
          label: 'Internal Docs',
          text: 'Private company secrets',
          checksum: 'b'.repeat(64),
          state: 'ready',
          isRestricted: true,
        },
      ],
      chunks: [
        {
          id: 'chunk-1',
          sourceId: 'src-1',
          sourceVersion: 0,
          start: 0,
          end: 20,
          text: 'Private secrets',
          checksum: 'c'.repeat(64),
        },
      ],
      lessons: [
        {
          id: 'lesson-1',
          version: 0,
          title: 'Private Lesson',
          objective: 'Learn secrets',
          sourceChunkIds: ['chunk-1'],
          pinned: false,
        },
      ],
      processing: {
        status: 'ready',
        stage: 'done',
        generation: 0,
        sourceFingerprint: computeSourceEvidenceFingerprint({
          sources: [
            {
              id: 'src-1',
              version: 0,
              label: 'Internal Docs',
              text: 'Private company secrets',
              checksum: 'b'.repeat(64),
              state: 'ready',
              isRestricted: true,
            },
          ],
        } as unknown as CohortWorkspace),
        error: null,
      },
    });

    render(<ReleasePanel workspace={restrictedWorkspace} workspaceId="ws-1" />);

    // Private mode is allowed
    expect(screen.getByText('Ready to launch')).toBeDefined();

    // Opt in to public publishing
    fireEvent.click(screen.getByRole('checkbox', { name: /Also publish publicly/ }));

    // Now blocked due to restricted source
    expect(screen.getByText('Before you can launch')).toBeDefined();
    expect(
      screen.getByText(/Private, connector, or restricted sources cannot be published publicly/)
    ).toBeDefined();

    const publishBtn = screen.getByRole('button', { name: /Publish publicly/ });
    expect((publishBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('prevents downgrade from public to private when already published', () => {
    const publishedWorkspace = cohortWorkspaceSchema.parse({
      ...baseWorkspace,
      release: {
        status: 'released',
        mode: 'public_publish',
        cohortId: 'public-cohort-99',
        releasedAt: '2026-10-14T08:00:00.000Z',
        receipt: {
          effectKey: 'e'.repeat(64),
          workspaceId: 'ws-1',
          cohortId: 'public-cohort-99',
          releasedAt: '2026-10-14T08:00:00.000Z',
          mode: 'public_publish',
          contentHash: 'f'.repeat(64),
          destinationUrl: '/cohort/public-cohort-99',
        },
      },
    });

    render(<ReleasePanel workspace={publishedWorkspace} workspaceId="ws-1" />);

    expect(screen.getByText('Live and public')).toBeDefined();
    // No way back to private, and no second release button.
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Start learning|Publish publicly/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Start learning/ }).getAttribute('href')).toBe('/play?cohort=public-cohort-99');
    expect(screen.getByRole('link', { name: /View public page/ }).getAttribute('href')).toBe('/cohort/public-cohort-99');
  });

  it('triggers release API, refreshes from the server and navigates to /play on success', async () => {
    const onNavigate = vi.fn();
    const onReleased = vi.fn();
    render(
      <ReleasePanel
        workspace={baseWorkspace}
        workspaceId="ws-123"
        onNavigateToDestination={onNavigate}
        onReleased={onReleased}
      />
    );

    const releaseBtn = screen.getByRole('button', { name: /Start learning/ });

    await act(async () => {
      fireEvent.click(releaseBtn);
    });

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/cohort-builder/workspaces/ws-123/release',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ mode: 'private_activation' }),
      })
    );

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('/play?cohort=cohort-test-123');
    });

    expect(onReleased).toHaveBeenCalledWith(expect.objectContaining({ cohortId: 'cohort-test-123' }));
    // The server owns the commit: no local commit_release dispatch.
    expect(fake.actions).toEqual([]);
  });

  it('displays release error when API call returns an error', async () => {
    fake.fetchResponses = [
      {
        ok: false,
        status: 422,
        body: {
          code: 'COHORT_NOT_READY',
          message: 'Cohort not ready',
          report: { blockers: ['Background processing not done.'] },
        },
      },
    ];

    render(<ReleasePanel workspace={baseWorkspace} workspaceId="ws-1" />);

    const releaseBtn = screen.getByRole('button', { name: /Start learning/ });

    await act(async () => {
      fireEvent.click(releaseBtn);
    });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain("This cohort isn't ready yet: Background processing not done.");
    expect(alert.textContent).not.toContain('COHORT_NOT_READY');

    // Retry is inline and re-sends the request.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    });
    expect(global.fetch).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
