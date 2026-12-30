// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { usePullDown } from '../usePullDown';

const onClose = vi.fn();
function Sheet() {
  const ref = usePullDown(onClose);
  return <div><i data-testid="shade" /><div ref={ref} data-testid="sheet" /></div>;
}
/** One finger, through these points: [y, ms]. */
function drag(points: [y: number, at: number][], scrollTop = 0, x = 0) {
  render(<Sheet />);
  const sheet = screen.getByTestId('sheet');
  Object.defineProperty(sheet, 'offsetHeight', { value: 600 });
  sheet.scrollTop = scrollTop;
  const send = (type: string, y: number, at: number, dx = 0) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, { touches: { value: type === 'touchend' ? [] : [{ clientX: dx, clientY: y }] }, timeStamp: { value: at } });
    sheet.dispatchEvent(event);
    return event;
  };
  send('touchstart', ...points[0]);
  const moves = points.slice(1).map(([y, at]) => send('touchmove', y, at, x));
  const pulled = sheet.style.getPropertyValue('--pull');
  const [y, at] = points[points.length - 1];
  return { sheet, moves, pulled, letGo: (later: number) => send('touchend', y, at + later) };
}
afterEach(() => { cleanup(); onClose.mockReset(); });

describe('pulling a sheet down', () => {
  it('follows the finger and closes when it went far', () => {
    const { pulled, moves, letGo } = drag([[0, 0], [10, 50], [110, 400], [230, 900]]);
    expect(pulled).toBe('220px');
    expect(moves.at(-1)!.defaultPrevented).toBe(true);
    letGo(200);
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('springs back when it did not', () => {
    const { sheet, letGo } = drag([[0, 0], [10, 100], [70, 900]]);
    letGo(200);
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet.style.getPropertyValue('--pull')).toBe('0px');
  });
  it('closes with a short flick', () => {
    drag([[0, 0], [10, 16], [70, 60]]).letGo(10);
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('leaves scrolling, taps and sideways moves alone', () => {
    drag([[0, 0], [100, 100], [300, 200]], 40).letGo(10);
    cleanup();
    drag([[0, 0], [4, 20]]).letGo(10);
    cleanup();
    drag([[0, 0], [30, 50], [260, 100]], 0, 80).letGo(10);
    expect(onClose).not.toHaveBeenCalled();
  });
});
