// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { buildProgress } from '@/src/modules/cohort/client/cohort/hooks/useCohortProgress';
import { LessonStatus, LessonType, SeasonStatus, type Cohort } from '@/src/modules/cohort/client/cohort/models';

import { CohortMobileContext } from '../cohortMobileContext';
import { QuestlineMobile } from '../QuestlineMobile';

const lesson = (id: string, title: string, status: LessonStatus) => ({
  id,
  title,
  status,
  type: LessonType.Video,
  duration: '6m',
  thumbnail: '/thumb.webp',
  totalChunks: 2,
  chunks: [1, 2].map((n) => ({ id: `${id}-m${n}`, title: `Idea ${n}`, duration: '3m' })),
});

const cohort = {
  id: 'c1',
  questline: {
    assignmentFeed: [],
    seasons: [
      {
        id: 's1',
        badge: 'Season 1',
        title: 'Season 1: Basics',
        status: SeasonStatus.InProgress,
        lessons: [lesson('a', 'Neurons', LessonStatus.InStream), lesson('b', 'Layers', LessonStatus.Ready)],
      },
      {
        id: 's2',
        badge: 'Season 2',
        title: 'Training',
        status: SeasonStatus.Locked,
        lessons: [lesson('c', 'Backprop', LessonStatus.Ready)],
      },
    ],
  },
} as unknown as Cohort;

function renderQuestline(isEnrolled: boolean) {
  const chunks = { b: ['b-m2'], c: ['c-m1', 'c-m2'] };
  const progress = isEnrolled ? buildProgress(cohort, { chunks, exact: true }) : undefined;
  render(
    <CohortMobileContext.Provider value={{ isEnrolled, progress }}>
      <QuestlineMobile cohort={cohort} />
    </CohortMobileContext.Provider>,
  );
}

afterEach(cleanup);

describe('QuestlineMobile', () => {
  it('shows saved progress on the path', () => {
    renderQuestline(true);

    expect(screen.getByText('1 of 2 done')).toBeTruthy();
    expect(screen.getByLabelText('Completed')).toBeTruthy();
    expect(screen.getByLabelText('Up next')).toBeTruthy();
    expect(screen.getByText(/Moment 2 of 2/)).toBeTruthy();
  });

  it('claims no progress for visitors', () => {
    renderQuestline(false);

    expect(screen.getByText('2 lessons')).toBeTruthy();
    expect(screen.queryByLabelText('Completed')).toBeNull();
    expect(screen.queryByLabelText('Up next')).toBeNull();
  });

  it('opens the moments of a lesson', () => {
    renderQuestline(true);
    fireEvent.click(screen.getAllByRole('button', { expanded: false })[0]);

    const moments = screen.getAllByRole('link', { name: /Moment \d Idea/ });
    expect(moments.map((link) => link.getAttribute('href'))).toEqual([
      '/play?cohort=c1&lessonId=a&chunk=a-m1',
      '/play?cohort=c1&lessonId=a&chunk=a-m2',
    ]);
  });

  it('locks the next season until the learner unlocks it', () => {
    renderQuestline(false);
    fireEvent.change(screen.getByLabelText('Choose season'), { target: { value: 's2' } });
    expect(screen.queryByRole('link', { name: 'Backprop' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(screen.getByRole('link', { name: 'Backprop' })).toBeTruthy();
  });
});
