'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Check, PencilLine, Plus, Timer, Users } from 'lucide-react';
import { play, SPRING } from '@undone/notes-board/feel';
import { hop } from '@/src/client/feel/bursts';
import { usePickUp } from '@/src/client/feel/usePickUp';
import { PersonCard } from '@/src/modules/social/shared/people-ui/PersonCard';
import { ParticipantAvatar } from '../../components/ParticipantAvatar';
import type { RoomRoundReturn } from '../../hooks/useRoomRound';
import type { RoomParticipantView } from '../../types';
import { formatClock } from '../../utils/formatTime';
import styles from './Table.module.css';

/** Faces in the pile at the end; the rest is a number. */
const PILE = 7;
/** A seat with a task that can be read, one without, the round and me, and the pile. */
const [WITH, WITHOUT, FIRST, LAST] = [212, 96, 390, 190];
/** How far my seat has to be carried before it counts as moving away from the table. */
const APART = 54;

export interface TableProps {
  people: RoomParticipantView[];
  cards?: boolean;
  round: RoomRoundReturn;
  /** My own clock, while it is not the room's. */
  own: { seconds: number; running: boolean } | null;
  /** The newest thing somebody said, while the chat is closed. */
  said: { author: string; text: string } | null;
  /** What I am on, whether or not the room sees it. Absent for guests. */
  mine?: { title: string | null; shown: boolean; onShow: (on: boolean) => void; onWrite: (title: string) => void };
  onPeople: () => void;
  onTimer: () => void;
  onChat: () => void;
}

