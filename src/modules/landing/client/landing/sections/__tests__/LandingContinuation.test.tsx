// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

afterEach(() => {
  cleanup();
});

class Observer { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', Observer);
vi.stubGlobal('IntersectionObserver', Observer);
window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
}));
import {
  DayStorySection,
  PileSection,
  GoodPartsSection,
  ChoosingSection,
  NeighboursSection,
  FaqClosingSection,
} from '..';
import { FAN } from '../DayStorySection/story';

describe('Landing sections after the film', () => {
  it('renders every section with expected landmark IDs and headings', () => {
    const { container } = render(
      <>
        <DayStorySection />
        <PileSection />
        <GoodPartsSection />
        <ChoosingSection />
        <NeighboursSection />
        <FaqClosingSection />
      </>
    );

    const expectedIds = [
      'how-it-works',
      'the-pile',
      'good-parts',
      'why-the-feed',
      'community',
      'faq',
    ];
    for (const id of expectedIds) {
      expect(container.querySelector(`section#${id}`)).not.toBeNull();
    }

    expect(screen.getByRole('heading', { name: 'Finish anything long, a little at a time.' })).toBeTruthy();
    for (const name of [
      'Everyone has a pile of things they meant to finish.',
      'You know your best friend’s whole life.',
      'Undone chooses for her. And it has its reasons.',
      'Everyone gets their own feed. Nobody has to do it alone.',
      'Good to know',
    ]) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
  });

  it('tells the whole story in words and opens the same menu as the player', () => {
    const { container } = render(<DayStorySection />);
    for (const line of [
      'Finish anything long, a little at a time.',
      'Undone breaks it up. Now each bit takes minutes.',
      'No two moments are alike, so she picks what fits.',
      'In the coffee queue, she has six minutes.',
      'Walking home, she starts to wonder.',
      'No study time needed. It just fit in.',
    ]) {
      expect([...container.querySelectorAll('h2, p')].some((p) => p.textContent === line)).toBe(true);
    }
    expect(FAN.map(({ label, means }) => screen.getByRole('button', { name: `${label}: ${means}` }).textContent)).toEqual(FAN.map(({ label, means }) => label + means));
    expect(container.querySelector('#player-showcase')).not.toBeNull();
  });

  it('tells how you got to know a friend, and then a video, in words, in order', () => {
    const { container } = render(<GoodPartsSection />);
    const lines = [...container.querySelectorAll('h2, h2 ~ p')].map((line) => line.textContent);
    expect(lines).toEqual([
      'You know your best friend’s whole life.',
      'They never told it in order.',
      'Nobody kept track. It never felt like work.',
      'What if they’d started at birth?',
      'You’d never have made it through.',
      'That’s how long videos talk to you.',
      'Undone tells it like a friend.',
      'A bit here, a bit there. Undone keeps track.',
      'And before you know it, you’ve finished it.',
    ]);
  });

  it('plays what fits the moment that is picked', () => {
    vi.useFakeTimers();
    vi.stubGlobal('IntersectionObserver', class { constructor(private seen: (entries: { isIntersecting: boolean }[]) => void) {} observe() { this.seen([{ isIntersecting: true }]); } disconnect() {} });
    Object.assign(Element.prototype, { animate: vi.fn(), getAnimations: () => [] });
    const { container } = render(<ChoosingSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Awake at two in the morning' }));
    expect(container.querySelector('[data-phase]')!.getAttribute('data-phase')).toBe('spin');
    expect(screen.getByText('20 things she saved')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(8000); });
    expect(container.querySelector('[data-phase]')!.getAttribute('data-phase')).toBe('open');
    expect(screen.getByText('Something to wonder about')).toBeTruthy();
    expect(container.querySelector('h3')!.textContent).toBe('Listening for someone else');
    vi.useRealTimers();
  });

  it('shows one thing friends do at a time, and always has another nudge', () => {
    vi.useFakeTimers();
    render(<NeighboursSection />);
    const press = (name: string) => { fireEvent.click(screen.getByRole('button', { name })); act(() => { vi.advanceTimersByTime(3000); }); };
    const shown = () => ['30 minutes a day, this week', 'Black holes, the short version'].map((text) => Boolean(screen.getByText(text).closest('[data-on]')));
    press('Set a goal together');
    expect(shown()).toEqual([true, false]);
    expect(screen.getByText('They both kept it')).toBeTruthy();
    press('Read their notes');
    expect(shown()).toEqual([false, true]);
    press('Read their notes');
    expect(shown()).toEqual([false, false]);
    const said = () => document.querySelector('#community [data-from][data-on]')!.textContent;
    press('Nudge a friend');
    const first = said();
    press('Nudge a friend');
    expect(said()).not.toBe(first);
    vi.useRealTimers();
  });

  it('toggles FAQ accordion items accessibly', () => {
    render(<FaqClosingSection />);
    const first = screen.getByRole('button', { name: /What do I have to do\?/ });
    const second = screen.getByRole('button', { name: /What can I bring/ });
    const panelOf = (button: HTMLElement) => document.getElementById(button.getAttribute('aria-controls')!)!;
    expect(first.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(second);
    expect(first.getAttribute('aria-expanded')).toBe('false');
    expect(panelOf(first).getAttribute('aria-hidden')).toBe('true');
    expect(second.getAttribute('aria-expanded')).toBe('true');
    expect(panelOf(second).getAttribute('aria-hidden')).toBe('false');

    second.focus();
    fireEvent.keyDown(second, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(first);
  });

  it('peeks a neighbour window goal when clicked', () => {
    const { container } = render(<NeighboursSection />);
    const win = container.querySelector<HTMLElement>('[data-space="true"]')!;
    expect(win.hasAttribute('data-peek')).toBe(false);
    fireEvent.click(win);
    expect(win.hasAttribute('data-peek')).toBe(true);
    fireEvent.click(win);
    expect(win.hasAttribute('data-peek')).toBe(false);
  });
});
