/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ParticipantActionsMenu } from '../room/components/ParticipantActionsMenu';
import { RoomSettingsModal } from '../components/RoomSettingsModal';
import { RoomScreen } from '../room/RoomScreen';
import { renderWithClient } from './withClient';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => ({
    data: {
      user: { id: 'user-viewer', name: 'Viewer User', image: null },
    },
    status: 'authenticated',
  }),
}));

class MockAudioContext {
  currentTime = 0;
  sampleRate = 44100;
  state: 'suspended' | 'running' = 'running';
  destination = { connect: vi.fn(), disconnect: vi.fn() };
  createGain() {
    return {
      connect: vi.fn(),
      disconnect: vi.fn(),
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
      },
    };
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    return { numberOfChannels: channels, length, sampleRate, getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    return { connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), buffer: null, loop: false };
  }
  createBiquadFilter() {
    return { connect: vi.fn(), disconnect: vi.fn(), type: 'lowpass', frequency: { value: 350 }, Q: { value: 1 } };
  }
  createOscillator() {
    return { connect: vi.fn(), disconnect: vi.fn(), type: 'sine', frequency: { setValueAtTime: vi.fn() }, start: vi.fn(), stop: vi.fn() };
  }
  close = vi.fn().mockResolvedValue(undefined);
  resume = vi.fn().mockResolvedValue(undefined);
  suspend = vi.fn().mockResolvedValue(undefined);
}

const originalAudioContext = window.AudioContext;
const originalFetch = global.fetch;

beforeEach(() => {
  (window as any).AudioContext = MockAudioContext;
  (window as any).webkitAudioContext = MockAudioContext;
});

afterEach(() => {
  cleanup();
  (window as any).AudioContext = originalAudioContext;
  (window as any).webkitAudioContext = originalAudioContext;
  global.fetch = originalFetch;
  vi.clearAllMocks();
});

