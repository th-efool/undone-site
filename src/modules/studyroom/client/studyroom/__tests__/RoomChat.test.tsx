/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import RoomChat from '../room/components/RoomChat';
import type { Viewer } from '../types';
import { studyRoomRepository } from '@/src/client/repositories/studyRoomRepository';

let publicationHandler: ((data: unknown) => void) | null = null;
const mockSubscribe = vi.fn((_channel: string, handler?: (data: unknown) => void) => {
  if (handler) publicationHandler = handler;
  return vi.fn();
});

vi.mock('@/src/client/realtime', () => ({
  useRealtime: () => ({
    subscribe: mockSubscribe,
    status: 'connected',
  }),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => ({
    data: {
      user: { id: 'viewer-1', name: 'Test User' },
    },
    status: 'authenticated',
  }),
}));

describe('RoomChat component (Phase 7 Persistent Chat)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    publicationHandler = null;
  });

  afterEach(() => {
    cleanup();
  });

  const mockViewer: Viewer = {
    userId: 'viewer-1',
    displayName: 'Test User',
    avatarUrl: null,
    role: 'admin',
  };

  it('renders empty chat state for an empty room without fabricated default messages', async () => {
    vi.spyOn(studyRoomRepository, 'getChannelMessages').mockResolvedValue([]);

    render(
      <RoomChat
        open
        onClose={vi.fn()}
        viewer={mockViewer}
        channelId="chan-123"
        streamGeneration={1}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Nobody has said anything yet.')).toBeTruthy();
    });
  });

  it('offers a wave as the first message', async () => {
    vi.spyOn(studyRoomRepository, 'getChannelMessages').mockResolvedValue([]);
    const send = vi.spyOn(studyRoomRepository, 'sendChannelMessage').mockReturnValue(new Promise(() => {}));
    render(<RoomChat open onClose={vi.fn()} viewer={mockViewer} channelId="chan-123" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send a wave' }));
    expect(send).toHaveBeenCalledWith('chan-123', '👋', expect.any(String));
  });

  it('fetches and renders persistent message history from database channel', async () => {
    vi.spyOn(studyRoomRepository, 'getChannelMessages').mockResolvedValue([
      {
        id: 'msg-1',
        content: 'Hello study room!',
        channelId: 'chan-123',
        authorId: 'aarav',
        messageSequence: 1,
        clientRequestId: null,
        replyToId: null,
        revision: 1,
        editedAt: null,
        deletedAt: null,
        deletionReason: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        author: {
          id: 'aarav',
          name: 'Aarav',
          image: null,
          username: 'aarav',
        },
      },
    ]);

    render(
      <RoomChat
        open
        onClose={vi.fn()}
        viewer={mockViewer}
        channelId="chan-123"
        streamGeneration={1}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Hello study room!')).toBeTruthy();
      expect(screen.getAllByText('Aarav').length).toBeGreaterThan(0);
    });
  });

  it('leaves out people hidden by a block', async () => {
    const one = (id: string, authorId: string) => ({ id, content: `from ${authorId}`, channelId: 'chan-123', authorId, messageSequence: 1, revision: 1, createdAt: new Date().toISOString(), author: { id: authorId, name: authorId } });
    vi.spyOn(studyRoomRepository, 'getChannelMessages').mockResolvedValue([one('1', 'arjun'), one('2', 'sam')] as never);
    render(<RoomChat open onClose={vi.fn()} viewer={mockViewer} channelId="chan-123" hiddenUserIds={['arjun']} />);
    await waitFor(() => expect(screen.getByText('from sam')).toBeTruthy());
    expect(screen.queryByText('from arjun')).toBeNull();
  });

  it('sends message optimistically and updates on success', async () => {
    vi.spyOn(studyRoomRepository, 'getChannelMessages').mockResolvedValue([]);
    const sendSpy = vi.spyOn(studyRoomRepository, 'sendChannelMessage').mockResolvedValue({
      id: 'msg-canon-1',
      content: 'Taking a 5 minute break!',
      channelId: 'chan-123',
      authorId: 'viewer-1',
      messageSequence: 2,
      clientRequestId: 'req-test-123',
      replyToId: null,
      revision: 1,
      editedAt: null,
      deletedAt: null,
      deletionReason: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      author: {
        id: 'viewer-1',
        name: 'Test User',
        image: null,
        username: null,
      },
    });

    render(
      <RoomChat
        open
        onClose={vi.fn()}
        viewer={mockViewer}
        channelId="chan-123"
        streamGeneration={1}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Nobody has said anything yet.')).toBeTruthy();
    });

    const input = screen.getByLabelText('Write a message');
    fireEvent.change(input, { target: { value: 'Taking a 5 minute break!' } });

    const form = input.closest('form')!;
    await act(async () => {
      fireEvent.submit(form);
    });

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith(
        'chan-123',
        'Taking a 5 minute break!',
        expect.stringMatching(/^req-/)
      );
      expect(screen.getByText('Taking a 5 minute break!')).toBeTruthy();
    });
  });

  it('receives and appends incoming realtime message', async () => {
    vi.spyOn(studyRoomRepository, 'getChannelMessages').mockResolvedValue([]);

    render(
      <RoomChat
        open
        onClose={vi.fn()}
        viewer={mockViewer}
        channelId="chan-123"
        streamGeneration={1}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Nobody has said anything yet.')).toBeTruthy();
    });

    // Simulate publication from realtime stream
    await act(async () => {
      publicationHandler?.({
        type: 'message.created',
        payload: {
          id: 'msg-realtime-1',
          content: 'Incoming message from peer',
          channelId: 'chan-123',
          authorId: 'aarav',
          messageSequence: 3,
          clientRequestId: null,
          replyToId: null,
          revision: 1,
          editedAt: null,
          deletedAt: null,
          deletionReason: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          author: {
            id: 'aarav',
            name: 'Aarav',
            image: null,
            username: 'aarav',
          },
        },
      });
    });

    expect(screen.getByText('Incoming message from peer')).toBeTruthy();
  });
});
