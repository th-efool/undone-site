import { describe, expect, it } from 'vitest';
import { CHANNELS, END, PARTS, PICK, READY, RESTS, SCENES, TURN, WISHES, frameAt, percentWatched, playedScenes, spotOf } from '../story';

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

  it('rests on every wish and on every piece, and never runs backwards', () => {
    RESTS.slice(1).forEach((rest, index) => expect(frameAt(rest)).toMatchObject({ day: index + 1, feed: index + 1, moment: index + 1, hole: 1, tapped: true, hand: { there: 0 } }));
    WISHES.forEach((wish, index) => expect(frameAt(wish)).toMatchObject({ day: index + 1, feed: index, moment: index + 1, fan: 0, wish: 1, hole: 0, lit: false, hand: { there: 1 } }));
    expect(frameAt(TURN)).toMatchObject({ day: 0, feed: 0, veil: 0, fan: 0, stretch: 1, made: 1, ended: 0 });
    expect(frameAt(PICK)).toMatchObject({ day: 0, feed: 0, fan: 1, lit: false });
    expect(frameAt(END)).toMatchObject({ day: 4, feed: 4, made: 1, ended: 1 });
    expect(READY).toEqual([...READY].sort((a, b) => a - b));
    let last = -1;
    for (let p = 0; p <= 1; p += 0.002) {
      const { day } = frameAt(p);
      expect(day).toBeGreaterThanOrEqual(last);
      last = day;
    }
  });

  it('never lets anything happen without the tap that causes it', () => {
    let before = frameAt(0);
    for (let p = 0; p <= 1; p += 0.0005) {
      const frame = frameAt(p);
      const { hand, veil, fan, hole, feed, moment } = frame;
      // The menu grows only while her finger is on the button.
      if (moment === before.moment && fan > before.fan + 1e-6 && before.fan < 0.05) expect(Math.hypot(hand.x, hand.y)).toBeLessThan(30);
      // A channel is chosen only with her finger on it, and only then does the piece come through.
      if (frame.tapped && !before.tapped) {
        const [x, y] = spotOf(SCENES[moment].channel);
        expect(Math.hypot(hand.x - x, hand.y - y)).toBeLessThan(30);
        expect(fan).toBe(1);
      }
      if (hole > 0 && hole < 1) expect(frame.tapped).toBe(true);
      // The piece is swapped out of sight.
      if (feed % 1 > 0.001 && feed % 1 < 0.999) expect([veil, hole]).toEqual([1, 0]);
      before = frame;
    }
  });

  it('wishes for exactly what the channel says it brings', () => {
    for (const { channel, wish } of SCENES.slice(1)) {
      expect(wish.toLowerCase()).toBe(`${CHANNELS.find(({ id }) => id === channel)!.means}.`);
    }
  });

  it('lights a part once its moment has arrived', () => {
    expect(playedScenes(0.2)).toHaveLength(0);
    expect(playedScenes(1).map((scene) => scene.id)).toEqual(['bus']);
    expect(playedScenes(4)).toHaveLength(4);
  });
});
