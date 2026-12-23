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
      'Two hours on black holes. Everyone’s here for it.',
      'Here, she just presses play. And it’s just what she needed.',
      'Learning on your own, it’s easy to stop.',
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
      'On the bus, she’d rather look outside.',
      'In the coffee queue, she has six minutes.',
      'Walking home, she starts to wonder.',
      'On the sofa, she’s done being serious.',
      'No study time needed. It just fit in.',
    ]) {
      expect([...container.querySelectorAll('h2, p')].some((p) => p.textContent === line)).toBe(true);
    }
    expect(FAN.map(({ label, means }) => screen.getByRole('button', { name: `${label}: ${means}` }).textContent)).toEqual(FAN.map(({ label, means }) => label + means));
    expect(container.querySelector('#player-showcase')).not.toBeNull();
  });

  it('tells the lecture and what Undone makes of it in words, in order', () => {
    const { container } = render(<GoodPartsSection />);
    const lines = [...container.querySelectorAll('h2, h2 ~ p')].map((line) => line.textContent);
    expect(lines).toEqual([
      'Two hours on black holes. Everyone’s here for it.',
      'It starts with slide one. So people start to leave.',
      'The good part is an hour in. Nobody’s left to see it.',
      'Undone opens with the good part.',
      'Now you want to know more. So you keep going.',
      'And that’s the whole lecture. Everyone stayed.',
    ]);
    expect(screen.getByText(/a little about me|from the beginning/)).toBeTruthy();
  });

  it('chooses for the moment that is picked', () => {
    vi.useFakeTimers();
    render(<ChoosingSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Awake at two in the morning' }));
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.getByText(/who else is out there/).hasAttribute('data-on')).toBe(true);
    vi.useRealTimers();
  });

  it('tells what friends change in words, in order', () => {
    const { container } = render(<NeighboursSection />);
    expect([...container.querySelectorAll('h2, h2 ~ p')].map((line) => line.textContent)).toEqual([
      'Learning on your own, it’s easy to stop.',
      'By Thursday, her light is off.',
      'So this time she sends her friends the link.',
      'Same rabbit hole. Everyone in their own minutes.',
      'Stuck on something? Somebody’s just been there.',
      'The night she’d have skipped, somebody’s waiting.',
      'Thursday again, and every light is on.',
    ]);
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
