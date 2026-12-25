'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { RoomDefinition, ViewerRole } from '../types';
import { doorsAt } from '@/src/modules/studyroom/shared/events/contracts';
import { dayText, timeText } from '@/src/modules/studyroom/shared/events/times';
import type { RoomBootstrapResponse } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { studyRoomRepository } from '@/src/client/repositories/studyRoomRepository';
import { deriveParticipants } from '../utils/deriveParticipants';
import { useNow } from '../hooks/useNow';
import { usePomodoro } from '../hooks/usePomodoro';
import { usePersonalTasks } from '../hooks/usePersonalTasks';
import { useSessionGoal } from '../hooks/useSessionGoal';
import { useSharedEnvironment } from '../hooks/useSharedEnvironment';
import { useRoomSprint } from '../hooks/useRoomSprint';
import { useAmbientPlayback } from '../hooks/useAmbientPlayback';
import { useRoomOrchestration } from '../hooks/useRoomOrchestration';
import { useRoomRoster } from '../hooks/useRoomRoster';
import { copyRoomLink } from '../utils/copyRoomLink';
import RoomSettingsModal from '../components/RoomSettingsModal';
import RoomInvitePanel from '../components/RoomInvitePanel';
import RoomBackground from './components/RoomBackground';
import RoomToast from './components/RoomToast';
import LeaveRoomDialog from './components/LeaveRoomDialog';
import RoomNotice from './components/RoomNotice';
import RoomChat from './components/RoomChat';
import { RoomStage } from './RoomStage';

export interface RoomScreenProps {
  roomSlug: string;
  viewAsOverride?: ViewerRole;
}

const DENIED_COPY: Record<string, { title: string; text: string }> = {
  ROOM_FULL: { title: 'This room is full', text: 'Every seat is taken. Try again in a moment, or pick another room.' },
  ROOM_CLOSED: { title: 'This room is closed', text: 'The host has closed it for now.' },
  ENROLLMENT_REQUIRED: { title: 'For cohort members', text: 'Join the cohort first, then come straight back here.' },
  USER_BANNED: { title: 'You can’t join this room', text: 'The people running it have blocked your account.' },
  USER_KICKED_COOLDOWN: { title: 'Give it a little while', text: 'You were removed from this room. You can try again shortly.' },
  EVENT_OVER: { title: 'This one is over', text: '' },
  INVITE_REQUIRED: { title: 'This room is private', text: 'Ask the owner or a moderator for an invite link.' },
  GUEST_RESTRICTED: { title: 'You need an account', text: 'Rooms are for people with an account. It is free and takes a minute.' },
};
const DENIED_DEFAULT = { title: 'You can’t join this room', text: 'You do not have access to it right now.' };

