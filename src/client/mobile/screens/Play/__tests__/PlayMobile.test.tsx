/** @vitest-environment jsdom */
import React from 'react';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PlayMobile } from '../PlayMobile';
import type { UsePlaybackResult } from '@/src/modules/cohort/client/play/hooks/usePlayback';
import type { FeedItem } from '@/src/modules/feed-home/shared/feed/feedEngine.types';
import type { ChannelId } from '@/src/modules/cohort-builder/shared/curriculum/pedagogicalVector.types';

// Polyfill PointerEvent for jsdom if absent
if (typeof window.PointerEvent === 'undefined') {
  class PointerEvent extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
      this.pointerType = params.pointerType ?? 'mouse';
    }
  }
  window.PointerEvent = PointerEvent as any;
  globalThis.PointerEvent = PointerEvent as any;
}

const router = { back: vi.fn(), push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => { vi.useFakeTimers(); });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const createMockPlayback = (overrides?: Partial<UsePlaybackResult>): UsePlaybackResult => {
  return {
    activeItem: {
      chunkId: 'chunk-1',
      lessonId: 'lesson-1',
      lessonTitle: 'Mobile Deep Learning Systems',
      chunkTitle: 'Quantization & Pruning',
      lessonType: 'video',
      lessonVideoId: 'dQw4w9WgXcQ',
      chunkIndex: 1,
      totalChunks: 5,
      cohortProvider: 'YouTube',
      channelId: 'default',
    } as unknown as FeedItem,
    feedLoading: false,
    isRefreshing: false,
    feedError: false,
    feedItems: [
      {
        chunkId: 'chunk-1',
        lessonId: 'lesson-1',
        lessonTitle: 'Mobile Deep Learning Systems',
        chunkTitle: 'Quantization & Pruning',
        lessonType: 'video',
        lessonVideoId: 'dQw4w9WgXcQ',
      } as unknown as FeedItem,
      {
        chunkId: 'chunk-2',
        lessonId: 'lesson-1',
        lessonTitle: 'Mobile Deep Learning Systems',
        chunkTitle: 'Hardware Acceleration',
        lessonType: 'video',
        lessonVideoId: 'oHg5SJYRHA0',
      } as unknown as FeedItem,
    ],
    currentIndex: 0,
    lesson: {
      platform: 'youtube',
      title: 'Mobile Deep Learning Systems',
      subtitle: '',
      cohortTitle: 'AI Engineering',
      cohortId: 'cohort-1',
      seasonOrder: 1,
      seasonNumber: 1,
      currentChunk: 1,
      totalChunks: 5,
      currentVideo: 1,
      totalVideos: 3,
      startTime: '00:00',
      endTime: '05:00',
      currentTime: '01:30',
      totalDuration: '05:00',
      videoId: 'dQw4w9WgXcQ',
    },
    timelineMarkers: [],
    timelineProgress: 30,
    hasNext: true,
    hasPrevious: false,
    isPlaying: false,
    volume: 85,
    muted: false,
    playbackSpeed: 1.0,
    bookmarked: false,
    activeTool: null,
    notesText: '',
    dailyGoalPercent: 40,
    stats: { cohortsCovered: 1, chunksRemaining: 4, estimatedMinutes: 20 },
    playerContainerRef: { current: null },
    setCurrentIndex: vi.fn(),
    goToIndex: vi.fn(),
    nextChunk: vi.fn(),
    previousChunk: vi.fn(),
    togglePlayback: vi.fn(),
    seekToPercent: vi.fn(),
    skipSeconds: vi.fn(),
    setVolume: vi.fn(),
    toggleMute: vi.fn(),
    setPlaybackSpeed: vi.fn(),
    toggleBookmark: vi.fn(),
    completeActiveChunk: vi.fn().mockResolvedValue(true),
    completionPending: false,
    completionError: null,
    saveNotes: vi.fn(),
    setActiveTool: vi.fn(),
    ytApiReady: true,
    ytApiError: null,
    mediaError: null,
    setMediaError: vi.fn(),
    registerVideoElement: vi.fn(),
    videoRef: { current: null },
    isPlayerReady: true,
    itemStatuses: ['not-started', 'not-started'],
    isChunkCompleted: vi.fn().mockReturnValue(false),
    activeChannel: 'default' as unknown as ChannelId,
    setActiveChannel: vi.fn(),
    searchQuery: '',
    setSearchQuery: vi.fn(),
    fetchChannelFeed: vi.fn(),
    ...overrides,
  };
};

