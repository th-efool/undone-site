'use client';

import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  Clock,
  Ellipsis,
  Headphones,
  Info,
  ListChecks,
  LogOut,
  MessageCircle,
  Mountain,
  Settings2,
  Target,
  Timer,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import type {
  RoomDefinition,
  RoomPanelId,
  RoomParticipantView,
  SharedEnvironmentActions,
  SharedRoomEnvironment,
  Viewer,
} from '../types';
import type { UsePomodoroReturn } from '../hooks/usePomodoro';
import type { UsePersonalTasksReturn } from '../hooks/usePersonalTasks';
import type { UseRoomSprintReturn } from '../hooks/useRoomSprint';
import type { UseSessionGoalReturn } from '../hooks/useSessionGoal';
import type { AmbientPlaybackStatus } from '../hooks/useAmbientPlayback';
import { useQuietStage } from '../hooks/useQuietStage';
import { getAmbientPreset } from '../data/ambientCatalog';
import { formatClock } from '../utils/formatTime';
import { ParticipantAvatar } from '../components/ParticipantAvatar';
import { Sheet } from '../components/Sheet';
import { RoomTimer } from './components/RoomTimer';
import { SessionPanel } from './components/SessionPanel';
import { ParticipantPanel } from './components/ParticipantPanel';
import { RoomBans } from './components/RoomBans';
import { SoundPanel } from './components/SoundPanel';
import { ScenePanel } from './components/ScenePanel';
import { SharedSprintWidget } from './components/SharedSprintWidget';
import { TimerSettingsPanel } from './components/TimerSettingsPanel';
import ui from '../components/ui.module.css';
import styles from './RoomStage.module.css';

const DOCK: readonly { id: RoomPanelId; label: string; Icon: LucideIcon }[] = [
  { id: 'session', label: 'Tasks', Icon: ListChecks },
  { id: 'chat', label: 'Chat', Icon: MessageCircle },
  { id: 'sound', label: 'Sound', Icon: Headphones },
  { id: 'scene', label: 'Scene', Icon: Mountain },
  { id: 'menu', label: 'More', Icon: Ellipsis },
];

export interface ChatSlotProps {
  open: boolean;
  onClose: () => void;
  onLatestMessage: (id: string, sentAt: string, mine: boolean) => void;
}

export interface RoomStageProps {
  room: RoomDefinition;
  rules?: string | null;
  tags?: string[];
  capacity?: number;
  viewer: Viewer;
  participants: RoomParticipantView[];
  now: number;
  roomSlug: string;
  roomRevision?: number;
  canManageParticipants: boolean;
  pomodoro: UsePomodoroReturn;
  sprint: UseRoomSprintReturn;
  goal: UseSessionGoalReturn;
  tasks: UsePersonalTasksReturn;
  environment: SharedRoomEnvironment;
  environmentActions: SharedEnvironmentActions;
  /** May change what everyone sees and hears. */
  canControlRoom: boolean;
  ambienceStatus: AmbientPlaybackStatus;
  onUnlockSound: () => void;
  background: ReactNode;
  banner: { text: string; action?: string; onAction?: () => void } | null;
  /** A dialog owned by the room is open on top of the stage. */
  covered: boolean;
  onLeave: () => void;
  /** Present only for people who may edit the room. */
  onManage?: () => void;
  /** Absent for private rooms: their plain link admits nobody. */
  onInvite?: () => void;
  invitePanel: ReactNode;
  onNotify: (text: string) => void;
  onRosterMutated: () => void;
  renderChat: (chat: ChatSlotProps) => ReactNode;
}

