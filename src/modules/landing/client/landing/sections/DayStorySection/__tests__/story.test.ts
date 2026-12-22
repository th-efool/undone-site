import { describe, expect, it } from 'vitest';
import { END, MINUTES_TODAY, PARTS, RESTS, SCENES, TURN, COURSE_MINUTES, frameAt, percentWatched, playedScenes } from '../story';

describe('the day story timeline', () => {
  it('adds up: the parts make 2h 14m and each clip is as long as its part', () => {
    expect(COURSE_MINUTES).toBe(134);
    for (const { clip } of SCENES) expect(PARTS[clip.part - 1]).toBe(clip.minutes);
    expect(MINUTES_TODAY).toBe(26);
    expect(percentWatched(0)).toBe(3);
    expect(percentWatched(4)).toBe(22);
  });

  it('plays the parts out of order', () => {
    const order = SCENES.slice(1).map((scene) => scene.clip.part);
    expect(order).not.toEqual([...order].sort((a, b) => a - b));
  });

  it('stands still on every scene and never runs backwards', () => {
    RESTS.forEach((rest, scene) => expect(frameAt(rest).day).toBeCloseTo(scene, 5));
    expect(frameAt(TURN)).toEqual({ day: 0, made: 1, ended: 0 });
    expect(frameAt(END)).toEqual({ day: 4, made: 1, ended: 1 });
    let last = -1;
    for (let p = 0; p <= 1; p += 0.005) {
      const { day } = frameAt(p);
      expect(day).toBeGreaterThanOrEqual(last);
      last = day;
    }
  });

  it('lights a part once its moment has arrived', () => {
    expect(playedScenes(0.2)).toHaveLength(0);
    expect(playedScenes(1).map((scene) => scene.id)).toEqual(['bus']);
    expect(playedScenes(4)).toHaveLength(4);
  });
});
