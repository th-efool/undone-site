// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));

import { TopBar } from '../TopBar';

const swipe = (from: number, to: number, x = 100) => {
  fireEvent.touchStart(window, { touches: [{ clientX: 100, clientY: from }] });
  fireEvent.touchMove(window, { touches: [{ clientX: x, clientY: to }] });
};
const at = (y: number) => act(() => { window.scrollY = y; window.dispatchEvent(new Event('scroll')); });
let bar: Element;
const shown = () => bar.hasAttribute('data-shown');

describe('TopBar', () => {
  beforeEach(() => { window.scrollY = 5000; bar = render(<TopBar />).container.firstElementChild!; });
  afterEach(cleanup);

  it('comes with a small move up and stays until the next move down', () => {
    expect(shown()).toBe(false);
    swipe(300, 340);
    expect(shown()).toBe(true);
    // The page settles by itself.
    at(5200);
    expect(shown()).toBe(true);
    swipe(340, 300);
    expect(shown()).toBe(false);
    fireEvent.wheel(window, { deltaY: -100 });
    expect(shown()).toBe(true);
  });

  it('is not fooled by a tremble or a sideways swipe, and leaves the first screen its own header', () => {
    swipe(300, 310);
    swipe(300, 340, 250);
    expect(shown()).toBe(false);
    swipe(300, 340);
    at(0);
    expect(shown()).toBe(false);
    swipe(300, 340);
    expect(shown()).toBe(false);
  });

  it('offers the waitlist and nothing else to press for', () => {
    const start = [...bar.querySelectorAll('a')].find(({ textContent }) => textContent === 'Join Waitlist')!;
    expect(start.getAttribute('href')).toBe('/waitlist');
    expect(bar.textContent).not.toMatch(/sign in/i);
  });
});