export function RoomStage({
  room,
  rules,
  tags = [],
  capacity,
  viewer,
  participants,
  now,
  roomSlug,
  roomRevision,
  canManageParticipants,
  pomodoro,
  sprint,
  goal,
  tasks,
  environment,
  environmentActions,
  canControlRoom,
  ambienceStatus,
  onUnlockSound,
  background,
  banner,
  covered,
  onLeave,
  onManage,
  onInvite,
  invitePanel,
  onNotify,
  onRosterMutated,
  renderChat,
}: RoomStageProps) {
  const [panel, setPanel] = useState<RoomPanelId | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const [soundOpened, setSoundOpened] = useState(false);
  const [soundOffered, setSoundOffered] = useState(true);

  const open = (id: RoomPanelId, trigger?: HTMLElement) => {
    if (trigger) triggerRef.current = trigger;
    if (id === 'sound') setSoundOpened(true);
    setPanel(id);
  };
  const toggle = (id: RoomPanelId, trigger: HTMLElement) => (panel === id ? setPanel(null) : open(id, trigger));
  const close = useCallback(() => setPanel(null), []);

  // On phones the stage is inert under a sheet, so focus can only return once everything on top has closed.
  useEffect(() => {
    if (panel === null && !covered) triggerRef.current?.focus({ preventScroll: true });
  }, [panel, covered]);

  // Unread dot. History from before you came in is not news.
  const [enteredAt] = useState(() => new Date().toISOString());
  const [latestMessage, setLatestMessage] = useState<string | null>(null);
  const [seenMessage, setSeenMessage] = useState<string | null>(null);
  const chatOpen = panel === 'chat';
  if (chatOpen && seenMessage !== latestMessage) setSeenMessage(latestMessage);
  const hasUnread = !chatOpen && latestMessage !== seenMessage;
  const handleLatestMessage = useCallback(
    (id: string, sentAt: string, mine: boolean) => {
      setLatestMessage(id);
      if (mine || sentAt < enteredAt) setSeenMessage(id);
    },
    [enteredAt]
  );

  const isQuiet = useQuietStage(pomodoro.state.status === 'running' && panel === null && !covered && !banner);

  const preset = getAmbientPreset(environment.ambience.presetId);
  const isPlaying = ambienceStatus === 'playing';
  const setPlaying = (next: boolean) => {
    setSoundOffered(false);
    if (next) onUnlockSound();
    environmentActions.setAmbiencePlaying(next);
  };
  const offersMusic = Boolean(environment.music) && !soundOpened;
  const offersSound = Boolean(preset) && soundOffered && !isPlaying && ambienceStatus !== 'unsupported';

  const sprintIsLive = sprint.sprint?.status === 'ACTIVE' || sprint.sprint?.status === 'PAUSED';
  const isAlone = participants.length === 1;
  const goalText = goal.committed.text;

  const menuRow = (id: RoomPanelId, Icon: LucideIcon, label: string, note?: string) => (
    <button type="button" className={ui.row} onClick={() => open(id)}>
      <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
      <span className={ui.rowMain}>{label}</span>
      {note && <span className={ui.rowNote}>{note}</span>}
    </button>
  );

  return (
    <section
      className={styles.room}
      data-panel={panel ? 'open' : undefined}
      data-quiet={isQuiet || undefined}
      aria-label={`${room.title} study room`}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && panel !== null) close();
      }}
    >
      <div className={styles.scene}>{background}</div>

      <div className={styles.stage}>
        <header className={styles.topBar}>
          <button type="button" className={styles.iconBtn} onClick={onLeave} aria-label="Leave room" title="Leave room">
            <ArrowLeft size={22} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <h1 className={styles.title}>{room.title}</h1>
          {sprintIsLive && (
            <button
              type="button"
              className={styles.pill}
              aria-expanded={panel === 'sprint'}
              aria-label={`${sprint.isJoined ? 'Group sprint' : 'Join sprint'}, ${formatClock(sprint.remainingSeconds)} left`}
              onClick={(e) => toggle('sprint', e.currentTarget)}
            >
              <Timer size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className={styles.sprintLabel}>{sprint.isJoined ? 'Group sprint' : 'Join sprint'}</span>
              <span className={styles.sprintClock}>{formatClock(sprint.remainingSeconds)}</span>
            </button>
          )}
          <button
            type="button"
            className={styles.pill}
            aria-expanded={panel === 'people'}
            aria-label={`People, ${participants.length} studying now`}
            onClick={(e) => toggle('people', e.currentTarget)}
          >
            {isAlone ? (
              <>
                <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" />
                <span>Just you</span>
              </>
            ) : (
              <>
                <span className={styles.avatars} aria-hidden="true">
                  {participants.slice(0, 3).map((p) => (
                    <ParticipantAvatar key={p.userId} name={p.displayName} src={p.avatarUrl} size={26} />
                  ))}
                </span>
                <span>{participants.length} here</span>
              </>
            )}
          </button>
        </header>

        {banner && (
          <aside className={styles.banner} role="status">
            <span>{banner.text}</span>
            {banner.action && (
              <button type="button" onClick={banner.onAction}>
                {banner.action}
              </button>
            )}
          </aside>
        )}

        <div className={styles.center}>
          <RoomTimer
            pomodoro={pomodoro}
            settingsOpen={panel === 'timer'}
            onOpenSettings={(trigger) => toggle('timer', trigger)}
          >
            <button
              type="button"
              className={styles.goal}
              data-empty={goalText ? undefined : true}
              aria-expanded={panel === 'session'}
              aria-label={goalText ? `Your goal: ${goalText}` : 'Set a goal'}
              onClick={(e) => toggle('session', e.currentTarget)}
            >
              <Target size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>{goalText || 'Set a goal'}</span>
            </button>
          </RoomTimer>
        </div>

        <div className={styles.bottom}>
          {offersMusic ? (
            <button type="button" className={styles.offer} onClick={(e) => open('sound', e.currentTarget)}>
              Play the room’s music
            </button>
          ) : (
            offersSound && (
              <button type="button" className={styles.offer} onClick={() => setPlaying(true)}>
                Listen to {preset!.label.toLowerCase()}
              </button>
            )
          )}
          <nav className={styles.dock} aria-label="Room panels">
            {DOCK.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-expanded={panel === id}
                title={label}
                onClick={(e) => toggle(id, e.currentTarget)}
              >
                <Icon size={22} strokeWidth={1.6} aria-hidden="true" />
                {id === 'chat' && hasUnread && <span className={styles.unread} role="img" aria-label="new messages" />}
                {id === 'sound' && isPlaying && <span className={styles.playing} role="img" aria-label="playing" />}
              </button>
            ))}
          </nav>
        </div>
      </div>

      {panel === 'session' && (
        <Sheet title="Tasks" onClose={close} tall>
          <SessionPanel goal={goal} tasks={tasks} />
        </Sheet>
      )}

      {panel === 'people' && (
        <Sheet title={isAlone ? 'Just you so far' : `${participants.length} people here`} onClose={close}>
          {onInvite && (
            <button type="button" className={`${ui.primary} ${styles.invite}`} onClick={onInvite}>
              <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" />
              Copy invite link
            </button>
          )}
          {invitePanel}
          <ParticipantPanel
            canManageRoles={viewer.capabilities?.canManageRoles}
            participants={participants}
            now={now}
            roomSlug={roomSlug}
            canManageParticipants={canManageParticipants}
            capabilities={viewer.capabilities}
            roomRevision={roomRevision}
            onNotify={onNotify}
            onRosterMutated={onRosterMutated}
          />
          {canManageParticipants && <RoomBans slug={roomSlug} />}
        </Sheet>
      )}

      {/* Chat stays mounted so a draft and the live message list survive closing it. */}
      {renderChat({ open: chatOpen, onClose: close, onLatestMessage: handleLatestMessage })}

      {/* Sound stays mounted once opened, otherwise closing it would stop the music player. */}
      {soundOpened && (
        <Sheet title="Sound" onClose={close} open={panel === 'sound'}>
          <SoundPanel
            environment={environment}
            status={ambienceStatus}
            onPlayingChange={setPlaying}
            onVolumeChange={environmentActions.setAmbienceVolume}
            actions={canControlRoom ? environmentActions : undefined}
          />
        </Sheet>
      )}

      {panel === 'scene' && (
        <Sheet title="Scene" onClose={close}>
          <ScenePanel
            backgroundId={environment.backgroundId}
            onSelect={canControlRoom ? environmentActions.setBackground : undefined}
          />
        </Sheet>
      )}

      {panel === 'timer' && (
        <Sheet title="Timer" onClose={close}>
          <TimerSettingsPanel
            phase={pomodoro.state.phase}
            settings={pomodoro.state.settings}
            status={pomodoro.state.status}
            onSelectPhase={pomodoro.selectPhase}
            onChange={pomodoro.updateSettings}
            onRestoreDefaults={pomodoro.restoreDefaults}
          />
        </Sheet>
      )}

      {panel === 'sprint' && (
        <Sheet title="Group sprint" onClose={close}>
          <SharedSprintWidget sprintHook={sprint} />
        </Sheet>
      )}

      {panel === 'room' && (
        <Sheet title="About this room" onClose={close}>
          <p className={styles.about}>{room.atmosphere}</p>
          {rules && (
            <section className={ui.section}>
              <h3 className={ui.heading}>House rules</h3>
              <p className={styles.about}>{rules}</p>
            </section>
          )}
          <dl className={styles.facts}>
            <dt>Host</dt>
            <dd>{viewer.role === 'admin' ? 'You' : room.adminDisplayName}</dd>
            {capacity ? (
              <>
                <dt>Seats</dt>
                <dd>
                  {participants.length} of {capacity} taken
                </dd>
              </>
            ) : null}
            {tags.length > 0 && (
              <>
                <dt>Tags</dt>
                <dd>{tags.join(', ')}</dd>
              </>
            )}
          </dl>
        </Sheet>
      )}

      {panel === 'menu' && (
        <Sheet title={room.title} onClose={close}>
          <div className={ui.rows}>
            {menuRow('timer', Clock, 'Timer', `${pomodoro.state.settings.focusMinutes} min`)}
            {menuRow('sprint', Timer, 'Group sprint', sprintIsLive ? formatClock(sprint.remainingSeconds) : undefined)}
            {menuRow('room', Info, 'About this room')}
            {onManage && (
              <button
                type="button"
                className={ui.row}
                onClick={() => {
                  close();
                  onManage();
                }}
              >
                <Settings2 size={20} strokeWidth={1.6} aria-hidden="true" />
                <span className={ui.rowMain}>Manage room</span>
              </button>
            )}
            <button
              type="button"
              className={ui.row}
              onClick={() => {
                close();
                onLeave();
              }}
            >
              <LogOut size={20} strokeWidth={1.6} aria-hidden="true" />
              <span className={ui.rowMain}>Leave</span>
            </button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

export default RoomStage;
