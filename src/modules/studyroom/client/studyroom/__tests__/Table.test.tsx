/** @vitest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Table, type TableProps } from '../room/components/Table';
import { sceneNow, getBackground, ROOM_SCENES } from '../data/backgroundCatalog';
import { useQuiet } from '../hooks/useQuiet';
import { OPEN_ROOMS } from '../../../shared/studyroom/openRooms';
import { ALLOWED_SCENES } from '../../../server/studyroom/environment.service';

vi.mock('server-only', () => ({}));
vi.mock('@/src/modules/social/shared/people-ui/PersonCard', () => ({ PersonCard: ({ children }: { children: React.ReactNode }) => children }));

const NOW = 1_000_000_000;
const person = (userId: string, publicGoal: string | null = null) => ({ userId, displayName: userId, avatarUrl: null, joinedAt: NOW, isCurrentUser: userId === 'me', isAdmin: false, publicGoal }) as unknown as TableProps['people'][number];
const round = (more = {}) => ({ current: { phase: 'focus', startedAt: NOW, endsAt: NOW + 12 * 60_000 }, now: NOW, following: true, join: vi.fn(), leave: vi.fn(), ...more }) as unknown as TableProps['round'];
const show = (more: Partial<TableProps> = {}) => {
  const props: TableProps = { people: [person('me'), person('Arjun', 'Chapter 4'), person('Tom')], round: round(), own: null, said: null, mine: { title: null, shown: false, onShow: vi.fn(), onWrite: vi.fn() }, onPeople: vi.fn(), onTimer: vi.fn(), onChat: vi.fn(), ...more };
  render(<Table {...props} />);
  return props;
};
const seat = (id: string) => document.querySelector<HTMLElement>(`[data-seat="${id}"]`)!;

describe('around the table', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('keeps what somebody is on apart from what they say', () => {
    const props = show({ said: { author: 'Arjun', text: 'done with chapter 4!' } });
    const bubble = screen.getByRole('button', { name: 'done with chapter 4!' });
    expect(seat('Arjun').contains(bubble)).toBe(true);
    expect(screen.getByTitle('Chapter 4').contains(bubble)).toBe(false);
    expect(screen.getByTitle('Chapter 4').querySelector('svg')).toBeTruthy();
    fireEvent.click(bubble);
    expect(props.onChat).toHaveBeenCalled();
  });

  it('lets me write what I am on right there, and says that everybody will see it', () => {
    const props = show();
    fireEvent.click(screen.getByRole('button', { name: 'Add your task' }));
    const field = screen.getByLabelText(/Everyone here will see it/);
    fireEvent.change(field, { target: { value: ' Biology ' } });
    fireEvent.submit(field.closest('form')!);
    expect(props.mine!.onWrite).toHaveBeenCalledWith('Biology');
  });

  it('shows my picked task only to me until I press it', () => {
    const props = show({ mine: { title: 'Secret plan', shown: false, onShow: vi.fn(), onWrite: vi.fn() } });
    fireEvent.click(screen.getByTitle(/Only you see this/));
    expect(props.mine!.onShow).toHaveBeenCalledWith(true);
  });

  it('asks a guest nothing', () => {
    show({ mine: undefined });
    expect(screen.queryByText('Add your task')).toBeNull();
  });

  it('has a way back to the room when I am on my own time', () => {
    const props = show({ round: round({ following: false }), own: { seconds: 90, running: true } });
    expect(seat('me').hasAttribute('data-apart')).toBe(true);
    expect(screen.getByRole('button', { name: 'Your own timer' }).textContent).toContain('01:30');
    fireEvent.click(screen.getByRole('button', { name: 'Join the room’s round' }));
    expect(props.round.join).toHaveBeenCalled();
  });

  it('gives a readable seat to as many as fit and puts the others together', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('ResizeObserver', class { constructor(private run: () => void) {} observe() { this.run(); } disconnect() {} });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1100);
    const people = [person('me'), ...Array.from({ length: 14 }, (_, at) => person(`p${at}`, at % 2 ? 'Reading' : null))];
    show({ people, said: { author: 'p12', text: 'hello' } });
    const pile = document.querySelector<HTMLElement>('[data-pile]')!;
    expect(document.querySelectorAll('[data-seat]').length).toBeLessThan(15);
    expect(pile.textContent).toMatch(/\+\d/);
    // The one who speaks is there, not a number.
    expect(seat('p12').textContent).toContain('hello');
    vi.restoreAllMocks();
  });
});

describe('the drawn scenes', () => {
  it('follow the time of day and are known to the server', () => {
    expect(sceneNow('lake', 9)).toBe('lake-day');
    expect(sceneNow('lake', 21)).toBe('lake-dusk');
    for (const { place } of OPEN_ROOMS) for (const hour of [9, 21]) expect(getBackground(sceneNow(place, hour)).id).toBe(sceneNow(place, hour));
    for (const { id } of ROOM_SCENES) expect(ALLOWED_SCENES.has(id)).toBe(true);
  });
});

describe('quiet', () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  const Probe = () => { const { quiet, want } = useQuiet(); return <><p>{quiet ? 'quiet' : 'awake'}</p><input aria-label="write" /><button type="button" onClick={() => want(false)}>off</button></>; };

  it('comes after a minute, goes at a touch, and never while I write', () => {
    render(<Probe />);
    act(() => { vi.advanceTimersByTime(61_000); });
    expect(screen.getByText('quiet')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.getByText('awake')).toBeTruthy();
    act(() => screen.getByLabelText('write').focus());
    act(() => { vi.advanceTimersByTime(61_000); });
    expect(screen.getByText('awake')).toBeTruthy();
    act(() => screen.getByLabelText('write').blur());
    fireEvent.click(screen.getByText('off'));
    act(() => { vi.advanceTimersByTime(130_000); });
    expect(screen.getByText('awake')).toBeTruthy();
  });
});