describe('Phase 5: Roles, Governance & Sharing UI', () => {
  describe('ParticipantActionsMenu', () => {
    it('does not render if canManageParticipants is false', () => {
      const { container } = render(
        <ParticipantActionsMenu
          roomSlug="dev-room"
          targetUserId="peer-1"
          targetName="Alice"
          targetRole="PARTICIPANT"
          canManageParticipants={false}
        />
      );
      expect(container.firstChild).toBeNull();
    });

    it('does not render for the OWNER', () => {
      const { container } = render(
        <ParticipantActionsMenu
          roomSlug="dev-room"
          targetUserId="owner-1"
          targetName="Owner Bob"
          targetRole="OWNER"
          canManageRoles={true}
          canManageParticipants={true}
        />
      );
      expect(container.firstChild).toBeNull();
    });

    it('opens dropdown and allows promoting a participant to Host', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });
      global.fetch = fetchMock;

      const onSuccess = vi.fn();

      render(
        <ParticipantActionsMenu
          roomSlug="dev-room"
          targetUserId="peer-1"
          targetName="Alice"
          targetRole="PARTICIPANT"
          canManageRoles={true}
          canManageParticipants={true}
          onActionSuccess={onSuccess}
        />
      );

      const trigger = screen.getByRole('button', { name: /moderation actions for alice/i });
      fireEvent.click(trigger);

      const makeHostBtn = screen.getByRole('menuitem', { name: 'Ask to be host' });
      await act(async () => {
        fireEvent.click(makeHostBtn);
      });

      expect(fetchMock).toHaveBeenCalledWith(
        '/api/studyroom/dev-room/controllers/peer-1',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ role: 'HOST' }),
        })
      );
      expect(onSuccess).toHaveBeenCalledWith('Asked Alice to be a host. They need to say yes.');
    });

    it('allows kicking a participant from the room', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });
      global.fetch = fetchMock;

      const onSuccess = vi.fn();

      render(
        <ParticipantActionsMenu
          roomSlug="dev-room"
          targetUserId="peer-2"
          targetName="Charlie"
          targetRole="PARTICIPANT"
          canManageRoles={true}
          canManageParticipants={true}
          onActionSuccess={onSuccess}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /moderation actions for charlie/i }));

      const kickBtn = screen.getByRole('menuitem', { name: 'Remove' });
      await act(async () => {
        fireEvent.click(kickBtn);
      });
      // Nobody is sent out by a slip of the finger.
      expect(fetchMock).not.toHaveBeenCalled();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
      });

      expect(fetchMock).toHaveBeenCalledWith(
        '/api/studyroom/dev-room/participants/peer-2/remove',
        expect.objectContaining({
          method: 'POST',
        })
      );
      expect(onSuccess).toHaveBeenCalledWith('Removed Charlie from the room');
    });
  });

  describe('RoomSettingsModal tabs & governance', () => {
    const mockRoom = {
      id: 'room-1',
      slug: 'test-room',
      title: 'Test Focus Room',
      description: 'Focus and study',
      listing: 'LISTED' as const,
      status: 'OPEN' as const,
      capacity: 25,
      rules: 'Be quiet',
      tags: ['coding', 'focus'],
      language: 'en',
      revision: 2,
    };

    it('switches between Room, Helpers, Owner and History tabs', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => Object.assign([], { entries: [] }),
      });
      global.fetch = fetchMock;

      render(
        <RoomSettingsModal
          isOpen={true}
          onClose={vi.fn()}
          room={mockRoom}
          isOwner={true}
        />
      );

      expect(screen.getByRole('tab', { name: 'Room' }).getAttribute('aria-selected')).toBe('true');
      expect(screen.getByDisplayValue('Test Focus Room')).toBeTruthy();

      // Switch to Controllers tab
      await act(async () => {
        fireEvent.click(screen.getByRole('tab', { name: 'Helpers' }));
      });
      expect(screen.getByRole('button', { name: 'Ask' })).toBeTruthy();

      // Switch to Transfer tab
      await act(async () => {
        fireEvent.click(screen.getByRole('tab', { name: 'Owner' }));
      });
      expect(screen.getByText(/Hand this room to someone else/)).toBeTruthy();

      // Switch to Audit tab
      await act(async () => {
        fireEvent.click(screen.getByRole('tab', { name: 'History' }));
      });
      expect(screen.getByText('Nothing has been changed yet.')).toBeTruthy();
    });

    it('allows assigning a helper by user ID', async () => {
      const fetchMock = vi.fn().mockImplementation((url: string, opts?: any) => {
        if (opts?.method === 'PUT') {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => Object.assign([], { entries: [] }),
        });
      });
      global.fetch = fetchMock;

      render(
        <RoomSettingsModal
          isOpen={true}
          onClose={vi.fn()}
          room={mockRoom}
          isOwner={true}
        />
      );

      await act(async () => {
        fireEvent.click(screen.getByRole('tab', { name: 'Helpers' }));
      });

      const input = screen.getByLabelText('User ID');
      fireEvent.change(input, { target: { value: 'target-user-123' } });

      const assignBtn = screen.getByRole('button', { name: 'Ask' });
      await act(async () => {
        fireEvent.click(assignBtn);
      });

      expect(fetchMock).toHaveBeenCalledWith(
        '/api/studyroom/test-room/controllers/target-user-123',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ role: 'HOST' }),
        })
      );
    });
  });

  describe('RoomSettingsModal asks first', () => {
    const room = { id: 'r', slug: 'r', title: 'Den', description: null, listing: 'PRIVATE' as const, status: 'OPEN' as const, capacity: 25, rules: null, tags: [], language: 'en', revision: 2 };
    const answers = (url: string) => (url.endsWith('/controllers')
      ? [{ userId: 'a', name: 'Ada', role: 'HOST' }, { userId: 'b', name: 'Bo', role: 'MODERATOR', asked: true }]
      : { revision: 3, status: 'CLOSED', invite: { inviteCode: 'X', path: '/studyroom/r?invite=X' } });

    it('before closing and before showing the old chat to more people, and lists the helpers', async () => {
      const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => Response.json(answers(url)));
      global.fetch = fetchMock as unknown as typeof fetch;
      const calls = (method: string) => fetchMock.mock.calls.filter(([, init]) => init?.method === method).length;
      await act(async () => { render(<RoomSettingsModal isOpen onClose={vi.fn()} room={room} />); });

      fireEvent.change(screen.getByLabelText('Who can join'), { target: { value: 'LISTED' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(screen.getByText(/can read what was written in the chat/)).toBeTruthy();
      expect(calls('PATCH')).toBe(0);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Open it up' })); });
      expect(calls('PATCH')).toBe(1);

      fireEvent.click(screen.getByRole('button', { name: 'Close room' }));
      expect(calls('POST')).toBe(0);
      await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Close room' })[1]); });
      expect(calls('POST')).toBe(1);

      await act(async () => { fireEvent.click(screen.getByRole('tab', { name: 'Helpers' })); });
      expect(screen.getByText('Ada')).toBeTruthy();
      expect(screen.getByText('Moderator, has not said yes yet')).toBeTruthy();
    });
  });

  describe('Pending Ownership Transfer Banner', () => {
    it('renders invitation banner when viewer is the designated transfer recipient and accepts', async () => {
      const fetchMock = vi.fn().mockImplementation((url: string, opts?: any) => {
        if (url.includes('/ownership-transfers/') && opts?.method === 'POST') {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true }),
          });
        }
        if (/\/api\/studyroom\/(fireplace|room-fp)$/.test(url)) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              room: { id: 'room-fp', slug: 'fireplace', title: 'Fireplace Room', capacity: 20 },
              capabilities: { canJoin: true, canEditRoom: false, canManageParticipants: false },
              viewer:{userId:'user-viewer',role:'PARTICIPANT',isJoined:true},
              pendingTransfer: {
                id: 'transfer-99',
                recipientId: 'user-viewer',
                status: 'PENDING',
              },
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, roster: [] }),
        });
      });
      global.fetch = fetchMock;

      await act(async () => {
        renderWithClient(<RoomScreen roomSlug="fireplace" />);
      });

      // The banner should appear
      expect(
        screen.getByText('You have been offered this room.')
      ).toBeTruthy();

      const acceptBtn = screen.getByRole('button', { name: 'Accept' });
      await act(async () => {
        fireEvent.click(acceptBtn);
      });

      expect(fetchMock).toHaveBeenCalledWith(
        '/api/studyroom/room-fp/ownership-transfers/transfer-99/accept',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });
});