const reading = (overrides?: Partial<UsePlaybackResult>) => createMockPlayback({
  activeItem: {
    chunkId: 'chunk-read-1',
    lessonId: 'lesson-read-1',
    lessonTitle: 'System Design Reading',
    chunkTitle: 'Microkernel Architecture',
    lessonType: 'reading',
    cohortTitle: 'Architecture 101',
    content: { text: 'Microkernel architecture structures the system with a minimal core.', limitations: [] },
  } as unknown as FeedItem,
  ...overrides,
});

/** The YouTube clock of the moment moved, so it has really started. */
function renderStarted(overrides: Partial<UsePlaybackResult> = {}) {
  const view = render(<PlayMobile playback={createMockPlayback({ isPlaying: true, ...overrides, timelineProgress: 0 })} />);
  const update = (next: Partial<UsePlaybackResult> = {}) =>
    view.rerender(<PlayMobile playback={createMockPlayback({ isPlaying: true, timelineProgress: 30, ...overrides, ...next })} />);
  update();
  return { ...view, update };
}

const stage = () => screen.getByRole('region', { name: 'Video playback area' });
function tapAt(target: Element, x: number) {
  fireEvent.pointerDown(target, { button: 0, clientX: x, clientY: 100, pointerId: 1 });
  fireEvent.pointerUp(target, { button: 0, clientX: x, clientY: 100, pointerId: 1 });
}
function swipe(target: Element, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(target, { button: 0, clientX: from[0], clientY: from[1], pointerId: 1 });
  fireEvent.pointerMove(target, { clientX: to[0], clientY: to[1], pointerId: 1 });
  fireEvent.pointerUp(target, { clientX: to[0], clientY: to[1], pointerId: 1 });
}

