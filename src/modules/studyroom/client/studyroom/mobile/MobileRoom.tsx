'use client';

import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock,
  Flame,
  Info,
  LogOut,
  MessageCircle,
  MoreVertical,
  Music,
  Settings,
  SlidersHorizontal,
  SquareCheck,
  TreePine,
  UserPlus,
  Users,
} from 'lucide-react';
import type { RoomDefinition, RoomPanelId, RoomParticipantView, Viewer } from '../types';
import type { UsePomodoroReturn } from '../hooks/usePomodoro';
import type { UseRoomSprintReturn } from '../hooks/useRoomSprint';
import { formatClock } from '../utils/formatTime';
import { ParticipantAvatar } from '../components/ParticipantAvatar';
import SharedSprintWidget from '../room/components/SharedSprintWidget';
import { MobileTimer, PhasePicker } from './MobileTimer';
import { Sheet } from './Sheet';
import styles from './MobileRoom.module.css';

const DOCK = [
  { id: 'session', label: 'Tasks', Icon: SquareCheck },
  { id: 'people', label: 'People', Icon: Users },
  { id: 'chat', label: 'Chat', Icon: MessageCircle },
  { id: 'music', label: 'Music', Icon: Music },
  { id: 'scene', label: 'Scene', Icon: TreePine },
] as const;

export interface MobileRoomProps {
  room: RoomDefinition;
  viewer: Viewer;
  participants: RoomParticipantView[];
  pomodoro: UsePomodoroReturn;
  sprint: UseRoomSprintReturn;
  goalText: string;
  activePanel: RoomPanelId | null;
  onOpenPanel: (id: RoomPanelId) => void;
  onClosePanel: () => void;
  /** A full-screen dialog owned by the room is open on top of the stage. */
  covered: boolean;
  onLeave: () => void;
  onOpenSoundMixer: () => void;
  /** Present only for people who may edit the room. */
  onOpenSettings?: () => void;
  /** Absent for private rooms: their plain link admits nobody. */
  onInvite?: () => void;
  banner: ReactNode;
  tasks: ReactNode;
  people: ReactNode;
  bans: ReactNode;
  info: ReactNode;
  music: ReactNode;
  scene: ReactNode;
  renderChat: (onLatestMessage: (id: string, sentAt: string, mine: boolean) => void) => ReactNode;
}

