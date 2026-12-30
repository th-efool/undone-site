'use client';

import React, { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  CalendarDays, ChartNoAxesColumn, Clock3, Ellipsis, Eye, Image as ImageIcon, LayoutDashboard, ListChecks, LogOut, Maximize, MessageCircle, Minimize, MoonStar, Music,
  Settings2, SquarePlay, Timer, Users, type LucideIcon,
} from 'lucide-react';
import { CarryTray } from '@/src/client/feel/carry';
import type { StudyProgress } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import type { RoomPanelId, RoomParticipantView, Viewer } from '../types';
import type { UsePomodoroReturn } from '../hooks/usePomodoro';
import type { RoomLook } from '../hooks/useRoomLook';
import type { RoomRoundReturn } from '../hooks/useRoomRound';
import type { Todo } from '../hooks/useTodo';
import { onPhone, PanelPlacesContext, usePanels } from '../hooks/usePanels';
import { getBackground } from '../data/backgroundCatalog';
import { useJoins } from '../hooks/useJoins';
import { useQuiet } from '../hooks/useQuiet';
import { CalendarWidget } from './components/CalendarWidget';
import { ForEveryone, MusicWidget, VideoWidget } from './components/MusicWidgets';
import { PeopleWidget } from './components/PeopleWidget';
import { PlayButton } from './components/PlayButton';
import type { Bring } from './components/BringFriends';
import { ProgressWidget } from './components/ProgressWidget';
import RoomBackground from './components/RoomBackground';
import { RoomName } from './components/RoomName';
import { RoomClock } from './components/RoomClock';
import { Table } from './components/Table';
import { ScenePanel } from './components/ScenePanel';
import { TimerWidget } from './components/TimerWidget';
import { TodoWidget, type TodoWidgetProps } from './components/TodoWidget';
import { Widget } from './components/Widget';
import ui from '../components/ui.module.css';
import styles from './RoomStage.module.css';

/** `more` entries are behind the dots on a phone. */
const DOCK: readonly { id: RoomPanelId; label: string; Icon: LucideIcon; more?: boolean; starts?: boolean }[] = [
  { id: 'music', label: 'Music', Icon: Music, more: true },
  { id: 'video', label: 'YouTube', Icon: SquarePlay, more: true },
  { id: 'scene', label: 'Scene', Icon: ImageIcon, more: true },
  { id: 'timer', label: 'Pomodoro', Icon: Timer, starts: true },
  { id: 'todo', label: 'To-do', Icon: ListChecks },
  { id: 'calendar', label: 'Calendar', Icon: CalendarDays, more: true },
  { id: 'progress', label: 'Progress', Icon: ChartNoAxesColumn, more: true },
  { id: 'people', label: 'People', Icon: Users, starts: true },
  { id: 'chat', label: 'Chat', Icon: MessageCircle },
];

export interface ChatSlotProps {
  open: boolean;
  onClose: () => void;
  onLatestMessage: (id: string, sentAt: string, mine: boolean, said?: { author: string; text: string }) => void;
}

export interface RoomStageProps {
  title: string;
  about: { line: string; rules?: string | null; seats?: number; runBy: string | null };
  viewer: Viewer;
  participants: RoomParticipantView[];
  now: number;
  roomSlug: string;
  roomRevision?: number;
  pomodoro: UsePomodoroReturn;
  round: RoomRoundReturn;
  todo: Todo;
  sharedTask: TodoWidgetProps['shared'];
  progress: StudyProgress | null | undefined;
  todayRounds: number;
  look: RoomLook;
  banner: { text: string; action?: string; onAction?: () => void; onDecline?: () => void } | null;
  ownerless: boolean;
  onOwnRoom?: () => void;
  onGiveUpRole?: () => void;
  onLeave: () => void;
  /** Present only for people who may edit the room. */
  onManage?: () => void;
  /** Present only for people who may edit the room. */
  onRename?: (title: string) => void;
  onInvite?: () => void;
  bring?: Bring;
  guest?: boolean;
  invitePanel: ReactNode;
  onNotify: (text: string) => void;
  onRosterMutated: () => void;
  renderChat: (chat: ChatSlotProps) => ReactNode;
}

function useFullScreen() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  return { on, toggle: () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {}) };
}

