import { describe, expect, it } from 'vitest';
import { generateFeed, type FeedEngineInput } from '@/src/modules/feed-home/shared/feed';
import { MOMENTS, OPEN, PIECES, places, type Moment, type Piece } from '../pieces';

/** The twelve qualities, in the engine's own order. */
const qualities = (p: Piece) => [p.hard, 0.3, p.eyes, 0.45, p.leans, p.odd, (p.hard + p.odd) / 2, p.minutes <= 5 ? 0.75 : 0.45, p.hard * 0.9, 0.35, p.odd * 0.9, p.lively];

function ask(moment: Moment, channel: string, done: number[]): number[] {
  const input: FeedEngineInput = {
    allChunks: PIECES.map((piece, index) => ({
      chunkId: String(index), chunkTitle: piece.title, chunkOrder: index, chunkDuration: `${piece.minutes}m`, startSeconds: 0, endSeconds: piece.minutes * 60,
      lessonId: piece.from, lessonTitle: piece.from, lessonThumbnail: '', lessonOrder: 1, lessonType: 'video', seasonId: 's', seasonTitle: '', seasonOrder: 1,
      cohortId: 'c', cohortTitle: 'Space', cohortCoverImage: '', cohortProvider: '', isStrictlyLinear: false, chunkVector: qualities(piece),
    })),
    chunkProgress: Object.fromEntries(done.map((index) => [index, { chunkId: String(index), lessonId: '', cohortId: 'c', status: 'completed', watchedSeconds: 1, totalSeconds: 1 }])),
    cohortStates: [], currentTime: new Date('2026-01-05T12:00:00'), localHour: moment.hour, localDayOfWeek: 1, dailyGoalMinutes: 20, completedTodayMinutes: 0, feedSize: 20, activeChannel: channel,
  };
  return generateFeed(input).items.map((item) => Number(item.chunkId));
}

describe('the pieces around her', () => {
  it.each(MOMENTS)('stand where the real feed engine puts them: $name', (moment) => {
    expect([ask(moment, 'default', []), ask(moment, moment.channel, []), ask(moment, moment.channel, moment.done)]).toEqual(moment.orders);
  });

  it('gives every piece its own seat at every step, and opens one', () => {
    for (const moment of MOMENTS) {
      for (let step = 0; step <= OPEN; step++) {
        const seats = places(moment, step);
        expect(new Set(PIECES.map((_, index) => `${seats[index].ring}:${seats[index].angle}`)).size).toBe(PIECES.length);
        expect(seats.filter(({ ring }) => ring === 0)).toHaveLength(step === OPEN ? 1 : 0);
      }
    }
  });
});
