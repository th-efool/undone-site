// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type React from 'react';
import { flickThrough } from '../flickThrough';

function pointer(type: string, x: number, y: number, pointerType = 'touch') {
  const event = new Event(type, { bubbles: true, cancelable: true }) as PointerEvent;
  Object.assign(event, { pointerId: 1, button: 0, clientX: x, clientY: y, pointerType });
  return event;
}

describe('flickThrough physical phone boundaries', () => {
  it('ignores touch gestures starting inside the 22px bezel swipe-back zone', () => {
    const el = document.createElement('div');
    const step = vi.fn();
    flickThrough(pointer('pointerdown', 10, 200) as unknown as React.PointerEvent, el, step);
    window.dispatchEvent(pointer('pointermove', 160, 200));
    window.dispatchEvent(pointer('pointerup', 160, 200));
    expect(step).not.toHaveBeenCalled();
    expect(el.style.translate).toBe('');
  });

  it('rubber-bands at blocked boundaries without calling step', () => {
    const el = document.createElement('div');
    const step = vi.fn();
    flickThrough(pointer('pointerdown', 120, 200) as unknown as React.PointerEvent, el, step, { canPrev: false, canNext: true });
    window.dispatchEvent(pointer('pointermove', 260, 200));
    // 140px raw pull is damped below 42px rubber ceiling
    const drawn = parseFloat(el.style.translate);
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(42);
    window.dispatchEvent(pointer('pointerup', 260, 200));
    expect(step).not.toHaveBeenCalled();
  });
});
