// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoadingScreen } from '../LoadingScreen/LoadingScreen';

const sheet = () => document.querySelector('[data-loading-screen]');
const arriving: Array<() => void> = [];

describe('LoadingScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    arriving.length = 0;
    // jsdom lays nothing out and loads no pictures.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    HTMLImageElement.prototype.decode = () => new Promise<void>((done) => arriving.push(done));
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

  const page = (onLift: () => void) => render(
    <main>
      <LoadingScreen onLift={onLift} />
      <img data-essential src="/globe.webp" alt="" />
      <img src="/later.webp" alt="" />
    </main>,
  );

  it('stays until the essential art is here, and not for the rest', async () => {
    const onLift = vi.fn();
    page(onLift);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(onLift).not.toHaveBeenCalled();
    expect(arriving.length).toBe(1);
    await act(async () => arriving[0]());
    expect(onLift).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(sheet()).toBeNull();
  });

  it('keeps waiting when decode gives up on a picture still loading', async () => {
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error('source changed'));
    const onLift = vi.fn();
    page(onLift);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(onLift).not.toHaveBeenCalled();
    await act(async () => { document.querySelector('[data-essential]')!.dispatchEvent(new Event('load')); });
    expect(onLift).toHaveBeenCalledTimes(1);
  });

  it('gives up on art that never comes', async () => {
    const onLift = vi.fn();
    page(onLift);
    await act(() => vi.advanceTimersByTimeAsync(6500));
    expect(onLift).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
  });
});
