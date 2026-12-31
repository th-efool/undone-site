'use client';

import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { play, SPRING, still } from '@undone/notes-board/feel';
import { buzz, rubber, swallowClick } from '@/src/client/feel/still';
import { OPEN_ROOMS, roundAt, type OpenRoom, type OpenRoomNow, type Round } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { getBackground, sceneNow } from '../data/backgroundCatalog';
import { filterOpenRooms, formatPullOffset, type RhythmFilter } from '../utils/lobbyFilter';
import { noDrag } from '../utils/tug';
import { ParticipantAvatar } from './ParticipantAvatar';
import styles from './Rounds.module.css';

const MINUTE = 60_000;
/** Looked at before now, and how far ahead somebody can pull the lanes. */
const [BEFORE, AHEAD] = [60, 300];
const MAX_STEP_MINUTES = 180;
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const never = () => () => {};

/** The focus rounds of a room around now. What lies between two of them is a break. */
export function roundsOf(room: OpenRoom, now: number): Round[] {
  const rounds: Round[] = [];
  for (let at = now - BEFORE * MINUTE; at < now + AHEAD * MINUTE;) {
    const round = roundAt(room, at);
    if (round.phase === 'focus') rounds.push(round);
    at = round.endsAt;
  }
  return rounds;
}

/** The room whose next round begins first. */
export function nextStart(now: number): { room: OpenRoom; at: number } {
  return OPEN_ROOMS.map((room) => ({ room, at: roundsOf(room, now).find(({ startedAt }) => startedAt > now)!.startedAt })).reduce((first, one) => (one.at < first.at ? one : first));
}

