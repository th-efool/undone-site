'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import type { RoomDefinition, ViewerRole } from '../types';
import { doorsAt } from '@/src/modules/studyroom/shared/events/contracts';
import { dayText, timeText } from '@/src/modules/studyroom/shared/events/times';
import type { RoomBootstrapResponse } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { studyRoomRepository } from '@/src/client/repositories/studyRoomRepository';
import { deriveParticipants } from '../utils/deriveParticipants';
import { useNow } from '../hooks/useNow';
import { usePomodoro } from '../hooks/usePomodoro';
import { useSharedEnvironment } from '../hooks/useSharedEnvironment';
import { useRoomSprint } from '../hooks/useRoomSprint';
import { useRoomLook } from '../hooks/useRoomLook';
import { useRoomRound } from '../hooks/useRoomRound';
import { useTodo } from '../hooks/useTodo';
import { useRoomOrchestration } from '../hooks/useRoomOrchestration';
import { useRoomRoster } from '../hooks/useRoomRoster';
import { copyRoomLink } from '../utils/copyRoomLink';
import { startOwnRoom } from '../utils/createRoom';
import { openRoomOf, type StudyProgress } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import RoomSettingsModal from '../components/RoomSettingsModal';
import RoomInvitePanel from '../components/RoomInvitePanel';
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
  INVITE_REQUIRED: { title: 'This room is private', text: 'Ask the owner or a moderator for a new invite link.' },
  GUEST_RESTRICTED: { title: 'You need an account', text: 'This is somebody’s own room. The always-open rooms are free to walk into.' },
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
  const dismissToast = useCallback(() => setToast(null), []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isAnswering, setIsAnswering] = useState(false);

  // A dropped heartbeat keeps the room on screen: the timer and tasks are still the person's own.
  const isReconnecting = orchestrationState === 'reconnecting' && generation !== null;
  const isInside = orchestrationState === 'joined' || isReconnecting;
  const roomInfo = roomBootstrap?.room;
  const capabilities = viewer.capabilities;
  // A room can get a new address while people are inside, so everything asks for it by id.
  const roomKey = roomInfo?.id || roomSlug;

  const isDenied =
    orchestrationState === 'denied' ||
    (Boolean(roomBootstrap) && !roomBootstrap?.capabilities?.canJoin && !roomBootstrap?.viewer?.isJoined);

  useEffect(() => {
    const warn = () => notify('That change could not be saved. Check your connection and try again.');
    window.addEventListener('studyroom:environment-error', warn);
    return () => window.removeEventListener('studyroom:environment-error', warn);
  }, [notify]);

  const { roster: liveRoster, refresh: refreshRoster } = useRoomRoster({
    roomId: roomKey,
    enabled: isInside,
    streamGeneration: roomInfo?.streamGeneration,
  });

  const canControlRoom = capabilities?.canControlEnvironment ?? viewer.role === 'admin';
  const canEditRoom = capabilities?.canEditRoom ?? viewer.role === 'admin';
  const isRoomOwner = Boolean(capabilities?.canStepDown);

  const openRoom = openRoomOf(roomInfo);
  // Nobody owns an always-open room, so it has no shared settings to ask for.
  const owned = isInside && !openRoom;

  const env = useSharedEnvironment(room.defaultEnvironment, viewer.userId, {
    roomSlug: owned ? roomKey : undefined,
    canControlEnvironment: canControlRoom,
    roomId: owned ? roomInfo?.id : undefined,
    streamGeneration: roomInfo?.streamGeneration,
  });
  // Until the live environment arrives, show the scene the room was created with.
  const environment = env.environment.updatedAt !== 0 ? env.environment : {
    ...env.environment, backgroundId: room.defaultEnvironment.backgroundId,
    ...(openRoom && { ambience: { ...env.environment.ambience, presetId: openRoom.soundId as typeof env.environment.ambience.presetId } }),
  };
  const look = useRoomLook(roomSlug, environment, env.actions, canControlRoom && !openRoom);

  const sprint = useRoomSprint({
    roomSlug: roomKey,
    roomId: roomKey,
    streamGeneration: roomInfo?.streamGeneration,
    enabled: owned,
    canControlSprint: canControlRoom,
    initialSprint: roomBootstrap?.sprint,
    startsAt: roomInfo?.startsAt,
  });

  const pomodoro = usePomodoro(room.title, undefined, roomInfo?.id ?? null);
  const round = useRoomRound(pomodoro, sprint, openRoom, isInside, roomInfo?.startsAt);
  const { data: session } = useSession();
  const [roundsHere, setRoundsHere] = useState({ seq: pomodoro.state.completionSeq, done: 0 });
  if (roundsHere.seq !== pomodoro.state.completionSeq) {
    setRoundsHere({ seq: pomodoro.state.completionSeq, done: roundsHere.done + Number(pomodoro.state.lastCompletedPhase === 'focus') });
  }
  const { data: progress, refetch: readProgress } = useQuery<StudyProgress | null>({
    queryKey: ['studyroom', 'progress', session?.user?.id], enabled: isInside, staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const res = await fetch('/api/studyroom/progress', { signal });
      if (!res.ok) throw new Error('Progress did not load');
      return res.json();
    },
  });
  // The finished round is saved first, then counted.
  useEffect(() => {
    if (roundsHere.done === 0) return;
    const timer = setTimeout(() => void readProgress(), 1500);
    return () => clearTimeout(timer);
  }, [roundsHere.done, readProgress]);
  const isGuest = progress === null;

  const todo = useTodo(roundsHere.done);
  const [showsTask, setShowsTask] = useState(false);
  const publicGoal = showsTask && todo.focused ? todo.focused.title.slice(0, 80) : null;

  // Tell the roster what I am on only when I chose to show it.
  const roomId = roomInfo?.id;
  useEffect(() => {
    if (orchestrationState !== 'joined' || !generation || !roomId || !progress) return;
    void studyRoomRepository.updateRoomGoal({ roomId, tabId, generation, publicGoal }).catch(() => {});
  }, [publicGoal, orchestrationState, tabId, generation, roomId, progress]);

  const [mountedAt] = useState<number>(() => Date.now());
  const now = useNow(15_000);
  const participants = useMemo(
    () =>
      deriveParticipants({ roster: liveRoster, viewer, publicGoal, adminUserId: room.adminUserId, mountedAt }),
    [liveRoster, viewer, publicGoal, room.adminUserId, mountedAt]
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

  // Going costs nothing, unless people are still in a room that is mine.
  const requestLeave = () => {
    if (isRoomOwner && others.length > 0) setLeaveOpen(true);
    else leaveRoom(false);
  };

  const openOwnRoom = async () => {
    try {
      router.push(`/studyroom/${await startOwnRoom(session?.user?.name)}`);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not open your room.');
    }
  };

  const rename = async (title: string) => {
    try {
      const res = await fetch(`/api/studyroom/${encodeURIComponent(roomKey)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedRevision: roomInfo?.revision, title }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
    } catch (err: unknown) {
      notify((err instanceof Error && err.message) || 'The name could not be changed. Try again.');
    }
    await refreshBootstrap();
  };

  const handOverAndLeave = async (successorUserId: string | null) => {
    await studyRoomRepository.stepDownAsOwner(roomKey, { successorUserId, leaving: true });
    leaveRoom(true);
  };

  /** Yes or no to something this person was offered, or giving a role back. */
  const answer = async (path: string, method: 'POST' | 'PUT' | 'DELETE', done: string) => {
    setIsAnswering(true);
    try {
      const res = await fetch(`/api/studyroom/${encodeURIComponent(roomKey)}/${path}`, { method });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'That did not work. Try again.');
      notify(done);
      await Promise.all([refreshBootstrap(), refreshRoster()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'That did not work. Try again.');
    } finally {
      setIsAnswering(false);
    }
  };
  const myRole = `controllers/${encodeURIComponent(viewer.userId)}`;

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
    slug: roomKey,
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
  const asked = roomBootstrap?.askedToHelp;
  const banner = isReconnecting
    ? { text: 'Connection lost. Your timer keeps going while we reconnect.' }
    : transfer && transfer.recipientId === viewer.userId && transfer.status === 'PENDING'
    ? {
        text: 'You have been offered this room.',
        action: isAnswering ? 'One moment' : 'Accept',
        onAction: () => void answer(`ownership-transfers/${transfer.id}/accept`, 'POST', 'This room is yours now.'),
        onDecline: isAnswering ? undefined : () => void answer(`ownership-transfers/${transfer.id}`, 'DELETE', 'You said no to the room.'),
      }
    : asked
    ? {
        text: asked === 'HOST'
          ? 'You were asked to be a host. Hosts change the scene, the sound and the round.'
          : 'You were asked to be a moderator. Moderators can also remove people.',
        action: isAnswering ? 'One moment' : 'Yes',
        onAction: () => void answer(myRole, 'PUT', asked === 'HOST' ? 'You are a host now.' : 'You are a moderator now.'),
        onDecline: isAnswering ? undefined : () => void answer(myRole, 'DELETE', 'You said no.'),
      }
    : roomInfo?.startsAt && Date.parse(roomInfo.startsAt) > now
    ? { text: `Starts at ${timeText(roomInfo.startsAt)}` }
    : null;

  const isPrivate = roomInfo?.listing === 'PRIVATE';
  const cohortTitle = roomInfo?.cohortId ? roomInfo.cohortTitle || 'the cohort' : null;

  return (
    <>
      <RoomStage
        title={roomInfo?.title || room.title}
        about={{ line: room.atmosphere, rules: roomInfo?.rules, seats: openRoom ? undefined : roomInfo?.capacity, runBy: openRoom ? null : isRoomOwner ? 'you' : room.adminDisplayName }}
        viewer={viewer}
        participants={participants}
        now={now}
        roomSlug={roomKey}
        roomRevision={roomInfo?.revision}
        pomodoro={pomodoro}
        round={round}
        todo={todo}
        sharedTask={isGuest ? undefined : { on: showsTask, onChange: setShowsTask }}
        progress={progress}
        todayRounds={progress?.todayRounds ?? roundsHere.done}
        look={look}
        banner={banner}
        ownerless={Boolean(openRoom)}
        onOwnRoom={isGuest ? undefined : () => void openOwnRoom()}
        onGiveUpRole={capabilities?.canGiveUpRole ? () => void answer(myRole, 'DELETE', 'You gave your role back.') : undefined}
        onLeave={requestLeave}
        onManage={canEditRoom && !openRoom ? () => setSettingsOpen(true) : undefined}
        onRename={canEditRoom && !openRoom ? (title) => void rename(title) : undefined}
        guest={isGuest}
        // Friends without the cohort, or without the invitation of a private room, could not come in.
        bring={progress && roomInfo && !isPrivate && !roomInfo.cohortId ? { me: viewer.userId, title: roomInfo.title, url: `${window.location.origin}/studyroom/${roomInfo.slug}` } : undefined}
        onInvite={isPrivate ? undefined : () => void copyRoomLink(roomInfo?.slug || roomSlug, cohortTitle, notify)}
        invitePanel={isPrivate && capabilities?.canManageInvites && <RoomInvitePanel roomSlug={roomKey} />}
        onNotify={notify}
        onRosterMutated={() => void refreshRoster()}
        renderChat={(chat) => (
          <RoomChat
            {...chat}
            viewer={viewer}
            channelId={isInside ? roomBootstrap?.channelId : null}
            streamGeneration={roomBootstrap?.chatGeneration}
            hiddenUserIds={roomBootstrap?.hiddenUserIds}
          />
        )}
      />

      <RoomToast message={toast} onDismiss={dismissToast} />

      <LeaveRoomDialog
        open={leaveOpen}
        onStay={() => setLeaveOpen(false)}
        onLeave={() => leaveRoom(false)}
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