export function RoomScreen({ roomSlug, viewAsOverride }: RoomScreenProps) {
  const router = useRouter();
  const {
    state: orchestrationState,
    bootstrap: roomBootstrap,
    roomDefinition: room,
    viewer,
    generation,
    tabId,
    error: orchestrationError,
    leave: orchestrateLeave,
    rejoin,
    refreshBootstrap,
  } = useRoomOrchestration({ roomSlug, viewAsOverride });

  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const notify = useCallback((text: string) => setToast({ id: Date.now(), text }), []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isAcceptingTransfer, setIsAcceptingTransfer] = useState(false);

  // A dropped heartbeat keeps the room on screen: the timer and tasks are still the person's own.
  const isReconnecting = orchestrationState === 'reconnecting' && generation !== null;
  const isInside = orchestrationState === 'joined' || isReconnecting;
  const roomInfo = roomBootstrap?.room;
  const capabilities = viewer.capabilities;

  const isDenied =
    orchestrationState === 'denied' ||
    (Boolean(roomBootstrap) && !roomBootstrap?.capabilities?.canJoin && !roomBootstrap?.viewer?.isJoined);

  useEffect(() => {
    const warn = () => notify('That change could not be saved. Check your connection and try again.');
    window.addEventListener('studyroom:environment-error', warn);
    return () => window.removeEventListener('studyroom:environment-error', warn);
  }, [notify]);

  const { roster: liveRoster, refresh: refreshRoster } = useRoomRoster({
    roomId: roomInfo?.id || roomSlug,
    enabled: isInside,
    streamGeneration: roomInfo?.streamGeneration,
  });

  const canControlRoom = capabilities?.canControlEnvironment ?? viewer.role === 'admin';
  const canEditRoom = capabilities?.canEditRoom ?? viewer.role === 'admin';
  const canManageParticipants = capabilities?.canManageParticipants ?? viewer.role === 'admin';
  const isRoomOwner = Boolean(capabilities?.canStepDown);

  const env = useSharedEnvironment(room.defaultEnvironment, viewer.userId, {
    roomSlug: isInside ? roomSlug : undefined,
    canControlEnvironment: canControlRoom,
    roomId: isInside ? roomInfo?.id : undefined,
    streamGeneration: roomInfo?.streamGeneration,
  });
  // Until the live environment arrives, show the scene the room was created with.
  const environment =
    env.environment.updatedAt === 0
      ? { ...env.environment, backgroundId: room.defaultEnvironment.backgroundId }
      : env.environment;
  const ambience = useAmbientPlayback({ ...environment.ambience, mutedForMe: false });

  const sprint = useRoomSprint({
    roomSlug,
    roomId: roomInfo?.id || roomSlug,
    streamGeneration: roomInfo?.streamGeneration,
    enabled: isInside,
    canControlSprint: canControlRoom,
    initialSprint: roomBootstrap?.sprint,
    startsAt: roomInfo?.startsAt,
  });

  const pomodoro = usePomodoro(room.title, undefined, roomInfo?.id ?? null);
  const tasks = usePersonalTasks();
  const goal = useSessionGoal(undefined, viewer.userId);

  // Tell the roster about the goal only when it was explicitly shared with the room.
  const roomId = roomInfo?.id;
  useEffect(() => {
    if (orchestrationState !== 'joined' || !generation || !roomId) return;
    const text = goal.committed.text.trim();
    void studyRoomRepository
      .updateRoomGoal({
        roomId,
        tabId,
        generation,
        publicGoal: goal.committed.visibility === 'room' && text ? text.slice(0, 80) : null,
      })
      .catch(() => {});
  }, [goal.committed.visibility, goal.committed.text, orchestrationState, tabId, generation, roomId]);

  const [mountedAt] = useState<number>(() => Date.now());
  const now = useNow(15_000);
  const participants = useMemo(
    () =>
      deriveParticipants({ roster: liveRoster, viewer, goal: goal.committed, adminUserId: room.adminUserId, mountedAt }),
    [liveRoster, viewer, goal.committed, room.adminUserId, mountedAt]
  );
  const others = useMemo(
    () =>
      participants
        .filter((p) => !p.isCurrentUser)
        .map((p) => ({ userId: p.userId, name: p.displayName?.trim() || 'Guest', role: p.role })),
    [participants]
  );

  const leaveRoom = (everywhere: boolean) => {
    setLeaveOpen(false);
    setIsLeaving(true);
    void orchestrateLeave(everywhere);
    router.push('/studyroom');
  };

  // Ask only when leaving costs something: a running timer, a task list, or a room others are still in.
  const requestLeave = () => {
    const wouldLoseWork = pomodoro.state.status !== 'idle' || tasks.tasks.length > 0;
    if (wouldLoseWork || (isRoomOwner && others.length > 0)) setLeaveOpen(true);
    else leaveRoom(false);
  };

  const handOverAndLeave = async (successorUserId: string | null) => {
    await studyRoomRepository.stepDownAsOwner(roomSlug, { successorUserId, leaving: true });
    leaveRoom(true);
  };

  const acceptTransfer = async (transferId: string) => {
    setIsAcceptingTransfer(true);
    try {
      const res = await fetch(`/api/studyroom/${roomSlug}/ownership-transfers/${transferId}/accept`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not accept the room.');
      notify('This room is yours now.');
      await refreshBootstrap();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not accept the room.');
    } finally {
      setIsAcceptingTransfer(false);
    }
  };

  const handleBackgroundError = useCallback(() => notify('That scene could not be loaded.'), [notify]);

  const browse = { label: 'See other rooms', onPress: () => router.push('/studyroom') };
  const backgroundId = room.defaultEnvironment.backgroundId;

  if (isLeaving) {
    return <RoomNotice busy backgroundId={backgroundId} title="See you soon" testId="room-leaving-stage" />;
  }

  if (!isInside && ['loading', 'joining', 'reconnecting'].includes(orchestrationState)) {
    const isRetrying = orchestrationState === 'reconnecting';
    return (
      <RoomNotice
        busy
        backgroundId={backgroundId}
        title={isRetrying ? 'Trying to reach the room' : 'Finding your seat'}
        text={isRetrying ? 'Check your connection. We keep trying.' : undefined}
        actions={[{ label: 'Leave', onPress: () => leaveRoom(false) }]}
        testId="room-loading-stage"
      />
    );
  }

  if (orchestrationState === 'switched_elsewhere') {
    return (
      <RoomNotice
        backgroundId={backgroundId}
        title="You moved to another room"
        text="You can sit in one room at a time. This one closed when you joined from another tab or device."
        actions={[{ label: 'Come back here', onPress: () => void rejoin() }, browse]}
        testId="room-switched-stage"
      />
    );
  }

  if (orchestrationState === 'unavailable') {
    return (
      <RoomNotice
        backgroundId={backgroundId}
        title="This room isn’t here"
        text={orchestrationError || 'It may have been closed or moved.'}
        actions={[browse, { label: 'Try again', onPress: () => void rejoin() }]}
        testId="room-unavailable-stage"
      />
    );
  }

  const settingsRoom = {
    id: roomInfo?.id || room.slug,
    slug: roomSlug,
    title: roomInfo?.title || room.title,
    description: roomInfo?.description ?? null,
    listing: roomInfo?.listing || 'LISTED',
    status: roomInfo?.status || 'OPEN',
    capacity: roomInfo?.capacity || 25,
    rules: roomInfo?.rules || null,
    tags: roomInfo?.tags || [],
    language: roomInfo?.language || 'en',
    revision: roomInfo?.revision || 1,
  } as const;

  if (isDenied) {
    // The owner of a draft or closed room lands on the controls that open it again.
    if (roomBootstrap?.capabilities?.canEditRoom && settingsRoom.status !== 'OPEN' && !roomInfo?.startsAt) {
      return (
        <RoomNotice backgroundId={backgroundId} title={settingsRoom.title}>
          <RoomSettingsModal
            isOpen
            isOwner
            room={{ ...settingsRoom, tags: [...settingsRoom.tags] }}
            onClose={() => router.push('/studyroom')}
            onUpdated={() => void rejoin()}
          />
        </RoomNotice>
      );
    }
    return (
      <DeniedNotice
        room={room}
        bootstrap={roomBootstrap}
        onBrowse={browse.onPress}
        onRetry={() => void rejoin()}
        onNavigate={(path) => router.push(path)}
        returnTo={`/studyroom/${roomSlug}`}
      />
    );
  }

  const transfer = roomBootstrap?.pendingTransfer;
  const banner = isReconnecting
    ? { text: 'Connection lost. Your timer keeps going while we reconnect.' }
    : transfer && transfer.recipientId === viewer.userId && transfer.status === 'PENDING'
    ? {
        text: 'You have been offered this room.',
        action: isAcceptingTransfer ? 'Accepting' : 'Accept',
        onAction: () => void acceptTransfer(transfer.id),
      }
    : roomInfo?.startsAt && Date.parse(roomInfo.startsAt) > now
    ? { text: `Starts at ${timeText(roomInfo.startsAt)}` }
    : null;

  const isPrivate = roomInfo?.listing === 'PRIVATE';
  const cohortTitle = roomInfo?.cohortId ? roomInfo.cohortTitle || 'the cohort' : null;

  return (
    <>
      <RoomStage
        room={room}
        rules={roomInfo?.rules}
        tags={roomInfo?.tags}
        capacity={roomInfo?.capacity}
        viewer={viewer}
        participants={participants}
        now={now}
        roomSlug={roomSlug}
        roomRevision={roomInfo?.revision}
        canManageParticipants={canManageParticipants}
        pomodoro={pomodoro}
        sprint={sprint}
        goal={goal}
        tasks={tasks}
        environment={environment}
        environmentActions={env.actions}
        canControlRoom={canControlRoom}
        ambienceStatus={ambience.status}
        onUnlockSound={() => void ambience.unlock()}
        background={<RoomBackground backgroundId={environment.backgroundId} onImageError={handleBackgroundError} />}
        banner={banner}
        covered={settingsOpen || leaveOpen}
        onLeave={requestLeave}
        onManage={canEditRoom ? () => setSettingsOpen(true) : undefined}
        onInvite={isPrivate ? undefined : () => void copyRoomLink(roomSlug, cohortTitle, notify)}
        invitePanel={isPrivate && capabilities?.canManageInvites && <RoomInvitePanel roomSlug={roomSlug} />}
        onNotify={notify}
        onRosterMutated={() => void refreshRoster()}
        renderChat={(chat) => (
          <RoomChat
            {...chat}
            viewer={viewer}
            channelId={isInside ? roomBootstrap?.channelId : null}
            streamGeneration={roomBootstrap?.chatGeneration}
          />
        )}
      />

      <RoomToast message={toast} onDismiss={() => setToast(null)} />

      <LeaveRoomDialog
        open={leaveOpen}
        onStay={() => setLeaveOpen(false)}
        onLeave={() => leaveRoom(false)}
        onLeaveAll={() => leaveRoom(true)}
        ownerHandover={isRoomOwner ? { candidates: others, onHandOverAndLeave: handOverAndLeave } : undefined}
      />

      {settingsOpen && (
        <RoomSettingsModal
          isOpen
          isOwner={canEditRoom}
          people={others}
          onClose={() => setSettingsOpen(false)}
          room={{ ...settingsRoom, tags: [...settingsRoom.tags] }}
          onUpdated={() => void refreshBootstrap()}
        />
      )}
    </>
  );
}

interface DeniedNoticeProps {
  room: RoomDefinition;
  bootstrap: RoomBootstrapResponse | null;
  returnTo: string;
  onBrowse: () => void;
  onRetry: () => void;
  onNavigate: (path: string) => void;
}

function DeniedNotice({ room, bootstrap, returnTo, onBrowse, onRetry, onNavigate }: DeniedNoticeProps) {
  const reason = bootstrap?.capabilities?.eligibilityReason ?? '';
  const cohortId = bootstrap?.room?.cohortId;
  const now = useNow(60_000);
  const startsAt = reason === 'EVENT_NOT_OPEN' ? bootstrap?.room?.startsAt : undefined;
  const opensAt = startsAt && doorsAt(new Date(startsAt)).toISOString();
  const { title, text } = opensAt
    ? { title: `Opens ${dayText(opensAt, now).replace(/^To/, 'to')} at ${timeText(opensAt)}`, text: bootstrap!.room.title }
    : DENIED_COPY[reason] ?? DENIED_DEFAULT;

  // Whoever waits at the door goes in when it opens.
  useEffect(() => {
    const wait = opensAt ? Date.parse(opensAt) - Date.now() : Infinity;
    if (wait > 24 * 60 * 60_000) return;
    const timer = setTimeout(onRetry, Math.max(1000, wait + 500));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onRetry is new on every render
  }, [opensAt]);

  const actions = [{ label: 'See other rooms', onPress: onBrowse }];
  if (reason === 'GUEST_RESTRICTED') {
    actions.unshift({
      label: 'Create an account',
      onPress: () => onNavigate(`/auth?returnTo=${encodeURIComponent(returnTo)}`),
    });
  } else if (reason === 'ROOM_FULL') {
    actions.unshift({ label: 'Try again', onPress: onRetry });
  } else if (cohortId) {
    actions.unshift({ label: 'View the cohort', onPress: () => onNavigate(`/cohort/${cohortId}`) });
  }

  return (
    <RoomNotice
      backgroundId={room.defaultEnvironment.backgroundId}
      title={title}
      text={text}
      actions={actions}
      testId="room-denied-stage"
    />
  );
}

export default RoomScreen;
