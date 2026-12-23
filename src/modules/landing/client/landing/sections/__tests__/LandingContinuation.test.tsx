// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';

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
      'The best part is an hour in. By then, everyone’s left.',
      'Here, she just presses play. And it’s just what she needed.',
      'Some things stick better with friends.',
      'Good to know',
    ]) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
  });

  it('tells the whole story in words and offers a button for each channel', () => {
    const { container } = render(<DayStorySection />);
    for (const line of [
      'Finish anything long, a little at a time.',
      'Undone breaks it up. Now each bit takes minutes.',
      'No two moments are alike, so she picks what fits.',
      'On the bus, her book reads itself.',
      'In the coffee queue, she has six minutes.',
      'Walking home, she starts to wonder.',
      'On the sofa, she wants something fun.',
      'No study time needed. It just fit in.',
    ]) {
      expect([...container.querySelectorAll('h2, p')].some((p) => p.textContent === line)).toBe(true);
    }
    const moments = within(screen.getByRole('group', { name: 'Pick what you are in the mood for' })).getAllByRole('button');
    expect(moments.map((button) => button.textContent)).toEqual(['Listen', 'Quick', 'Explore', 'Spark']);
    expect(container.querySelector('#player-showcase')).not.toBeNull();
  });

  it('plays the long video with the slider and jumps with the button', () => {
    render(<GoodPartsSection />);
    const slider = screen.getByRole('slider', { name: 'Play the long video' });
    fireEvent.change(slider, { target: { value: '0' } });
    expect(slider.getAttribute('aria-valuetext')).toBe('0:00:00');
    expect(screen.getByText(/a little about me/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip to the good part' }));
    expect(slider.getAttribute('aria-valuetext')).toBe('1:12:40');
  });

  it('chooses for the moment that is picked', () => {
    vi.useFakeTimers();
    render(<ChoosingSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Awake at two in the morning' }));
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.getByText(/who else is out there/).hasAttribute('data-on')).toBe(true);
    vi.useRealTimers();
  });

  it('shows what friends can do together', () => {
    render(<NeighboursSection />);
    const ways = within(screen.getByRole('group', { name: 'What friends can do together' }));
    fireEvent.click(ways.getByRole('button', { name: 'Help each other' }));
    expect(ways.getByRole('button', { name: 'Help each other' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/share one group chat/)).toBeTruthy();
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
  });
});
