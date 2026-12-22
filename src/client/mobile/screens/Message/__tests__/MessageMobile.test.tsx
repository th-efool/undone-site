// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { messagesRepository } from '@/src/client/repositories/messagesRepository';
import { useMessage } from '@/src/modules/messaging/client/message/hooks/useMessage';
import { MessageMobile } from '../MessageMobile';
import { formatInboxTime } from '../useInbox';

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { id: 'me', name: 'Me' } }, status: 'authenticated' }),
}));
vi.mock('@/src/client/realtime', () => ({ useRealtime: () => null }));
vi.mock('@/src/client/components/global/CommandPalette', () => ({
  useCommandContext: () => ({ openCommand: vi.fn() }),
}));
vi.mock('@/src/client/repositories/messagesRepository', () => ({
  messagesRepository: {
    fetchEnrolledCommunities: vi.fn(),
    fetchChannelMessages: vi.fn(),
    fetchConversations: vi.fn(),
    updateReadWatermark: vi.fn(),
  },
}));

const message = (id: string, authorId: string, content: string, createdAt: string) => ({
  id,
  content,
  channelId: 'chan-c',
  authorId,
  messageSequence: 1,
  revision: 1,
  createdAt,
  updatedAt: createdAt,
  author: { id: authorId, name: authorId === 'me' ? 'Me' : 'Jamie', image: null, username: null },
});

function Harness() {
  return <MessageMobile model={useMessage()} />;
}

describe('MessageMobile', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    window.history.replaceState(null, '', '/message');
    vi.mocked(messagesRepository.updateReadWatermark).mockResolvedValue({} as never);
    vi.mocked(messagesRepository.fetchChannelMessages).mockResolvedValue([
      message('m1', 'jamie', 'Older note', '2026-01-02T09:00:00Z'),
      message('m2', 'jamie', 'Hello from the cohort', '2026-01-03T09:00:00Z'),
    ]);
    vi.mocked(messagesRepository.fetchEnrolledCommunities).mockResolvedValue([
      { cohortId: 'c1', cohortTitle: 'Algebra', role: 'EXPLORER', communityId: 'x', chatEnabled: true, channels: [{ id: 'chan-c', name: 'general' }] },
    ]);
    vi.mocked(messagesRepository.fetchConversations).mockResolvedValue([
      {
        id: 'd1', kind: 'DIRECT', title: 'Ava', channelId: 'chan-d', unreadCount: 2, participantCount: 2, accessGeneration: 1,
        updatedAt: '2026-01-04T09:00:00Z',
        lastMessage: { id: 'l', content: 'See you soon', createdAt: '2026-01-04T09:00:00Z', authorName: 'Ava' },
        otherParticipant: { id: 'u', name: 'Ava', image: null, username: 'ava' },
      },
    ]);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('lists communities and direct messages together, newest first, with previews and unread counts', async () => {
    render(<Harness />);
    expect(await screen.findByText('Jamie: Hello from the cohort')).toBeTruthy();
    const names = screen.getAllByRole('listitem').map((row) => row.textContent);
    expect(names[0]).toContain('Ava');
    expect(names[1]).toContain('Algebra');
    expect(screen.getByLabelText('2 unread')).toBeTruthy();
  });

  it('opens a chat as a history entry, hides the tab bar, and returns to the inbox on back', async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByText('Algebra'));
    expect(window.location.search).toBe('?community=c1');
    expect(document.body.dataset.mobileNav).toBe('hidden');
    expect(await screen.findByRole('textbox', { name: 'Message' })).toBeTruthy();

    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull());
    expect(window.location.search).toBe('');
    expect(document.body.dataset.mobileNav).toBeUndefined();
  });

  it('opens a direct chat from its link', async () => {
    window.history.replaceState(null, '', '/message?dm=d1');
    render(<Harness />);
    expect(await screen.findByRole('heading', { name: 'Ava' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Back to messages'));
    expect(window.location.search).toBe('');
    expect(screen.queryByRole('heading', { name: 'Ava' })).toBeNull();
  });

  it('formats inbox times relative to today', () => {
    const now = new Date(2026, 0, 10, 12);
    expect(formatInboxTime(new Date(2026, 0, 10, 9, 5).toISOString(), now)).toBe('9:05 AM');
    expect(formatInboxTime(new Date(2026, 0, 9, 23).toISOString(), now)).toBe('Yesterday');
    expect(formatInboxTime(new Date(2026, 0, 7, 9).toISOString(), now)).toBe('Wednesday');
    expect(formatInboxTime(new Date(2026, 0, 1, 9).toISOString(), now)).toBe('Jan 1');
  });
});