export function RoomStage(props: RoomStageProps) {
  const { title, about, viewer, participants, now, roomSlug, pomodoro, round, todo, look, banner, onLeave, onManage, onNotify, renderChat } = props;
  const { isOpen, close, toggle, pull, tidy, places } = usePanels();
  useJoins(places);
  const { quiet, wanted, want } = useQuiet();
  // The scene says which colours the tiles have.
  const tone = getBackground(look.scene).tone ?? 'dusk';
  // Only the scene: everything else steps aside until it is touched again.
  const [bare, setBare] = useState(false);
  useEffect(() => {
    if (!bare) return;
    const back = (event: KeyboardEvent) => { if (event.key === 'Escape' || event.key === 'Tab') setBare(false); };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [bare]);
  const fullScreen = useFullScreen();
  const closer = (id: RoomPanelId) => () => close(id);

  // Unread dot. History from before you came in is not news.
  const [enteredAt] = useState(() => new Date().toISOString());
  const [latestMessage, setLatestMessage] = useState<string | null>(null);
  const [seenMessage, setSeenMessage] = useState<string | null>(null);
  const chatOpen = isOpen('chat');
  if (chatOpen && seenMessage !== latestMessage) setSeenMessage(latestMessage);
  const hasUnread = !chatOpen && latestMessage !== seenMessage;
  const [said, setSaid] = useState<{ author: string; text: string; id: string } | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 7000 + said.text.length * 40);
    return () => clearTimeout(timer);
  }, [said]);
  const handleLatestMessage = useCallback((id: string, sentAt: string, mine: boolean, words?: { author: string; text: string }) => {
    setLatestMessage(id);
    if (mine || sentAt < enteredAt) setSeenMessage(id);
    if (words && sentAt >= enteredAt) setSaid({ ...words, id });
  }, [enteredAt]);

  // The players stay mounted once opened, otherwise closing the panel would stop the music.
  const [heard, setHeard] = useState({ music: false, video: false });
  if (isOpen('music') && !heard.music) setHeard({ ...heard, music: true });
  if ((isOpen('video') || look.musicOn) && !heard.video) setHeard({ ...heard, video: true });

  /** Dropped on the timer: that is what I am on now, and an idle clock of my own starts. */
  const work = (id: string) => {
    if (todo.focused?.id !== id) todo.focus(id);
    if (pomodoro.state.status === 'idle' && pomodoro.state.phase === 'focus' && !round.forAll) round.toggle();
  };

  // A panel can be pulled out of its button and put down anywhere.
  const pullOut = (event: React.PointerEvent, id: RoomPanelId) => {
    if (event.button || event.pointerType === 'touch' || onPhone()) return;
    const { clientY, pointerId } = event;
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      if (clientY - next.clientY < 22) return;
      stop();
      pull({ id, x: next.clientX, y: next.clientY, pointerId });
    };
    const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  const dockButton = ({ id, label, Icon, more, starts }: (typeof DOCK)[number]) => (
    <button key={id} type="button" aria-pressed={isOpen(id)} data-more={more || undefined} data-starts={starts || undefined} data-dock-for={id} onPointerDown={(event) => pullOut(event, id)} onClick={() => toggle(id)}>
      <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
      <span>{label}</span>
      {id === 'people' && <b aria-label={`${participants.length} here`}>{participants.length}</b>}
      {id === 'chat' && hasUnread && <i role="img" aria-label="new messages" />}
    </button>
  );

  return (
    <PanelPlacesContext value={places}>
    <section
      className={styles.room} aria-label={`${title} study room`} data-wall data-carry-root data-bare={bare || undefined} data-tone={tone} data-quiet={quiet || undefined}
      onClick={(event) => { if (event.target === event.currentTarget && (bare || onPhone())) setBare(!bare); }}
      onDoubleClick={(event) => { if (event.target === event.currentTarget && !onPhone()) setBare(true); }}
    >
      <RoomBackground backgroundId={look.scene} onImageError={() => onNotify('That scene could not be loaded.')} onStep={look.setScene} />

      <header className={styles.top}>
        <div className={styles.name}>
          <RoomName title={title} onRename={props.onRename} />
        </div>
        <button type="button" className={styles.leave} onClick={onLeave}><LogOut size={16} strokeWidth={1.9} aria-hidden="true" />Leave</button>
      </header>

      {banner && (
        <aside className={styles.banner} role="status">
          <span>{banner.text}</span>
          {banner.action && <button type="button" onClick={banner.onAction}>{banner.action}</button>}
          {banner.onDecline && <button type="button" onClick={banner.onDecline}>No, thanks</button>}
        </aside>
      )}

      {isOpen('clock') && <div className={styles.clock}><RoomClock onClose={closer('clock')} /></div>}

      <div className={styles.left}>
        {isOpen('progress') && <ProgressWidget progress={props.progress} returnTo={`/studyroom/${roomSlug}`} onClose={closer('progress')} />}
        {isOpen('people') && (
          <PeopleWidget
            participants={participants} viewer={viewer} now={now} roomSlug={roomSlug} roomRevision={props.roomRevision} onClose={closer('people')} onInvite={props.onInvite}
            invitePanel={props.invitePanel} onNotify={onNotify} onRosterMutated={props.onRosterMutated} bring={props.bring} guest={props.guest} ownerless={props.ownerless} onOwnRoom={props.onOwnRoom} onGiveUpRole={props.onGiveUpRole}
          />
        )}
        {/* Chat stays mounted so a draft and the live message list survive closing it. */}
        {renderChat({ open: chatOpen, onClose: closer('chat'), onLatestMessage: handleLatestMessage })}
      </div>

      <div className={styles.right}>
        <TimerWidget pomodoro={pomodoro} round={round} task={todo.focused?.title} today={props.todayRounds} open={isOpen('timer')} onClose={closer('timer')} />
        <TodoWidget todo={todo} onWork={work} shared={props.sharedTask} open={isOpen('todo')} onClose={closer('todo')} />
        {isOpen('calendar') && <CalendarWidget onClose={closer('calendar')} onWork={work} workable={(id) => todo.list.some((task) => task.id === id)} />}
        {isOpen('scene') && (
          <Widget id="scene" title="Scene" onClose={closer('scene')} wide>
            <ScenePanel backgroundId={look.scene} onSelect={look.setScene} />
            <ForEveryone look={look} />
          </Widget>
        )}
        {heard.music && <MusicWidget look={look} open={isOpen('music')} onClose={closer('music')} />}
        {heard.video && <VideoWidget look={look} open={isOpen('video')} onClose={closer('video')} />}
        {isOpen('more') && (
          <Widget id="more" title={title} onClose={closer('more')}>
            <nav className={styles.more} aria-label="More panels">
              {DOCK.filter(({ more }) => more).map(({ id, label, Icon }) => (
                <button key={id} type="button" onClick={() => toggle(id)}><Icon size={20} strokeWidth={1.7} aria-hidden="true" />{label}</button>
              ))}
            </nav>
            <p className={styles.about}>{about.line}{about.runBy && `. Run by ${about.runBy}`}{about.seats && `, ${participants.length} of ${about.seats} seats taken`}.</p>
            {about.rules && <p className={styles.about}><strong>House rules</strong>{about.rules}</p>}
            <div className={ui.rows}>
              <button type="button" className={`${ui.row} ${styles.wide}`} onClick={() => toggle('clock')}>
                <Clock3 size={18} strokeWidth={1.7} aria-hidden="true" /><span className={ui.rowMain}>{isOpen('clock') ? 'Hide the clock' : 'Show the clock'}</span>
              </button>
              <button type="button" className={ui.row} onClick={() => { close('more'); setBare(true); }}>
                <Eye size={18} strokeWidth={1.7} aria-hidden="true" /><span className={ui.rowMain}>Only the scene</span>
              </button>
              <label className={ui.row}>
                <MoonStar size={18} strokeWidth={1.7} aria-hidden="true" /><span className={ui.rowMain}>Dim when I’m working</span>
                <input type="checkbox" className={ui.switch} checked={wanted} onChange={(event) => want(event.target.checked)} />
              </label>
              {tidy && (
                <button type="button" className={`${ui.row} ${styles.wide}`} onClick={tidy}>
                  <LayoutDashboard size={18} strokeWidth={1.7} aria-hidden="true" /><span className={ui.rowMain}>Put the panels back</span>
                </button>
              )}
              {onManage && (
                <button type="button" className={ui.row} onClick={() => { close('more'); onManage(); }}>
                  <Settings2 size={18} strokeWidth={1.7} aria-hidden="true" /><span className={ui.rowMain}>Room settings</span>
                </button>
              )}
            </div>
          </Widget>
        )}
      </div>

      <Table
        people={participants} cards={!props.guest} round={round} said={chatOpen ? null : said}
        own={round.current && !round.following && pomodoro.state.status !== 'idle' ? { seconds: Math.ceil(pomodoro.state.remainingMs / 1000), running: pomodoro.state.status === 'running' } : null}
        mine={props.sharedTask && { title: todo.focused?.title ?? null, shown: props.sharedTask.on, onShow: props.sharedTask.onChange, onWrite: (title) => { todo.workOn(title); props.sharedTask!.onChange(true); } }}
        onPeople={() => { if (!isOpen('people')) toggle('people'); }} onTimer={() => { if (!isOpen('timer')) toggle('timer'); }} onChat={() => { if (!chatOpen) toggle('chat'); }}
      />

      <nav className={styles.dock} aria-label="Room tools" data-dock>
        <PlayButton look={look} />
        {DOCK.map(dockButton)}
        <button type="button" className={styles.small} data-more data-starts onClick={fullScreen.toggle} aria-label={fullScreen.on ? 'Leave full screen' : 'Full screen'} title={fullScreen.on ? 'Leave full screen' : 'Full screen'}>
          {fullScreen.on ? <Minimize size={18} strokeWidth={1.8} aria-hidden="true" /> : <Maximize size={18} strokeWidth={1.8} aria-hidden="true" />}
        </button>
        <button type="button" className={styles.small} data-dock-for="more" aria-pressed={isOpen('more')} onClick={() => toggle('more')} aria-label="More" title="More"><Ellipsis size={20} strokeWidth={1.8} aria-hidden="true" /></button>
      </nav>
      <CarryTray />
    </section>
    </PanelPlacesContext>
  );
}
