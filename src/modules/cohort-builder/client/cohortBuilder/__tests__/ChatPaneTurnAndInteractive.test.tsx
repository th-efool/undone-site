// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { cohortWorkspaceSchema } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';

const fakeState = vi.hoisted(() => ({
  send: vi.fn(),
  dispatchAction: vi.fn().mockResolvedValue(true),
  view: null as CohortWorkspace | null,
  messages: [] as Array<{
    id: string;
    role: 'user' | 'assistant';
    parts: Array<
      | { type: 'text'; text: string }
      | { type: 'entity_ref'; label?: string; entity: { kind: string; id: string; version: number } }
    >;
  }>,
  turns: [] as Array<{ messageId: string; runId: string | null; status: string }>,
  stalledMessageId: null as string | null,
}));

vi.mock('@/src/client/interaction/hooks', () => ({
  useWorkspaceMessages: () => fakeState.messages,
  useSendMessage: () => fakeState.send,
  useInteractionState: () => ({ workspaceId: 'ws-test', view: fakeState.view, pending: {} }),
  useDispatchAction: () => fakeState.dispatchAction,
}));

vi.mock('../useAssistantActivity', () => ({
  useAssistantActivity: () => ({ turns: fakeState.turns, stalledMessageId: fakeState.stalledMessageId }),
}));

vi.mock('@/src/client/hooks/useTheme', () => ({
  useTheme: () => ({ isDark: false }),
}));

import { ChatPane } from '../ChatPane';
import { CurriculumStageView } from '../stages/CurriculumStageView';
import { planningSuggestions, stageSuggestions } from '../chat-suggestions';
import {
  buildVariedSearchSteps,
  buildVariedSearchSummary,
} from '../chat-progress-variations';

describe('planningSuggestions pure helper', () => {
  it('handles empty goal with action-oriented chips', () => {
    const suggestions = planningSuggestions({ asksAboutBackground: false });
    expect(suggestions.map(s => s.label)).toEqual(['Suggest a goal', 'Make it beginner-friendly', 'Shorter lessons']);
    expect(suggestions.some(s => /available time first/i.test(s.prompt))).toBe(false);
  });

  it('handles existing lesson title with refine objectives', () => {
    const suggestions = planningSuggestions({
      goal: 'TypeScript',
      firstLessonTitle: 'Type Basics',
      asksAboutBackground: false,
    });
    expect(suggestions[0]).toEqual({
      id: 'objectives',
      label: 'Refine objectives',
      prompt: 'Refine the objectives for Type Basics',
    });
  });

  it('adapts when assistant asks about background', () => {
    const suggestions = planningSuggestions({
      goal: 'Distributed Systems',
      asksAboutBackground: true,
    });
    expect(suggestions[1]).toEqual({
      id: 'beginner',
      label: 'Make it beginner-friendly',
      prompt: "I'm a beginner in Distributed Systems. Make it beginner-friendly.",
    });
  });

  it('never offers chips that duplicate stage buttons, use jargon, or act destructively', () => {
    const banned = /create my own|cancel|review cohort|provide my sources|understanding progress|developers|playlist|available time/i;
    const steps = ['chat', 'review', 'recommendations', 'discovery', 'goal_setup', 'starting_point', 'material_input', 'processing', 'ready', 'published', undefined];
    for (const step of steps) {
      for (const s of stageSuggestions(step, { goal: 'Rust', asksAboutBackground: false })) {
        expect(s.label).not.toMatch(banned);
        expect(s.prompt).not.toMatch(banned);
      }
    }
  });
});