export function MobileRoom({
  room,
  viewer,
  participants,
  pomodoro,
  sprint,
  goalText,
  activePanel,
  onOpenPanel,
  onClosePanel,
  covered,
  onLeave,
  onOpenSoundMixer,
  onOpenSettings,
  onInvite,
  banner,
  tasks,
  people,
  bans,
  info,
  music,
  scene,
  renderChat,
}: MobileRoomProps) {
  const triggerRef = useRef<HTMLElement | null>(null);
  const swipeStart = useRef(0);
  const [musicOpened, setMusicOpened] = useState(false);
  const [latestMessage, setLatestMessage] = useState<string | null>(null);
  const [seenMessage, setSeenMessage] = useState<string | null>(null);

  const open = (id: RoomPanelId, trigger: HTMLElement) => {
    triggerRef.current = trigger;
    if (id === 'music') setMusicOpened(true);
    onOpenPanel(id);
  };

  // The stage is inert while something is open on top, so focus can only return once that has closed.
  useEffect(() => {
    if (activePanel === null && !covered) triggerRef.current?.focus({ preventScroll: true });
  }, [activePanel, covered]);

  const chatOpen = activePanel === 'chat';
  if (chatOpen && seenMessage !== latestMessage) setSeenMessage(latestMessage);
  const hasUnread = !chatOpen && latestMessage !== seenMessage;
  const [enteredAt] = useState(() => new Date().toISOString());
  const handleLatestMessage = useCallback(
    (id: string, sentAt: string, mine: boolean) => {
      setLatestMessage(id);
      // History from before you came in is not news.
      if (mine || sentAt < enteredAt) setSeenMessage(id);
    },
    [enteredAt]
  );

  const isAdmin = viewer.role === 'admin';
  const sprintIsLive = sprint.sprint?.status === 'ACTIVE' || sprint.sprint?.status === 'PAUSED';
  const sprintNote = sprintIsLive ? formatClock(sprint.remainingSeconds) : 'Not running';

  const fromMenu = (action: () => void) => () => {
    onClosePanel();
    action();
  };

  return (
    <>
      <div className={styles.stage} inert={activePanel !== null || covered}>
        <header className={styles.topBar}>
          <button type="button" className={styles.iconBtn} onClick={onLeave} aria-label="Leave room">
            <ChevronDown size={26} aria-hidden="true" />
          </button>
          <h1 className={styles.title}>{room.title}</h1>
          <button
            type="button"
            className={styles.presence}
            aria-haspopup="dialog"
            aria-label={`People, ${participants.length} studying now`}
            onClick={(e) => open('people', e.currentTarget)}
          >
            <span className={styles.avatars} aria-hidden="true">
              {participants.slice(0, 3).map((p) => (
                <ParticipantAvatar key={p.userId} name={p.displayName} src={p.avatarUrl} size={26} />
              ))}
            </span>
            <span>{participants.length} here</span>
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            aria-haspopup="dialog"
            aria-label="Room menu"
            onClick={(e) => open('menu', e.currentTarget)}
          >
            <MoreVertical size={22} aria-hidden="true" />
          </button>
        </header>

        {banner}

        {sprintIsLive && (
          <button
            type="button"
            className={styles.sprintPill}
            aria-haspopup="dialog"
            onClick={(e) => open('sprint', e.currentTarget)}
          >
            <Flame size={16} aria-hidden="true" />
            <span>Group sprint</span>
            <strong>{sprintNote}</strong>
            <span className={styles.sprintState}>{sprint.isJoined ? 'Joined' : 'Join'}</span>
          </button>
        )}

        <div className={styles.center}>
          <MobileTimer pomodoro={pomodoro} onOpenPhases={(trigger) => open('phase', trigger)} />
          <button
            type="button"
            className={styles.goal}
            aria-haspopup="dialog"
            aria-label={goalText ? `Session goal: ${goalText}` : 'Set a session goal'}
            onClick={(e) => open('session', e.currentTarget)}
          >
            <CircleCheck size={24} strokeWidth={1.5} aria-hidden="true" />
            <span className={styles.goalText}>{goalText || 'Set a session goal'}</span>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>

        <nav
          className={styles.dock}
          aria-label="Room panels"
          onTouchStart={(e) => {
            swipeStart.current = e.touches[0].clientY;
          }}
          onTouchEnd={(e) => {
            const swipedUp = swipeStart.current - e.changedTouches[0].clientY > 40;
            if (swipedUp) open('session', e.currentTarget.querySelector('button')!);
          }}
        >
          {DOCK.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={styles.dockItem}
              aria-haspopup="dialog"
              onClick={(e) => open(id, e.currentTarget)}
            >
              <span className={styles.dockIcon}>
                <Icon size={24} strokeWidth={1.6} aria-hidden="true" />
                {id === 'chat' && hasUnread && <span className={styles.unread} role="img" aria-label="new messages" />}
              </span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>

      {activePanel === 'session' && (
        <Sheet title="Tasks" onClose={onClosePanel} tall>
          {tasks}
        </Sheet>
      )}

      {activePanel === 'people' && (
        <Sheet title={`People · ${participants.length}`} onClose={onClosePanel}>
          {onInvite && (
            <button type="button" className={styles.inviteBtn} onClick={onInvite}>
              <UserPlus size={18} aria-hidden="true" />
              Invite people
            </button>
          )}
          {people}
          {bans && <div className={styles.bans}>{bans}</div>}
        </Sheet>
      )}

      {/* Chat stays mounted so a draft and the live message list survive closing the sheet. */}
      <Sheet title="Chat" onClose={onClosePanel} open={chatOpen} tall>
        {renderChat(handleLatestMessage)}
      </Sheet>

      {/* Music stays mounted once opened, otherwise closing the sheet would stop the player. */}
      {musicOpened && (
        <Sheet title="Music" onClose={onClosePanel} open={activePanel === 'music'}>
          {music}
        </Sheet>
      )}

      {activePanel === 'scene' && (
        <Sheet title="Scene" onClose={onClosePanel}>
          {scene}
        </Sheet>
      )}

      {activePanel === 'room' && (
        <Sheet title="Room info" onClose={onClosePanel}>
          <p className={styles.about}>
            <strong>{room.title}</strong>
            {room.atmosphere}
          </p>
          {info}
        </Sheet>
      )}

      {activePanel === 'phase' && (
        <Sheet title="Timer" onClose={onClosePanel}>
          <PhasePicker pomodoro={pomodoro} onDone={onClosePanel} />
          <p className={styles.hint}>Switching the phase resets the timer.</p>
          <button type="button" className={styles.menuRow} onClick={() => onOpenPanel('timer')}>
            <Settings size={20} aria-hidden="true" />
            <span className={styles.menuLabel}>Timer settings</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </Sheet>
      )}

      {activePanel === 'sprint' && (
        <Sheet title="Group sprint" onClose={onClosePanel}>
          <p className={styles.hint}>One shared countdown for everyone who joins. Your own timer keeps running.</p>
          <SharedSprintWidget sprintHook={sprint} />
        </Sheet>
      )}

      {activePanel === 'menu' && (
        <Sheet title={room.title} onClose={onClosePanel}>
          <p className={styles.hint}>{isAdmin ? "You're the host" : `Host: ${room.adminDisplayName}`}</p>
          <div className={styles.menu}>
            <button type="button" className={styles.menuRow} onClick={() => onOpenPanel('timer')}>
              <Clock size={20} aria-hidden="true" />
              <span className={styles.menuLabel}>Timer settings</span>
            </button>
            <button type="button" className={styles.menuRow} onClick={() => onOpenPanel('sprint')}>
              <Flame size={20} aria-hidden="true" />
              <span className={styles.menuLabel}>Group sprint</span>
              <span className={styles.menuNote}>{sprintNote}</span>
            </button>
            <button type="button" className={styles.menuRow} onClick={fromMenu(onOpenSoundMixer)}>
              <SlidersHorizontal size={20} aria-hidden="true" />
              <span className={styles.menuLabel}>Sound mixer</span>
            </button>
            <button type="button" className={styles.menuRow} onClick={() => onOpenPanel('room')}>
              <Info size={20} aria-hidden="true" />
              <span className={styles.menuLabel}>Room info</span>
            </button>
            {onOpenSettings && (
              <button type="button" className={styles.menuRow} onClick={fromMenu(onOpenSettings)}>
                <Settings size={20} aria-hidden="true" />
                <span className={styles.menuLabel}>Manage room</span>
              </button>
            )}
            <button type="button" className={`${styles.menuRow} ${styles.danger}`} onClick={fromMenu(onLeave)}>
              <LogOut size={20} aria-hidden="true" />
              <span className={styles.menuLabel}>Leave room</span>
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
