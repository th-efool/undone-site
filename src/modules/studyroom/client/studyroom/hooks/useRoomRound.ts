'use client';

import { useEffect, useState } from 'react';
import { roundAt, type OpenRoom, type Round } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import type { PomodoroPhase } from '../types';
import type { UsePomodoroReturn } from './usePomodoro';
import type { UseRoomSprintReturn } from './useRoomSprint';
import { useNow } from './useNow';

export interface RoomRoundReturn {
  /** The round everybody in the room shares, if there is one. */
  current: Round | null;
  now: number;
  /** My clock shows the room's round. */
  following: boolean;
  /** I may start, pause and end it for everyone. */
  canRun: boolean;
  forAll: boolean;
  setForAll: (forAll: boolean) => void;
  join: () => void;
  /** Goes on at my own pace, with the clock as it stands. */
  leave: () => void;
  toggle: () => void;
  skip: () => void;
  reset: () => void;
  selectPhase: (phase: PomodoroPhase) => void;
}

/**
 * Keeps the personal clock in step with the room. An always-open room has a round worked out from the time of day; in somebody's own
 * room it is the one that an owner, moderator or host started. Touching the clock takes a person out of the room's round, never the others.
 */
export function useRoomRound(pomodoro: UsePomodoroReturn, sprint: UseRoomSprintReturn, openRoom: OpenRoom | null, inside: boolean, startsAt?: string): RoomRoundReturn {
  const now = useNow(1000);
  const [following, setFollowing] = useState(true);
  const [forAll, setForAll] = useState(false);

  const shared = sprint.sprint;
  const live = !openRoom && (shared?.status === 'ACTIVE' || shared?.status === 'PAUSED') ? shared : null;
  const paused = live?.status === 'PAUSED';
  const endsAt = live && (live.deadline ? Date.parse(live.deadline) : now + sprint.remainingSeconds * 1000);
  const current: Round | null = openRoom ? roundAt(openRoom, now) : live && endsAt && endsAt > now ? { phase: 'focus', startedAt: endsAt - live.targetDurationSeconds * 1000, endsAt } : null;

  const key = !inside || !following || !current ? null : paused ? 'paused' : `${current.phase}:${current.endsAt}`;
  const { follow, pause } = pomodoro;
  useEffect(() => {
    if (key === 'paused') pause(live?.pausedAt ? Date.parse(live.pausedAt) : undefined);
    else if (key && current) follow(current);
    // `key` says when the round itself changed; `current` is a new object every second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, follow, pause]);

  // The timer of an event starts by itself, never before its time.
  const canRun = sprint.canControl && !openRoom && !(startsAt && Date.parse(startsAt) > now);
  const runsIt = canRun && following && Boolean(live);
  const mine = (action: () => void) => () => { setFollowing(false); action(); };

  return {
    current, now, following: following && Boolean(current), canRun, forAll, setForAll,
    join: () => setFollowing(true),
    leave: () => setFollowing(false),
    toggle: () => {
      const { status, phase, settings } = pomodoro.state;
      if (runsIt) return void (paused ? sprint.resumeSprint() : sprint.pauseSprint());
      if (status === 'idle' && forAll && canRun && phase === 'focus') { setFollowing(true); return void sprint.startSprint(settings.focusMinutes); }
      mine(status === 'running' ? () => pomodoro.pause() : status === 'paused' ? pomodoro.resume : pomodoro.start)();
    },
    skip: mine(pomodoro.skip),
    reset: () => { if (runsIt) void sprint.stopSprint(); else setFollowing(false); pomodoro.reset(); },
    selectPhase: (phase) => mine(() => pomodoro.selectPhase(phase))(),
  };
}
