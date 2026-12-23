import { describe, expect, it } from 'vitest';
import { END, PARTS, PICK, RESTS, SCENES, TURN, aimAt, frameAt, percentWatched, playedScenes } from '../story';

describe('the day story timeline', () => {
  it('keeps each piece as long as its part of the strip', () => {
    for (const { clip } of SCENES) expect(PARTS[clip.part - 1]).toBe(clip.minutes);
    expect(percentWatched(0)).toBe(3);
    expect(percentWatched(4)).toBe(22);
  });

  it('plays the parts out of order', () => {
    const order = SCENES.slice(1).map((scene) => scene.clip.part);
    expect(order).not.toEqual([...order].sort((a, b) => a - b));
  });

  it('stands still on every scene and never runs backwards', () => {
    RESTS.forEach((rest, scene) => {
      const frame = frameAt(rest);
      for (const value of [frame.day, frame.turned, frame.feed]) expect(value).toBeCloseTo(scene, 5);
      expect(frame.dial).toBeCloseTo(0, 5);
    });
    expect(frameAt(TURN)).toEqual({ day: 0, turned: 0, feed: 0, dial: 0, stretch: 1, made: 1, ended: 0 });
    expect(frameAt(PICK)).toMatchObject({ day: 0, turned: 0, dial: 1 });
    expect(frameAt(END)).toMatchObject({ day: 4, turned: 4, feed: 4, made: 1, ended: 1 });
    let last = -1;
    for (let p = 0; p <= 1; p += 0.005) {
      const { day } = frameAt(p);
      expect(day).toBeGreaterThanOrEqual(last);
      last = day;
    }
  });

  it('turns the dial to each scene’s channel after the place changes and before the clip does', () => {
    SCENES.forEach((scene, index) => expect(aimAt(index).channel).toBe(scene.channel));
    for (let p = 0; p <= 1; p += 0.002) {
      const { day, turned, feed, dial } = frameAt(p);
      expect(day).toBeGreaterThanOrEqual(turned - 1e-9);
      expect(turned).toBeGreaterThanOrEqual(feed - 1e-9);
      expect(dial).toBeGreaterThan(-1e-9);
      expect(dial).toBeLessThan(1 + 1e-9);
      if (turned % 1 > 0.01 && turned % 1 < 0.99) expect(dial).toBeGreaterThan(0.9);
    }
  });

  it('lights a part once its moment has arrived', () => {
    expect(playedScenes(0.2)).toHaveLength(0);
    expect(playedScenes(1).map((scene) => scene.id)).toEqual(['bus']);
    expect(playedScenes(4)).toHaveLength(4);
  });
});