/** Every always-open room with its view and whoever is in, and its time running into it from the right: a block is a round, a gap is a break. */
export function Rounds({
  rooms,
  now,
  filter = 'all',
  onResetFilter,
}: {
  rooms: OpenRoomNow[];
  now: number;
  filter?: RhythmFilter;
  onResetFilter?: () => void;
}) {
  const board = useRef<HTMLElement>(null);
  // The server does not know which time zone to write.
  const here = useSyncExternalStore(never, () => true, () => false);
  const minute = Math.floor(now / MINUTE);
  const visibleRooms = useMemo(() => filterOpenRooms(OPEN_ROOMS, rooms, filter), [rooms, filter]);
  const lanes = useMemo(() => visibleRooms.map((room) => ({ room, rounds: roundsOf(room, minute * MINUTE) })), [visibleRooms, minute]);
  const [stepMinutes, setStepMinutes] = useState(0);
  const [dragMinutes, setDragMinutes] = useState<number | null>(null);
  const activeMinutes = dragMinutes ?? stepMinutes;
  const at = (time: number) => ({ left: `calc(${((time - now) / MINUTE).toFixed(2)} * var(--minute))` });
  const quarter = 15 * MINUTE;
  const times = Array.from({ length: AHEAD / 15 }, (_, index) => (Math.floor(now / quarter) + 1 + index) * quarter);
  const first = nextStart(now);

  const pxPerMinute = () => {
    const el = board.current;
    if (!el) return 6;
    const [one, two] = el.querySelectorAll<HTMLElement>('[data-time]');
    return one && two && two.offsetLeft > one.offsetLeft ? (two.offsetLeft - one.offsetLeft) / 15 : 6;
  };

  const applyStepOffset = (nextMinutes: number) => {
    const clamped = Math.max(0, Math.min(MAX_STEP_MINUTES, nextMinutes));
    setStepMinutes(clamped);
    const el = board.current;
    if (!el) return;
    if (clamped === 0) {
      el.removeAttribute('data-pulled');
      el.style.removeProperty('--pull');
      return;
    }
    el.setAttribute('data-pulled', '');
    el.style.setProperty('--pull', `${-(clamped * pxPerMinute())}px`);
  };

  /** Pulled aside, the lanes show what comes later. Let go, it is now again. */
  const pull = (event: React.PointerEvent) => {
    const el = board.current;
    if (event.button || !el) return;
    if ((event.target as HTMLElement | null)?.closest('button')) return;
    // Leave outer 20px edges for browser swipe-back on touch devices.
    if (event.pointerType !== 'mouse' && (event.clientX <= 20 || event.clientX >= window.innerWidth - 20)) return;
    const { pointerId, clientX, clientY } = event;
    const ppm = pxPerMinute();
    const most = AHEAD * 0.55 * ppm;
    const baseOffset = stepMinutes > 0 ? -(stepMinutes * ppm) : 0;
    let [on, x, lastStepTick] = [false, 0, Math.floor(stepMinutes / 30)];
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const by = next.clientX - clientX;
      if (!on) {
        if (Math.abs(by) < 8) { if (Math.abs(next.clientY - clientY) > 10) stop(); return; }
        on = true;
        el.setAttribute('data-pulled', '');
      }
      const raw = baseOffset + by;
      x = raw > 0 ? rubber(raw, 60) : Math.max(-most, raw);
      el.style.setProperty('--pull', `${x}px`);
      const mins = x < 0 ? Math.round(-x / ppm) : 0;
      setDragMinutes(mins);
      const tick = Math.floor(mins / 30);
      if (next.pointerType !== 'mouse' && tick !== lastStepTick) {
        lastStepTick = tick;
        buzz(6);
      }
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      stop();
      if (!on) return;
      swallowClick();
      setDragMinutes(null);
      setStepMinutes(0);
      el.removeAttribute('data-pulled');
      el.style.removeProperty('--pull');
      if (!still()) el.querySelectorAll<HTMLElement>('[data-slides]').forEach((lane) => play(lane, [{ translate: `${x}px 0` }, { translate: '0 0' }], 520, SPRING));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const onScaleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      applyStepOffset(stepMinutes + 30);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      applyStepOffset(stepMinutes - 30);
    } else if (event.key === 'Escape' && stepMinutes > 0) {
      event.preventDefault();
      applyStepOffset(0);
    }
  };

  return (
    <>
      <div className={styles.topRow}>
        <p className={styles.next} suppressHydrationWarning>
          {here && <>Starting next: <Link href={`/studyroom/${first.room.slug}`} prefetch={false}>{first.room.title}, {clock(first.at)}</Link></>}
        </p>
        <div className={styles.timeControls} role="group" aria-label="Timeline look-ahead" onKeyDown={onScaleKeyDown}>
          <button
            type="button"
            className={styles.stepBtn}
            onClick={() => applyStepOffset(stepMinutes - 30)}
            disabled={stepMinutes <= 0}
            aria-label="Step back 30 minutes"
          >
            <ChevronLeft size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.nowBtn}
            onClick={() => applyStepOffset(0)}
            disabled={stepMinutes === 0}
            aria-label="Return timeline to now"
          >
            <RotateCcw size={13} strokeWidth={2.2} aria-hidden="true" />
            <span>{stepMinutes > 0 ? formatPullOffset(stepMinutes, now) : 'Now'}</span>
          </button>
          <button
            type="button"
            className={styles.stepBtn}
            onClick={() => applyStepOffset(stepMinutes + 30)}
            disabled={stepMinutes >= MAX_STEP_MINUTES}
            aria-label="Look ahead 30 minutes"
          >
            <ChevronRight size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </div>
      <section aria-label="Always open" ref={board} className={styles.board} onPointerDown={pull} onDragStart={noDrag}>
        <div className={styles.scale} aria-hidden="true">
          <div className={styles.track}>
            <div data-slides>
              <b>Now</b>
              {here && times.map((time) => <span key={time} data-time data-close={time - now < 6 * MINUTE || undefined} style={at(time)}>{clock(time)}</span>)}
            </div>
            {activeMinutes > 0 && (
              <span className={styles.peekPill}>{formatPullOffset(activeMinutes, now)}</span>
            )}
          </div>
        </div>
        {lanes.length === 0 ? (
          <div className={styles.emptyFilter}>
            <p>No always-open rooms have people in them right now.</p>
            {onResetFilter && (
              <button type="button" className={styles.resetFilter} onClick={onResetFilter}>
                Show all rooms
              </button>
            )}
          </div>
        ) : lanes.map(({ room, rounds }) => {
          const round = roundAt(room, now);
          const left = Math.max(1, Math.ceil((round.endsAt - now) / MINUTE));
          const people = rooms.find(({ slug }) => slug === room.slug);
          const inside = people?.here ?? 0;
          const view = here ? getBackground(sceneNow(room.place, new Date(now).getHours())) : null;
          return (
            <Link key={room.slug} href={`/studyroom/${room.slug}`} prefetch={false} className={styles.lane} data-place={room.place} data-phase={round.phase} data-testid={`open-room-${room.slug}`}>
              <span className={styles.name} data-tone={view?.tone} style={view ? { '--sky': view.gradient } as React.CSSProperties : undefined} data-testid={`room-view-${room.slug}`}>
                {view?.image && <Image src={view.image} alt="" fill unoptimized sizes="300px" />}
                <strong>{room.title}<ArrowRight size={17} strokeWidth={2.5} aria-hidden="true" /></strong>
                <span suppressHydrationWarning>{round.phase === 'focus' ? `Break in ${left} min` : `Starts again in ${left} min`}</span>
                <small>{room.focusMinutes} min on, {room.breakMinutes} off</small>
              </span>
              <span className={styles.people}>
                {inside > 0 && <><span aria-hidden="true">{people!.faces.slice(0, 3).map((one) => <ParticipantAvatar key={one.id} name={one.name} src={one.image} size={36} />)}</span><em>{inside} here</em></>}
              </span>
              <span className={styles.track}>
                <span data-slides aria-hidden="true">
                  {here && rounds.map(({ startedAt, endsAt }) => (
                    <i key={startedAt} data-now={(startedAt <= now && endsAt > now) || undefined} style={{ ...at(startedAt), width: `calc(${(endsAt - startedAt) / MINUTE} * var(--minute))` }}>{startedAt > now && clock(startedAt)}</i>
                  ))}
                </span>
              </span>
            </Link>
          );
        })}
      </section>
    </>
  );
}
