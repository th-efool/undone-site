// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { holdPage } from '../hold';
import { useHandPage } from '../useHandPage';

vi.mock('../../pageOpen', () => ({ whenOpen: () => () => {} }));

function Page() { useHandPage(); return <main id="main-content"><section /></main>; }
const touch = (type: string, y: number, x = 100) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { touches: [{ clientX: x, clientY: y }] });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
const setUp = (busy: boolean, top = 0) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  const { container } = render(<Page />);
  const section = container.querySelector('section')!;
  section.getBoundingClientRect = () => ({ top, bottom: top + window.innerHeight * 3 }) as DOMRect;
  const finish = vi.fn();
  letGo = holdPage(section, { busy: () => busy, finish });
  return finish;
};
let letGo = () => {};
afterEach(() => { letGo(); cleanup(); });

describe('A swipe while a scene is playing', () => {
  it('finishes the scene and leaves the page where it is', () => {
    const finish = setUp(true);
    touch('touchstart', 600);
    expect(touch('touchmove', 560)).toBe(true);
    expect(finish).toHaveBeenCalled();
  });

  it('moves the page once the scene is over', () => {
    const finish = setUp(false);
    touch('touchstart', 600);
    expect(touch('touchmove', 560)).toBe(false);
    expect(finish).not.toHaveBeenCalled();
  });

  it('never holds back the way up, a sideways swipe, or a section that is not on screen', () => {
    const finish = setUp(true);
    touch('touchstart', 300);
    expect(touch('touchmove', 360)).toBe(false);
    touch('touchstart', 300);
    expect(touch('touchmove', 290, 40)).toBe(false);
    letGo();
    cleanup();
    setUp(true, window.innerHeight * 0.6);
    touch('touchstart', 600);
    expect(touch('touchmove', 560)).toBe(false);
    expect(finish).not.toHaveBeenCalled();
  });
});