describe('ChatPane & Interactive Linking (ISSUE-24)', () => {
  afterEach(() => {
    cleanup();
    fakeState.view = null;
    fakeState.messages = [];
    fakeState.turns = [];
    fakeState.stalledMessageId = null;
    fakeState.dispatchAction.mockReset();
    fakeState.dispatchAction.mockResolvedValue(true);
    fakeState.send.mockReset();
    vi.restoreAllMocks();
  });

  const baseWorkspace: CohortWorkspace = cohortWorkspaceSchema.parse({
    schemaVersion: 1,
    title: 'Distributed Systems',
    intent: 'Master distributed consensus',
    audience: 'Software Engineers',
    dailyMinutes: 25,
    lessons: [
      {
        id: 'lesson-1',
        version: 0,
        title: 'Paxos & Consensus Basics',
        objective: 'Understand single-decree Paxos',
        sourceChunkIds: [],
        pinned: false,
      },
      {
        id: 'lesson-2',
        version: 0,
        title: 'Raft Leader Election',
        objective: 'Understand terms and elections',
        sourceChunkIds: [],
        pinned: false,
      },
    ],
  });

  it('renders short suggestion labels and sends contextual goal-aware payloads on click', () => {
    fakeState.view = { ...baseWorkspace, lessons: [], journey: { version: 1, step: 'chat', branch: null, processingStarted: false, intentVersion: 0 } };
    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    expect(screen.queryByText('Undone')).toBeNull();
    expect(screen.queryByText('Conversational Planning')).toBeNull();

    const group = screen.getByRole('group', { name: 'Suggested next steps' });
    expect(group).toBeTruthy();
    const buttons = screen.getAllByRole('button').filter(b => b.parentElement === group);
    expect(buttons.length).toBeLessThanOrEqual(3);
    expect(screen.getByRole('button', { name: 'Draft it now' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a practice project' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Shorter lessons' })).toBeTruthy();

    expect(screen.queryByText('Draft the cohort for Master distributed consensus now')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add a practice project' }));
    expect(fakeState.send).toHaveBeenCalledWith('Add a hands-on practice project for Master distributed consensus', expect.anything());

    const textarea = screen.getByRole('textbox', { name: 'Message the cohort assistant' });
    expect(group.compareDocumentPosition(textarea) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('adapts planning suggestions to short labels and hides while turn is active', () => {
    fakeState.view = { ...baseWorkspace, journey: { version: 1, step: 'review', branch: null, processingStarted: false, intentVersion: 0 } };
    fakeState.messages = [{ id: 'background-question', role: 'assistant', parts: [{ type: 'text', text: 'What is your background in distributed systems?' }] }];
    const { rerender } = render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    expect(screen.getByRole('button', { name: 'Refine objectives' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Make it beginner-friendly' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Shorter lessons' })).toBeTruthy();

    fakeState.turns = [{ messageId: 'm1', runId: 'r1', status: 'running' }];
    rerender(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    expect(screen.queryByRole('group', { name: 'Suggested next steps' })).toBeNull();

    fakeState.turns = [];
    fakeState.messages = [
      { id: 'background-question', role: 'assistant', parts: [{ type: 'text', text: 'What is your background?' }] },
      { id: 'user-ans', role: 'user', parts: [{ type: 'text', text: 'I am a beginner' }] },
    ];
    rerender(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    expect(screen.queryByRole('group', { name: 'Suggested next steps' })).toBeNull();

    fakeState.messages.push({
      id: 'assistant-reply',
      role: 'assistant',
      parts: [{ type: 'text', text: 'Understood. We will start from basics.' }],
    });
    rerender(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    expect(screen.getByRole('group', { name: 'Suggested next steps' })).toBeTruthy();
  });

  it('omits routine saved status footer across connection values and uses undone mark for assistant avatar', () => {
    fakeState.view = baseWorkspace;
    fakeState.messages = [
      { id: 'msg-asst', role: 'assistant', parts: [{ type: 'text', text: 'Hello! I am ready.' }] },
    ];

    const { rerender } = render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} connection="live" />);
    expect(screen.queryByText(/Saved to your account/i)).toBeNull();
    expect(screen.queryByText(/Saving…/i)).toBeNull();
    expect(screen.queryByText(/Last saved state/i)).toBeNull();

    rerender(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} connection="offline" />);
    expect(screen.queryByText(/Last saved state/i)).toBeNull();

    const images = document.querySelectorAll('img[src="/undone-logo.svg"]');
    expect(images.length).toBeGreaterThan(0);
  });

  it('renders assistant markdown content with headings, lists, and formatted code blocks', async () => {
    fakeState.view = baseWorkspace;
    fakeState.messages = [
      {
        id: 'msg-1',
        role: 'assistant',
        parts: [
          {
            type: 'text',
            text: '### Key Principles\nHere are the tenets:\n- Safety over liveness\n- Quorum overlap\n\nRun `init_raft()` to begin.',
          },
        ],
      },
    ];

    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    await waitFor(() => {
      expect(screen.getByText('Key Principles').tagName).toBe('H4');
    }, { timeout: 4000 });
    expect(screen.getByText('Safety over liveness').tagName).toBe('LI');
    expect(screen.getByText('Quorum overlap').tagName).toBe('LI');
    expect(screen.getByText('init_raft()').tagName).toBe('CODE');
  });

  it('dispatches cohort:highlight-entity event and scrolls to element on entity chip click', () => {
    fakeState.view = baseWorkspace;
    fakeState.messages = [
      {
        id: 'msg-2',
        role: 'assistant',
        parts: [
          {
            type: 'entity_ref',
            label: 'Paxos & Consensus Basics',
            entity: { kind: 'lesson', id: 'lesson-1', version: 0 },
          },
        ],
      },
    ];

    const targetEl = document.createElement('div');
    targetEl.id = 'lesson-1';
    targetEl.scrollIntoView = vi.fn();
    targetEl.focus = vi.fn();
    document.body.appendChild(targetEl);

    const listener = vi.fn();
    window.addEventListener('cohort:highlight-entity', listener);

    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    const chip = screen.getByRole('button', { name: /Lesson: Paxos & Consensus Basics/i });
    fireEvent.click(chip);

    expect(listener).toHaveBeenCalledTimes(1);
    const detail = (listener.mock.calls[0][0] as CustomEvent).detail;
    expect(detail.entityId).toBe('lesson-1');
    expect(detail.targetId).toBe('lesson-1');
    expect(targetEl.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(targetEl.focus).toHaveBeenCalled();

    window.removeEventListener('cohort:highlight-entity', listener);
    document.body.removeChild(targetEl);
  });

  it('renders polished thinking indicator when assistant turn is running or queued', () => {
    fakeState.view = baseWorkspace;
    fakeState.turns = [{ messageId: 'msg-turn', runId: 'run-1', status: 'running' }];

    const { rerender } = render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    expect(screen.getByText('Thinking…')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Stop assistant turn/i })).toBeTruthy();
    const images = document.querySelectorAll('img[src="/undone-logo.svg"]');
    expect(images.length).toBeGreaterThan(0);

    fakeState.turns = [{ messageId: 'msg-turn', runId: 'run-1', status: 'queued' }];
    rerender(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    expect(screen.getByText('Thinking…')).toBeTruthy();
  });

  it('switches CurriculumStageView to questline tab and focuses lesson on cohort:highlight-entity', async () => {
    const dispatchAction = vi.fn().mockResolvedValue(true);
    render(
      <CurriculumStageView
        workspace={baseWorkspace}
        dispatchAction={dispatchAction}
        onSelectLessonForChat={() => {}}
      />
    );

    // Initial tab is overview
    expect(screen.getByRole('button', { name: 'Overview' }).getAttribute('aria-current')).toBe('page');

    // Dispatch highlight event inside act
    act(() => {
      window.dispatchEvent(
        new CustomEvent('cohort:highlight-entity', {
          detail: { entityId: 'lesson-1', targetId: 'lesson-1', kind: 'lesson' },
        })
      );
    });

    // Tab should automatically switch to lessons
    expect(screen.getByRole('button', { name: 'Lessons' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByText('Paxos & Consensus Basics')).toBeTruthy();
  });

  it('renders source attachment chips above user message bubble with source styling', () => {
    fakeState.view = baseWorkspace;
    fakeState.messages = [
      {
        id: 'msg-user-attachments',
        role: 'user',
        parts: [
          {
            type: 'text',
            text: 'Here are the docs for our study plan',
          },
          {
            type: 'entity_ref',
            label: 'Distributed Systems Spec.pdf',
            entity: { kind: 'source', id: 'src-1', version: 1 },
          },
        ],
      },
    ];

    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    expect(screen.getByText('Distributed Systems Spec.pdf')).toBeTruthy();
    expect(screen.getByText('Here are the docs for our study plan')).toBeTruthy();
    const row = screen.getByRole('group', { name: /Attached references/i });
    expect(row).toBeTruthy();
    expect(row.textContent).toContain('Distributed Systems Spec.pdf');
  });

  it('renders one honest search status line during search and the AI summary when ready', () => {
    fakeState.view = {
      ...baseWorkspace,
      journey: { version: 1, step: 'recommendations', branch: null, processingStarted: false, intentVersion: 0 },
      recommendations: {
        requestId: 'req-1',
        fingerprint: 'fp-1',
        status: 'running',
        generation: 1,
        items: [],
      },
    };

    const { rerender } = render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    expect(screen.getByText('Searching for cohorts that match your goal…')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Cohort search progress' })).toBeNull();

    fakeState.view = {
      ...fakeState.view,
      recommendations: {
        requestId: 'req-1',
        fingerprint: 'fp-1',
        status: 'ready',
        generation: 1,
        items: [],
      },
    };
    rerender(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    expect(screen.queryByText('Searching for cohorts that match your goal…')).toBeNull();
    expect(screen.getByText(/Create your own cohort/i)).toBeTruthy();
  });

  it('keeps initial search checklist and summary anchored right after initial user query when follow-up messages are sent', () => {
    fakeState.view = {
      ...baseWorkspace,
      intent: 'robotics engineering',
      journey: { version: 1, step: 'recommendations', branch: null, processingStarted: false, intentVersion: 0 },
      recommendations: {
        requestId: 'req-robotics',
        fingerprint: 'fp-robotics',
        status: 'ready',
        generation: 1,
        items: [],
      },
    };
    fakeState.messages = [
      { id: 'msg-user-1', role: 'user', parts: [{ type: 'text', text: 'robotics engineering' }] },
      { id: 'msg-user-2', role: 'user', parts: [{ type: 'text', text: 'what should i do now' }] },
      {
        id: 'msg-asst-2',
        role: 'assistant',
        parts: [{ type: 'text', text: 'Welcome to robotics engineering! Here is a 4-week introductory plan.' }],
      },
    ];

    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    const firstQueryEl = screen.getAllByText('robotics engineering').find(el => el.tagName === 'P')!;
    const searchSummaryBoldEl = screen.getAllByText('robotics engineering').find(el => el.tagName === 'STRONG')!;
    const secondQueryEl = screen.getByText('what should i do now');
    const secondReplyEl = screen.getByText(/Welcome to robotics engineering! Here is a 4-week introductory plan\./i);

    // Verify chronological DOM order:
    // 1. firstQueryEl -> 2. searchSummaryBoldEl -> 3. secondQueryEl -> 4. secondReplyEl
    expect(firstQueryEl.compareDocumentPosition(searchSummaryBoldEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(searchSummaryBoldEl.compareDocumentPosition(secondQueryEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(secondQueryEl.compareDocumentPosition(secondReplyEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('varies step counts (2 to 5 steps) and step/summary phrasing across topics and queries', () => {
    const sampleTopics = [
      'robotics engineering',
      'quantum computing fundamentals',
      'rust systems programming',
      'macroeconomics & monetary policy',
      'creative shaders with webgl',
      'biochemistry & protein folding',
      'distributed consensus protocols',
      'music theory for electronic producers',
      'applied linear algebra',
      'Zero-knowledge cryptography',
      'compiler design in OCaml',
      'urban sketching & perspective',
    ];

    const searchStepCounts = new Set<number>();
    const firstStepLabels = new Set<string>();
    const zeroMatchSummaries = new Set<string>();

    for (const topic of sampleTopics) {
      const steps = buildVariedSearchSteps({
        goal: topic,
        query: topic,
        intentVersion: 0,
        isSearching: true,
        activePhaseIndex: 1,
      });
      expect(steps.length).toBeGreaterThanOrEqual(2);
      expect(steps.length).toBeLessThanOrEqual(5);
      searchStepCounts.add(steps.length);
      firstStepLabels.add(steps[0].label);

      const summary = buildVariedSearchSummary({
        goal: topic,
        step: 'recommendations',
        status: 'ready',
        matchCount: 0,
        intentVersion: 0,
        isSearching: false,
      });
      expect(summary).toBeTruthy();
      zeroMatchSummaries.add(summary!);
    }

    // Should produce multiple distinct step counts (at least 3 different counts across 2..5)
    expect(searchStepCounts.size).toBeGreaterThanOrEqual(3);
    expect(firstStepLabels.size).toBeGreaterThanOrEqual(4);
    expect(zeroMatchSummaries.size).toBeGreaterThanOrEqual(4);

  });

  it('commits the implicit create_own_cohort action before sending the message', async () => {
    const order: string[] = [];
    let resolveAction!: (value: boolean) => void;
    fakeState.dispatchAction.mockImplementationOnce(() => {
      order.push('dispatch:start');
      return new Promise<boolean>(resolve => { resolveAction = (v) => { order.push('dispatch:done'); resolve(v); }; });
    });
    fakeState.send.mockImplementationOnce(async () => { order.push('send'); return true; });
    fakeState.view = {
      ...baseWorkspace,
      journey: { version: 1, step: 'chat', branch: null, processingStarted: false, intentVersion: 0 },
    };

    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    const textarea = screen.getByRole('textbox', { name: 'Message the cohort assistant' });
    fireEvent.change(textarea, { target: { value: 'I want to start a cohort for robotics' } });
    fireEvent.submit(textarea.closest('form')!);

    await waitFor(() => expect(fakeState.dispatchAction).toHaveBeenCalledWith({ type: 'create_own_cohort' }));
    expect(fakeState.send).not.toHaveBeenCalled();
    await act(async () => resolveAction(true));
    await waitFor(() => {
      expect(fakeState.send).toHaveBeenCalledWith('I want to start a cohort for robotics', expect.anything());
    });
    expect(order).toEqual(['dispatch:start', 'dispatch:done', 'send']);
  });

  it('keeps a failed latest turn in the transcript with a Retry that re-sends the last user message', async () => {
    fakeState.view = baseWorkspace;
    fakeState.messages = [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Make lesson 2 shorter' }] }];
    fakeState.turns = [{ messageId: 'u1', runId: 'r1', status: 'failed' }];
    fakeState.send.mockResolvedValueOnce(true);

    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);

    expect(screen.getByText('I couldn’t finish that.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    await waitFor(() => expect(fakeState.send).toHaveBeenCalledWith('Make lesson 2 shorter', []));
  });

  it('does not show an older failed turn once a newer message exists', () => {
    fakeState.view = baseWorkspace;
    fakeState.messages = [
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'first' }] },
      { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'second' }] },
    ];
    fakeState.turns = [{ messageId: 'u1', runId: 'r1', status: 'failed' }];
    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    expect(screen.queryByText('I couldn’t finish that.')).toBeNull();
  });

  it('treats a pending turn as active, then offers Retry once it stalls', () => {
    fakeState.view = baseWorkspace;
    fakeState.messages = [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Draft it' }] }];
    fakeState.turns = [{ messageId: 'u1', runId: null, status: 'pending' }];
    const { rerender } = render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    expect(screen.getByText('Thinking…')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Stop assistant turn/ })).toBeNull();

    fakeState.stalledMessageId = 'u1';
    rerender(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    expect(screen.getByText('Still waiting…')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Retry/ })).toBeTruthy();
  });

  it('renders the message optimistically, then shows an inline error and restores the draft when send fails', async () => {
    fakeState.view = baseWorkspace;
    let resolveSend!: (value: boolean) => void;
    fakeState.send.mockImplementationOnce(() => new Promise<boolean>(resolve => { resolveSend = resolve; }));

    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    const textarea = screen.getByRole('textbox', { name: 'Message the cohort assistant' }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'Add a quiz' } });
    fireEvent.submit(textarea.closest('form')!);

    await waitFor(() => expect(document.querySelector('[data-message-state="sending"]')?.textContent).toContain('Add a quiz'));
    expect(textarea.value).toBe('');

    await act(async () => resolveSend(false));

    expect(document.querySelector('[data-message-state="sending"]')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t send your message.');
    expect(textarea.value).toBe('Add a quiz');

    fakeState.send.mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    await waitFor(() => expect(fakeState.send).toHaveBeenLastCalledWith('Add a quiz', []));
  });

  it('treats a thrown send error as a failure', async () => {
    fakeState.view = baseWorkspace;
    fakeState.send.mockRejectedValueOnce(new Error('NETWORK'));
    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    const textarea = screen.getByRole('textbox', { name: 'Message the cohort assistant' }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'Hello' } });
    fireEvent.submit(textarea.closest('form')!);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Couldn’t send your message.'));
    expect(textarea.value).toBe('Hello');
  });

  it('drops the optimistic bubble once the streamed message arrives', async () => {
    fakeState.view = baseWorkspace;
    fakeState.send.mockResolvedValueOnce(true);
    const { rerender } = render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    const textarea = screen.getByRole('textbox', { name: 'Message the cohort assistant' });
    fireEvent.change(textarea, { target: { value: 'Shorter please' } });
    fireEvent.submit(textarea.closest('form')!);
    await waitFor(() => expect(fakeState.send).toHaveBeenCalled());
    expect(document.querySelector('[data-message-state="sending"]')).toBeTruthy();

    fakeState.messages = [{ id: 'server-1', role: 'user', parts: [{ type: 'text', text: 'Shorter please' }] }];
    rerender(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    await waitFor(() => expect(document.querySelector('[data-message-state="sending"]')).toBeNull());
    expect(screen.getAllByText('Shorter please')).toHaveLength(1);
  });

  it('renders an attachment-only message as chips, not as prose the user wrote', () => {
    fakeState.view = baseWorkspace;
    fakeState.messages = [
      {
        id: 'u-attach',
        role: 'user',
        parts: [
          { type: 'text', text: 'Attached reference materials: Spec.pdf' },
          { type: 'entity_ref', label: 'Spec.pdf', entity: { kind: 'source', id: 'src-1', version: 1 } },
        ],
      },
    ];
    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    expect(screen.getByRole('group', { name: /Attached references/i }).textContent).toContain('Spec.pdf');
    expect(screen.queryByText(/Attached reference materials:/)).toBeNull();
  });

  it('gives Stop immediate feedback while the cancel request is in flight', async () => {
    fakeState.view = baseWorkspace;
    fakeState.turns = [{ messageId: 'msg-turn', runId: 'run-1', status: 'running' }];
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Stop assistant turn/ }));
    await waitFor(() => expect(screen.getByText('Stopping…')).toBeTruthy());
    expect((screen.getByRole('button', { name: /Stop assistant turn/ }) as HTMLButtonElement).disabled).toBe(true);
    vi.unstubAllGlobals();
  });
});