describe('PlayMobile', () => {
  describe('states', () => {
    const nothing = { activeItem: null as unknown as FeedItem, feedItems: [] };

    it('keeps the header while the feed loads', () => {
      render(<PlayMobile playback={createMockPlayback({ ...nothing, feedLoading: true })} />);
      expect(screen.getByRole('status', { name: 'Loading lessons' })).toBeDefined();
      expect(screen.getByRole('banner', { name: 'Playback Header' })).toBeDefined();
      expect(screen.queryByRole('button', { name: /bookmark/i })).toBeNull();
    });

    it('offers a retry when the feed fails', () => {
      const fetchChannelFeed = vi.fn();
      render(<PlayMobile playback={createMockPlayback({ ...nothing, feedError: true, fetchChannelFeed })} />);
      fireEvent.click(screen.getByRole('button', { name: /reload lessons/i }));
      expect(fetchChannelFeed).toHaveBeenCalledWith('default', 0);
    });

    it('keeps playing the loaded moment when only the next page of the feed failed', () => {
      render(<PlayMobile playback={createMockPlayback({ feedError: true })} />);
      expect(stage()).toBeDefined();
    });

    it('says when the learner is caught up', () => {
      render(<PlayMobile playback={createMockPlayback(nothing)} />);
      expect(screen.getByText(/caught up with this selection/i)).toBeDefined();
    });

    it('disables the transport when the video is blocked, but still lets the learner move on', () => {
      render(<PlayMobile playback={createMockPlayback({ ytApiError: 'Embedding disabled' })} />);
      expect(screen.getByRole('alert').textContent).toContain('Embedding disabled');
      expect((screen.getByRole('button', { name: 'Play' }) as HTMLButtonElement).disabled).toBe(true);
      expect((screen.getByRole('button', { name: 'Got it, next' }) as HTMLButtonElement).disabled).toBe(false);
    });
  });

  it('shows the real title, position, provider, length and next moment', () => {
    render(<PlayMobile playback={createMockPlayback()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Quantization & Pruning' })).toBeDefined();
    expect(screen.getByText('AI Engineering')).toBeDefined();
    expect(screen.getByText('1 of 5')).toBeDefined();
    expect(screen.getByText('5 min')).toBeDefined();
    expect(screen.getByText('Next: Hardware Acceleration')).toBeDefined();
  });

  describe('back', () => {
    const setHistory = (length: number) => vi.spyOn(window.history, 'length', 'get').mockReturnValue(length);
    afterEach(() => { vi.restoreAllMocks(); });

    it.each([[3, 'back'], [1, 'push']] as const)('with %i history entries uses %s', (length, method) => {
      setHistory(length);
      render(<PlayMobile playback={createMockPlayback()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
      expect(router[method]).toHaveBeenCalledTimes(1);
      if (method === 'push') expect(router.push).toHaveBeenCalledWith('/home');
    });
  });

  describe('primary action', () => {
    it('completes the moment', () => {
      const completeActiveChunk = vi.fn().mockResolvedValue(true);
      render(<PlayMobile playback={createMockPlayback({ completeActiveChunk })} />);
      fireEvent.click(screen.getByRole('button', { name: 'Got it, next' }));
      expect(completeActiveChunk).toHaveBeenCalledTimes(1);
    });

    it('is disabled while saving', () => {
      render(<PlayMobile playback={createMockPlayback({ completionPending: true })} />);
      expect((screen.getByRole('button', { name: 'Saving' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('offers a retry when saving failed, even after usePlayback cleared its error', async () => {
      const completeActiveChunk = vi.fn().mockResolvedValue(false);
      render(<PlayMobile playback={createMockPlayback({ completeActiveChunk })} />);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Got it, next' })); });
      expect(screen.getByRole('alert').textContent).toContain('not saved');
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
      expect(completeActiveChunk).toHaveBeenCalledTimes(2);
    });

    it('only moves on when the moment is already completed', () => {
      const completeActiveChunk = vi.fn();
      const nextChunk = vi.fn();
      render(<PlayMobile playback={createMockPlayback({ completeActiveChunk, nextChunk, isChunkCompleted: () => true })} />);
      expect(screen.getByLabelText('Completed')).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(nextChunk).toHaveBeenCalledTimes(1);
      expect(completeActiveChunk).not.toHaveBeenCalled();
    });
  });

  describe('playback controls', () => {
    it('toggles play and skips 10 seconds', () => {
      const togglePlayback = vi.fn();
      const skipSeconds = vi.fn();
      renderStarted({ togglePlayback, skipSeconds });
      fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
      fireEvent.click(screen.getByRole('button', { name: 'Fast forward 10 seconds' }));
      fireEvent.click(screen.getByRole('button', { name: 'Rewind 10 seconds' }));
      expect(togglePlayback).toHaveBeenCalledTimes(1);
      expect(skipSeconds.mock.calls).toEqual([[10], [-10]]);
    });

    it('starts a YouTube player that refused to autoplay instead of pausing it', () => {
      const togglePlayback = vi.fn();
      const refused = (isPlaying: boolean) => <PlayMobile playback={createMockPlayback({ isPlaying, timelineProgress: 0, togglePlayback })} />;
      const { rerender } = render(refused(true));
      act(() => { vi.advanceTimersByTime(3100); });
      expect(screen.getByText('Tap the video to start it')).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Play' }));
      expect(togglePlayback).toHaveBeenCalledTimes(1);
      // usePlayback now knows it is paused, so the second toggle is a real play.
      rerender(refused(false));
      expect(togglePlayback).toHaveBeenCalledTimes(2);
      rerender(refused(false));
      expect(togglePlayback).toHaveBeenCalledTimes(2);
    });

    it('remounts a failed direct video on retry', () => {
      const setMediaError = vi.fn();
      const activeItem = { ...createMockPlayback().activeItem, lessonVideoId: undefined, lessonVideoUrl: 'https://cdn.test/a.mp4' } as FeedItem;
      render(<PlayMobile playback={createMockPlayback({ activeItem, mediaError: 'Video playback failed to load.', setMediaError })} />);
      fireEvent.click(screen.getByRole('button', { name: /retry playback/i }));
      expect(setMediaError).toHaveBeenCalledWith(null);
    });
  });

  describe('scrubber', () => {
    const setup = () => {
      const seekToPercent = vi.fn();
      const skipSeconds = vi.fn();
      render(<PlayMobile playback={createMockPlayback({ seekToPercent, skipSeconds })} />);
      const slider = screen.getByRole('slider', { name: 'Timeline seek scrubber' });
      slider.getBoundingClientRect = () => ({ left: 0, width: 200 }) as DOMRect;
      return { slider, seekToPercent, skipSeconds };
    };

    it('previews the time while dragging and seeks once on release', () => {
      const { slider, seekToPercent } = setup();
      fireEvent.pointerDown(slider, { button: 0, clientX: 20, pointerId: 1 });
      fireEvent.pointerMove(slider, { clientX: 100, pointerId: 1 });
      expect(slider.getAttribute('aria-valuetext')).toBe('2:30 of 5:00');
      expect(slider.querySelector('output')?.textContent).toBe('2:30');
      expect(seekToPercent).not.toHaveBeenCalled();
      fireEvent.pointerUp(slider, { clientX: 100, pointerId: 1 });
      expect(seekToPercent.mock.calls).toEqual([[50]]);
      expect(slider.querySelector('output')).toBeNull();
    });

    it('works from the keyboard', () => {
      const { slider, seekToPercent, skipSeconds } = setup();
      fireEvent.keyDown(slider, { key: 'ArrowRight' });
      fireEvent.keyDown(slider, { key: 'ArrowLeft' });
      fireEvent.keyDown(slider, { key: 'Home' });
      expect(skipSeconds.mock.calls).toEqual([[10], [-10]]);
      expect(seekToPercent).toHaveBeenCalledWith(0);
    });
  });

  describe('gestures', () => {
    it.each([
      ['up', [200, 400], [200, 200], 'nextChunk'],
      ['down', [200, 200], [200, 400], 'previousChunk'],
      ['left', [300, 100], [100, 100], 'nextChunk'],
      ['right', [100, 100], [300, 100], 'previousChunk'],
    ] as const)('swiping %s calls %4$s', (_name, from, to, method) => {
      const handler = vi.fn();
      render(<PlayMobile playback={createMockPlayback({ [method]: handler })} />);
      swipe(stage(), [...from], [...to]);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('a short vertical drag neither moves on nor counts as a tap', () => {
      const nextChunk = vi.fn();
      const togglePlayback = vi.fn();
      renderStarted({ nextChunk, togglePlayback });
      swipe(stage(), [200, 200], [200, 180]);
      act(() => { vi.advanceTimersByTime(400); });
      expect(nextChunk).not.toHaveBeenCalled();
      expect(togglePlayback).not.toHaveBeenCalled();
    });

    it('does not take drags that start on the scrubber', () => {
      const nextChunk = vi.fn();
      render(<PlayMobile playback={createMockPlayback({ nextChunk })} />);
      swipe(screen.getByRole('slider'), [300, 100], [100, 100]);
      expect(nextChunk).not.toHaveBeenCalled();
    });

    it('single tap toggles play, double tap seeks by side', () => {
      const togglePlayback = vi.fn();
      const skipSeconds = vi.fn();
      renderStarted({ togglePlayback, skipSeconds });
      stage().getBoundingClientRect = () => ({ left: 0, width: 360 }) as DOMRect;

      tapAt(stage(), 100);
      act(() => { vi.advanceTimersByTime(400); });
      expect(togglePlayback).toHaveBeenCalledTimes(1);

      tapAt(stage(), 300); tapAt(stage(), 300);
      act(() => { vi.advanceTimersByTime(400); });
      tapAt(stage(), 50); tapAt(stage(), 50);
      act(() => { vi.advanceTimersByTime(400); });
      expect(skipSeconds.mock.calls).toEqual([[10], [-10]]);
      expect(togglePlayback).toHaveBeenCalledTimes(1);
    });
  });

  describe('options sheet', () => {
    const open = (overrides?: Partial<UsePlaybackResult>) => {
      render(<PlayMobile playback={createMockPlayback(overrides)} />);
      fireEvent.click(screen.getByRole('button', { name: 'Playback tools and options' }));
      return screen.getByRole('dialog', { name: 'Playback tools and settings' });
    };

    it('holds speed, mute, bookmark and the queue', () => {
      const setPlaybackSpeed = vi.fn();
      const toggleMute = vi.fn();
      const toggleBookmark = vi.fn();
      const goToIndex = vi.fn();
      open({ setPlaybackSpeed, toggleMute, toggleBookmark, goToIndex });
      fireEvent.click(screen.getByRole('button', { name: '1.5 times speed' }));
      fireEvent.click(screen.getByRole('button', { name: 'Mute volume' }));
      fireEvent.click(screen.getByRole('button', { name: 'Save this moment' }));
      expect(setPlaybackSpeed).toHaveBeenCalledWith(1.5);
      expect(toggleMute).toHaveBeenCalledTimes(1);
      expect(toggleBookmark).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('button', { name: 'Go to moment 2: Hardware Acceleration' }));
      expect(goToIndex).toHaveBeenCalledWith(1);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('has no fullscreen control where the browser has no fullscreen', () => {
      open();
      expect(screen.queryByRole('button', { name: /fullscreen/i })).toBeNull();
    });

    it('closes with the button, Escape and a downward drag', () => {
      const reopen = () => fireEvent.click(screen.getByRole('button', { name: 'Playback tools and options' }));
      open();
      fireEvent.click(screen.getByRole('button', { name: 'Close tools menu' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      reopen();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      reopen();
      swipe(screen.getByRole('heading', { name: 'Player options' }), [100, 100], [100, 220]);
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  describe('reading', () => {
    it('shows the article and completes it', () => {
      const completeActiveChunk = vi.fn().mockResolvedValue(true);
      render(<PlayMobile playback={reading({ completeActiveChunk })} />);
      expect(screen.getByRole('article', { name: 'Lesson reading' }).textContent).toContain('minimal core');
      expect(screen.getByText('Section 1 of 5')).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Got it, next' }));
      expect(completeActiveChunk).toHaveBeenCalledTimes(1);
    });

    it('changes text size and theme', () => {
      const { container } = render(<PlayMobile playback={reading()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Text size and theme' }));
      fireEvent.click(screen.getByRole('button', { name: 'Larger text' }));
      expect(screen.getByText('112%')).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Paper' }));
      expect(container.querySelector('[data-reading-theme="paper"]')).not.toBeNull();
      window.localStorage.clear();
    });

    it('hides the controls on the way down and brings them back on the way up', () => {
      render(<PlayMobile playback={reading()} />);
      const article = screen.getByRole('article', { name: 'Lesson reading' });
      Object.defineProperties(article, { scrollHeight: { value: 3000 }, clientHeight: { value: 800 } });
      const bar = screen.getByRole('toolbar', { name: 'Reading controls' });
      article.scrollTop = 400;
      fireEvent.scroll(article);
      expect(bar.className).toMatch(/barHidden/);
      article.scrollTop = 300;
      fireEvent.scroll(article);
      expect(bar.className).not.toMatch(/barHidden/);
    });

    it('leaves vertical drags to scrolling and turns the page sideways', () => {
      const nextChunk = vi.fn();
      render(<PlayMobile playback={reading({ nextChunk })} />);
      const article = screen.getByRole('article', { name: 'Lesson reading' });
      swipe(article, [200, 400], [200, 100]);
      expect(nextChunk).not.toHaveBeenCalled();
      swipe(article, [300, 100], [100, 100]);
      expect(nextChunk).toHaveBeenCalledTimes(1);
    });
  });
});
