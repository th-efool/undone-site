/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HomeProgress } from '../../../models';
import { getMilestone } from '../MilestoneBoard';
import { ProgressHero, hillPath } from '../ProgressHero';

vi.mock('next/image', () => ({ default: () => <span /> }));
afterEach(cleanup);

const progress: HomeProgress = { seconds: 0, days: 0, lessons: 0, pieces: 0, startedAt: null, lastLearnedAt: null, now: '2026-12-10T10:00:00Z', hill: [], journeys: [] };

describe('ProgressHero', () => {
  it('shows time and days once there is enough of it', () => {
    render(<ProgressHero hasCohorts progress={{ ...progress, seconds: 4020, days: 9, pieces: 22, lessons: 4, startedAt: '2026-11-25T10:00:00Z', hill: [0.2, 1] }} />);
    expect(screen.getByText('1h 7m')).toBeTruthy();
    expect(screen.getByText('learned in small pockets, on 9 different days')).toBeTruthy();
    expect(screen.getByText('25 November')).toBeTruthy();
    expect(screen.getByText('3 more and you’re at 25.')).toBeTruthy();
  });

  it('counts lessons instead of a few minutes for someone new', () => {
    render(<ProgressHero hasCohorts progress={{ ...progress, seconds: 90, days: 1, pieces: 2, lessons: 1, hill: [1] }} />);
    expect(screen.getByText('1 lesson')).toBeTruthy();
    expect(screen.getByText('3 more and you’re at 5.')).toBeTruthy();
  });

  it('gives someone with nothing finished a way in', () => {
    const { rerender } = render(<ProgressHero hasCohorts progress={progress} />);
    expect(screen.getByRole('link', { name: 'Open your feed' }).getAttribute('href')).toBe('/play');
    rerender(<ProgressHero hasCohorts={false} progress={progress} />);
    expect(screen.getByRole('link', { name: 'Find something to learn' }).getAttribute('href')).toBe('/explore');
  });

  it('steps through milestones, starting a fresh board every 25', () => {
    expect(getMilestone(5)).toEqual({ target: 5, dots: 5, filled: 5, left: 0 });
    expect(getMilestone(11)).toEqual({ target: 25, dots: 25, filled: 11, left: 14 });
    expect(getMilestone(130)).toEqual({ target: 150, dots: 25, filled: 5, left: 20 });
  });

  it('draws a hill that only rises to the tip', () => {
    const rising = hillPath([0.1, 0.1, 0.12, 0.8, 1], 770, 196, 372).split(' C830')[0];
    const [start, ...curves] = rising.slice(1).split(' C').map((part) => part.split(/[ ,]/).map(Number));
    let y = start[1];
    for (const [, c1, , c2, , end] of curves) {
      const from = y;
      for (let t = 0.05; t <= 1.001; t += 0.05) {
        const next = (1 - t) ** 3 * from + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * end;
        expect(next).toBeLessThanOrEqual(y + 0.01);
        y = next;
      }
    }
    expect(y).toBeCloseTo(196);
  });
});
