import { describe, expect, it } from 'vitest';
import { FAST, FLICKED, LINES, MINUTES, READY, SCENES, TIMES, choosingAt } from '../story';

const beats = Array.from({ length: 541 }, (_, n) => n / 100);

describe('choosingAt', () => {
  it('has a time and a top speed for every rest', () => {
    expect([TIMES.length, FAST.length]).toEqual([READY.length, READY.length]);
    expect(new Set(beats.map((beat) => choosingAt(beat).line)).size).toBe(LINES.length);
  });

  it('spends a minute on every flick, and gives all ten back', () => {
    expect(choosingAt(0.05).left).toBe(MINUTES);
    expect(choosingAt(1)).toMatchObject({ left: 1, card: FLICKED.length - 1, says: true, choose: 1 });
    expect(choosingAt(1.45)).toMatchObject({ left: MINUTES, choose: 0 });
  });

  it('asks in the room, then answers with the player', () => {
    SCENES.forEach((_, index) => {
      expect(choosingAt(index + 2)).toMatchObject({ scene: index, open: 1, line: 3 + index * 2 });
      if (index) expect(choosingAt(index + 1.5)).toMatchObject({ scene: index, open: 0, button: 1, line: 2 + index * 2 });
    });
  });

  it('changes the room only while the player is away', () => {
    for (const beat of beats) {
      const { rooms, open, choose } = choosingAt(beat);
      if (rooms.some((room) => room > 0.3 && room < 1)) expect(open).toBeLessThan(0.1);
      expect(Math.min(open, choose)).toBe(0);
    }
  });
});
