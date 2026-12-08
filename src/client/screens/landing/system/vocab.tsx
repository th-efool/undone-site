'use client';

import React from 'react';
import clsx from 'clsx';
import { Compass, Headphones, Moon, Timer, type LucideIcon } from 'lucide-react';

/**
 * Shared visual vocabulary for the landing. Every scene tells the same story with the same props:
 * a long course bar (your saved video) is cut into slices, and each slice lands in a moment.
 * Reusing these exact icons, colours and minutes keeps scenes readable without copy.
 */
export type MomentId = 'go' | 'break' | 'tired' | 'curious';

export interface Moment {
  id: MomentId;
  Icon: LucideIcon;
  /** Two words max. Used as aria-label and as the only visible label where one is needed. */
  label: string;
  minutes: number;
}

export const MOMENTS: readonly Moment[] = [
  { id: 'go', Icon: Headphones, label: 'On the go', minutes: 8 },
  { id: 'break', Icon: Timer, label: '10-min break', minutes: 10 },
  { id: 'tired', Icon: Moon, label: 'Tired', minutes: 6 },
  { id: 'curious', Icon: Compass, label: 'Curious', minutes: 7 },
] as const;

export const MOMENT_BY_ID: Record<MomentId, Moment> = Object.fromEntries(
  MOMENTS.map((moment) => [moment.id, moment])
) as Record<MomentId, Moment>;

export interface MomentBadgeProps {
  moment: Moment;
  size?: 'sm' | 'md' | 'lg';
  /** Show "8m" next to the icon. */
  showMinutes?: boolean;
  active?: boolean;
  className?: string;
}

/** Round icon badge for a moment, tinted by `data-moment`. Decorative unless a label is shown elsewhere. */
export function MomentBadge({ moment, size = 'md', showMinutes = false, active = false, className }: MomentBadgeProps) {
  const { Icon } = moment;
  return (
    <span
      className={clsx('lx-moment', `lx-moment--${size}`, className)}
      data-moment={moment.id}
      data-active={active ? 'true' : 'false'}
      title={moment.label}
    >
      <span className="lx-moment__disc" aria-hidden="true">
        <Icon strokeWidth={2} />
      </span>
      {showMinutes ? <span className="lx-moment__min">{moment.minutes}m</span> : null}
    </span>
  );
}
