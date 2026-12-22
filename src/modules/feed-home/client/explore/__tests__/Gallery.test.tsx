/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExploreBite, ExploreCohort } from '@/src/modules/feed-home/shared/explore/contracts';
import { Gallery as Wall } from '../components/world/Gallery';
import { toMapCohorts } from '../lib/catalog';

const HOST = 'https://www.youtube-nocookie.com';
const bite = (id: string, title: string, start = 0) => ({ cohortId: id, cohort: `Cohort ${id}`, title, video: `video-${id}`, start, end: start + 180, season: 1, lesson: 1, chunk: 1, chunks: 3 });
const bites = [bite('a', 'Rolling downhill', 200), bite('b', 'No plan'), bite('c', 'Movement'), bite('d', 'Digits'), bite('e', 'Hilbert'), bite('f', 'Shear')];
const cohorts = toMapCohorts([...new Set(bites.map((b) => b.cohortId))].map((id): ExploreCohort => ({
  id, title: `Cohort ${id}`, subtitle: null, blurb: null, cover: null, difficulty: 'BEGINNER', primaryTopic: null, categories: [], tags: [],
  creator: null, learners: 3, faces: [], youtube: true, video: null, lessons: 5, minutes: 44, publishedAt: '2026-12-10T00:00:00.000Z',
})));
const Gallery = ({ bites: some }: { bites: ExploreBite[] }) => <Wall bites={some} cohorts={cohorts} />;
const frame = () => document.querySelector('iframe');
const title = () => screen.getByRole('heading').textContent;
const say = (message: object, origin = HOST) => act(() => {
  window.dispatchEvent(new MessageEvent('message', { origin, source: frame()!.contentWindow, data: JSON.stringify(message) }));
});
const place = (top: number) => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top, bottom: top + 300 } as DOMRect);
// jsdom has no PointerEvent, so `fireEvent.pointer*` would lose the position.
const point = (name: string, type: string, clientX: number) => fireEvent(screen.getByRole('button', { name }), new MouseEvent(type, { bubbles: true, clientX }));
const swipe = (name: string, to: number) => {
  point(name, 'pointerdown', 300);
  point(name, 'pointermove', to);
  const button = screen.getByRole('button', { name });
  point(name, 'pointerup', to);
  fireEvent.click(button);
};
const fetchMock = vi.fn();

describe('Gallery', () => {
  beforeEach(() => { vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); fetchMock.mockReset(); });

  it('sells cohorts: the ones just passed on the left, the next ones on the right', () => {
    render(<Gallery bites={bites} />);
    const sides = () => within(screen.getByRole('list', { name: 'Before and after this one' })).getAllByRole('button');
    expect(sides().map((button) => button.textContent)).toEqual([
      'up nextCohort bS1:E1 · 5 lessons · 3 learners', 'Cohort cS1:E1 · 5 lessons · 3 learners',
      'previousCohort fS1:E1 · 5 lessons · 3 learners', 'Cohort eS1:E1 · 5 lessons · 3 learners',
    ]);
    const plaque = () => screen.getByRole('link', { name: /see the cohort/i });
    expect(plaque().getAttribute('href')).toBe('/cohort/a');
    expect(plaque().textContent).toContain('Cohort a5 lessons · 44 min');
    fireEvent.click(sides()[1]);
    expect(title()).toBe('Movement');
    expect(frame()!.src).toContain('/embed/video-c?');
    expect(plaque().getAttribute('href')).toBe('/cohort/c');
    fireEvent.click(sides()[2]);
    expect(title()).toBe('No plan');
    fireEvent.click(screen.getByRole('button', { name: 'Go to moment 5' }));
    expect(title()).toBe('Hilbert');
  });

  it('shows how far the moment is, and seeks and changes speed inside it', () => {
    place(0);
    render(<Gallery bites={bites} />);
    const line = () => screen.getByRole<HTMLInputElement>('slider', { name: 'Position in this moment' });
    expect(line().disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    say({ event: 'infoDelivery', info: { playerState: 1, currentTime: 245 } });
    expect(line().value).toBe('45');
    const sent = vi.spyOn(frame()!.contentWindow!, 'postMessage').mockImplementation(() => {});
    fireEvent.change(line(), { target: { value: '90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speed: 1x' }));
    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '30' } });
    const commands = sent.mock.calls.map(([message]) => JSON.parse(message as string)).map(({ func, args }) => [func, args[0]]);
    expect(commands).toEqual([['seekTo', 290], ['setPlaybackRate', 1.25], ['setVolume', 30]]);
    fireEvent.click(screen.getByRole('button', { name: 'Next moment' }));
    expect(line().value).toBe('0');
  });

  it('loads a player only after play, moves on by itself, and saves nothing', () => {
    place(0);
    render(<Gallery bites={bites} />);
    expect(frame()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    expect(frame()!.src).toContain('start=200&end=380');
    say({ event: 'infoDelivery', info: { playerState: 0 } }, 'https://evil.example');
    expect(title()).toBe('Rolling downhill');
    say({ event: 'infoDelivery', info: { playerState: 0 } });
    expect(title()).toBe('No plan');
    expect(frame()!.src).toContain('video-b');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('plays another moment on a swipe either way, and does not also pause it', () => {
    render(<Gallery bites={bites} />);
    swipe('Play video', 100);
    expect(title()).toBe('No plan');
    expect(screen.getByRole('button', { name: 'Pause video' })).toBeTruthy();
    swipe('Pause video', 500);
    swipe('Pause video', 500);
    expect(title()).toBe('Shear');
    swipe('Pause video', 304); // Hardly moved: a tap.
    expect(screen.getByRole('button', { name: 'Play video' })).toBeTruthy();
  });

  it('slides the clips inside a frame that hangs still, and carries them on from where they were let go', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400);
    render(<Gallery bites={bites} />);
    const wall = screen.getByRole('button', { name: 'Play video' }).parentElement!;
    const slides = () => [...wall.children].slice(1, 4) as HTMLElement[];
    const [, current, next] = slides();
    point('Play video', 'pointerdown', 300);
    point('Play video', 'pointermove', 100);
    expect(slides().map((slide) => slide.style.transform.split(' ')[0])).toEqual(['translateX(-147%)', 'translateX(-49%)', 'translateX(49%)']);
    for (let box = wall.parentElement; box; box = box.parentElement) expect(box.style.transform).toBe('');
    expect(title()).toBe('Rolling downhill');
    point('Play video', 'pointerup', 100);
    expect(title()).toBe('No plan');
    // The same elements moved one place along, which is what makes them glide.
    expect(slides().slice(0, 2)).toEqual([current, next]);
    expect(next.style.transform).toContain('translateX(0%)');
  });

  it('waits once it has been scrolled away', () => {
    place(5000);
    render(<Gallery bites={bites} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    say({ event: 'infoDelivery', info: { playerState: 0 } });
    expect(title()).toBe('No plan');
    expect(frame()).toBeNull();
  });

  it('skips videos that will not play, but gives up after trying them all', () => {
    place(0);
    render(<Gallery bites={bites.slice(0, 2)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    say({ event: 'onError', info: null });
    expect(frame()!.src).toContain('video-b');
    say({ event: 'onError', info: null });
    expect(frame()).toBeNull();
  });

  it('has nothing to swipe to with one moment', () => {
    render(<Gallery bites={bites.slice(0, 1)} />);
    expect(screen.queryByRole('button', { name: 'Next moment' })).toBeNull();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});