/** One line on top of the dock: the room's round and whoever is in it. A task has a pencil in front of it, words somebody says are in a bubble. */
export function Table({ people, cards, round, own, said, mine, onPeople, onTimer, onChat }: TableProps) {
  const box = useRef<HTMLDivElement>(null);
  const known = useRef<Set<string> | null>(null);
  const [writing, setWriting] = useState(false);
  const pick = usePickUp();
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const room = box.current?.parentElement;
    if (!room || typeof ResizeObserver === 'undefined') return;
    // A phone pushes the line along, so everybody has a seat of their own there.
    const observer = new ResizeObserver(() => setWidth(matchMedia('(max-width: 768px)').matches ? 0 : room.clientWidth - 40));
    observer.observe(room);
    return () => observer.disconnect();
  }, []);
  const ids = people.map(({ userId }) => userId).join();
  useEffect(() => {
    const before = known.current;
    known.current = new Set(ids.split(','));
    if (!before) return;
    box.current?.querySelectorAll<HTMLElement>('[data-seat]').forEach((seat) => {
      if (before.has(seat.dataset.seat!)) return;
      play(seat, [{ translate: '0 -64px', opacity: 0 }, { translate: '0 0', opacity: 1, scale: '1.08 0.86', offset: 0.6 }, { translate: '0 -5px', scale: '1', offset: 0.8 }, { translate: '0 0', scale: '1' }], 560, SPRING);
    });
  }, [ids]);

  // On a phone the one who speaks may sit further along.
  useEffect(() => {
    const line = box.current;
    if (!said || !line || line.scrollWidth <= line.clientWidth) return;
    const speaker = [...line.querySelectorAll<HTMLElement>('[data-seat]')].find((one) => one.dataset.seat === said.author);
    if (speaker) line.scrollTo({ left: speaker.offsetLeft - 24, behavior: 'smooth' });
  }, [said]);

  const apart = Boolean(round.current) && !round.following;
  /** Carrying my own face off the table is going at my own pace, carrying it back is joining. */
  const carry = (event: React.PointerEvent<HTMLElement>) => {
    pick(event);
    if (!round.current) return;
    const { clientX, clientY, pointerId } = event;
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (next.type !== 'pointerup' || Math.hypot(next.clientX - clientX, next.clientY - clientY) < APART) return;
      if (apart) round.join(); else round.leave();
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const me = people.find(({ isCurrentUser }) => isCurrentUser);
  const others = people.filter(({ isCurrentUser }) => !isCurrentUser);
  const takes = ({ publicGoal }: RoomParticipantView) => (publicGoal?.trim() ? WITH : WITHOUT);
  const fits = !width || others.reduce((sum, one) => sum + takes(one), FIRST) <= width;
  // In a full room a task that nobody can read is no use: as many as fit get a proper seat, the ones with a task first, and the others sit together at the end.
  let left = width - FIRST - LAST;
  const shown = fits ? others : [...others.filter(({ publicGoal }) => publicGoal?.trim()), ...others.filter(({ publicGoal }) => !publicGoal?.trim())].filter((one) => (left -= takes(one)) >= 0);
  const pile = others.filter((one) => !shown.includes(one));
  const speaker = pile.findIndex(({ userId }) => userId === said?.author);
  // The one who speaks is never only a number.
  if (speaker >= PILE) pile.unshift(...pile.splice(speaker, 1));
  const minutes = round.current ? Math.max(1, Math.ceil((round.current.endsAt - round.now) / 60_000)) : 0;

  const faceOf = (one: RoomParticipantView) => {
    const isMe = one.isCurrentUser;
    const face = <ParticipantAvatar name={one.displayName} src={one.avatarUrl} size={28} />;
    return (
      <span key={one.userId} className={styles.face} data-face={one.userId} aria-hidden="true" title={isMe && round.current ? (apart ? 'Carry yourself back to join the round' : 'Carry yourself off to go at your own pace') : undefined} onDragStart={(event) => event.preventDefault()} onPointerDown={isMe ? carry : pick} onClick={(event) => { hop(event.currentTarget); onPeople(); }}>
        {cards && !isMe ? <PersonCard person={{ id: one.userId, name: one.displayName, username: null }}>{face}</PersonCard> : face}
      </span>
    );
  };
  const words = (one: RoomParticipantView) => said?.author === one.userId && <button type="button" className={styles.said} onClick={onChat}>{said.text}</button>;

  const seat = (one: RoomParticipantView) => {
    const isMe = one.isCurrentUser;
    const goal = isMe ? (mine?.shown ? mine.title : null) : one.publicGoal?.trim();
    return (
      <div key={one.userId} className={styles.seat} data-seat={one.userId} data-me={isMe || undefined} data-apart={(isMe && apart) || undefined}>
        {faceOf(one)}
        <span className={styles.name}>{isMe ? 'You' : one.displayName.split(' ')[0]}</span>
        {isMe && own && <button type="button" className={styles.own} onClick={onTimer} aria-label="Your own timer"><Timer size={13} strokeWidth={2.2} aria-hidden="true" />{formatClock(own.seconds)}</button>}
        {goal && !(isMe && mine) && <span className={styles.task} title={goal}><PencilLine size={13} strokeWidth={2.2} aria-hidden="true" /><span>{goal}</span></span>}
        {isMe && mine && (writing ? (
          <form className={styles.write} onSubmit={(event) => { event.preventDefault(); const text = String(new FormData(event.currentTarget).get('task')).trim(); setWriting(false); if (text) mine.onWrite(text); }}>
            <PencilLine size={13} strokeWidth={2.2} aria-hidden="true" />
            <input name="task" data-bare-input autoFocus autoComplete="off" enterKeyHint="done" maxLength={80} placeholder="Everyone here will see it" aria-label="What are you working on? Everyone here will see it" onBlur={() => setWriting(false)} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setWriting(false); } }} />
          </form>
        ) : (
          <button type="button" className={styles.task} data-hidden={(mine.title && !mine.shown) || undefined} title={mine.title ? (mine.shown ? 'Everyone here sees this. Press to hide it.' : 'Only you see this. Press to show it to the room.') : undefined} onClick={() => { if (mine.title) mine.onShow(!mine.shown); else setWriting(true); }}>
            {mine.title ? <PencilLine size={13} strokeWidth={2.2} aria-hidden="true" /> : <Plus size={13} strokeWidth={2.4} aria-hidden="true" />}<span>{mine.title ?? 'Add your task'}</span>{mine.title && !mine.shown && <small>Show</small>}
          </button>
        ))}
        {words(one)}
      </div>
    );
  };

  return (
    <div ref={box} className={styles.table} data-table data-break={(round.following && round.current?.phase === 'break') || undefined} role="group" aria-label="Around the table">
      {round.current && (
        <button type="button" className={styles.round} data-phase={round.current.phase} onClick={apart ? round.join : onTimer} aria-label={apart ? 'Join the room’s round' : undefined}>
          {apart ? <Users size={15} strokeWidth={2.2} aria-hidden="true" /> : round.current.phase === 'break' ? <Check size={15} strokeWidth={2.6} aria-hidden="true" /> : <Timer size={15} strokeWidth={2.2} aria-hidden="true" />}
          <b>{minutes} min</b><span>{apart ? 'Join' : round.current.phase === 'break' ? 'of break' : 'to break'}</span>
        </button>
      )}
      {me && !apart && seat(me)}
      {shown.map(seat)}
      {pile.length > 0 && (
        <div className={styles.pile} data-pile>
          {pile.slice(0, PILE).map((one) => <span key={one.userId} data-seat={one.userId}>{faceOf(one)}{words(one)}</span>)}
          <button type="button" onClick={onPeople} aria-label={`${pile.length} more people`}>{pile.length > PILE ? `+${pile.length - PILE}` : <ChevronRight size={16} strokeWidth={2.2} aria-hidden="true" />}</button>
        </div>
      )}
      {me && apart && seat(me)}
    </div>
  );
}
