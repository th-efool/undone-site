/** @vitest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/src/client/mobile/testing/pointerEvents';
import { Deck } from '../Deck';

const opened = vi.fn();
const show = (items = ['One', 'Two', 'Three', 'Four']) => render(
  <Deck items={items} keyOf={(item) => item} label="Cohorts">{(item) => <a href="#x" onClick={(event) => { event.preventDefault(); opened(item); }}>{item}</a>}</Deck>,
);
const top = () => document.querySelector<HTMLElement>('[data-depth="0"]')!;
/** jsdom has no layout and moves in no time: a rest before letting go makes it a slow pull. */
const pull = (dx: number, { dy = 0, rest = 0 } = {}) => {
  const card = top();
  card.getBoundingClientRect = () => ({ top: 0, bottom: 300, height: 300, left: 0, width: 300 }) as DOMRect;
  const at = (x: number, y: number) => ({ button: 0, pointerId: 1, clientX: x, clientY: y });
  fireEvent.pointerDown(card, at(150, 100));
  for (let n = 1; n <= 4; n += 1) { act(() => { vi.advanceTimersByTime(16); }); fireEvent.pointerMove(card, at(150 + (dx * n) / 4, 100 + (dy * n) / 4)); }
  act(() => { vi.advanceTimersByTime(rest); });
  fireEvent.pointerUp(card, at(150 + dx, 100 + dy));
  fireEvent.click(card.querySelector('a')!);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'Date'] }); opened.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Deck', () => {
  it('sends the top card under the pile, whichever way it is thrown, and starts again after the last', () => {
    show();
    expect(top().textContent).toBe('One');
    for (const [way, next] of [[-60, 'Two'], [60, 'Three'], [-60, 'Four'], [-60, 'One']] as const) { pull(way); expect(top().textContent).toBe(next); }
  });

  it('goes on after a slow pull only when it went far', () => {
    show();
    pull(-60, { rest: 300 });
    expect(top().textContent).toBe('One');
    pull(-140, { rest: 300 });
    expect(top().textContent).toBe('Two');
  });

  it('opens on a tap, never after a throw, and leaves up and down to the page', () => {
    show();
    pull(-60);
    expect(opened).not.toHaveBeenCalled();
    pull(4, { dy: 120 });
    expect(top().textContent).toBe('Two');
    fireEvent.click(top().querySelector('a')!);
    expect(opened).toHaveBeenLastCalledWith('Two');
  });

  it('works with buttons and keys, and only the top card can be reached', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Next card' }));
    expect(screen.getByRole('status').textContent).toBe('Card 2 of 4');
    fireEvent.click(screen.getByRole('button', { name: 'Previous card' }));
    fireEvent.keyDown(screen.getByLabelText('Cohorts'), { key: 'ArrowRight' });
    expect(top().textContent).toBe('Two');
    expect(document.querySelectorAll('[data-depth][inert]')).toHaveLength(2);
  });

  it('keeps a single card where it is, without buttons', () => {
    show(['Only']);
    pull(-200);
    expect(top().textContent).toBe('Only');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
