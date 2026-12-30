// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hero } from '../Hero';
import { MOODS, SOURCES } from '../moods';
import { STEPS } from '../useStory';

vi.mock('@/src/client/hooks/useTheme', () => ({ useTheme: () => ({}) }));
vi.mock('../../pageOpen', () => ({ whenOpen: (run: () => void) => { run(); return () => {}; } }));
vi.mock('../Curtain', () => ({ Curtain: () => null }));
vi.mock('../components/HeaderNav', () => ({ HeaderNav: () => null }));
vi.mock('../components/FeaturedCohortsStrip', () => ({ FeaturedCohortsStrip: () => null }));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const scene = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-act]')!.dataset.act;

describe('the hero', () => {
  it('shows the moods as pictures that are named only for screen readers', () => {
    render(<Hero />);
    const moods = within(screen.getByRole('group', { name: /right now i.m/i })).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'));
    expect(moods.map((button) => button.getAttribute('aria-label'))).toEqual(MOODS.map(({ label }) => label));
    for (const button of moods) expect(button.textContent).toBe('');
  });

  it('swaps the reason and the piece when a mood is pressed', () => {
    const { container } = render(<Hero />);
    for (const { label, why, lesson } of MOODS) {
      const button = screen.getByRole('button', { name: label });
      fireEvent.click(button);
      expect(button.getAttribute('aria-pressed')).toBe('true');
      expect(container.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
      expect(container.querySelector('[aria-live]')!.textContent).toBe(why.join(''));
      expect(container.textContent).toContain(lesson.title);
    }
  });

  it('tells the whole story without a click, then starts again', () => {
    vi.useFakeTimers();
    const { container } = render(<Hero />);
    const told = STEPS.map(({ ms }) => {
      const now = scene(container);
      act(() => { vi.advanceTimersByTime(ms); });
      return now;
    });
    expect(told).toEqual(STEPS.map((step) => step.act));
    expect(scene(container)).toBe('pile');
    expect(told.filter((name) => name === 'play')).toHaveLength(MOODS.length);
  });

  it('holds still while paused and carries on from there', () => {
    vi.useFakeTimers();
    const { container } = render(<Hero />);
    act(() => { vi.advanceTimersByTime(STEPS[0].ms - 1000); });
    fireEvent.click(screen.getByRole('button', { name: 'Pause the example' }));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(scene(container)).toBe('pile');
    fireEvent.click(screen.getByRole('button', { name: 'Play the example' }));
    act(() => { vi.advanceTimersByTime(999); });
    expect(scene(container)).toBe('pile');
    act(() => { vi.advanceTimersByTime(1); });
    expect(scene(container)).toBe('cut');
  });

  it('only reads out what somebody asked for', () => {
    const { container } = render(<Hero />);
    expect(container.querySelector('[aria-live]')!.getAttribute('aria-live')).toBe('off');
    fireEvent.click(screen.getByRole('button', { name: MOODS[1].label }));
    expect(container.querySelector('[aria-live]')!.getAttribute('aria-live')).toBe('polite');
  });

  it('shows one piece, standing still, to people who asked for less motion', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { container } = render(<Hero />);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(scene(container)).toBe('play');
    expect(container.textContent).toContain(MOODS[0].lesson.title);
    expect(screen.queryByRole('button', { name: 'Pause the example' })).toBeNull();
  });

  it('leads to making a feed', () => {
    render(<Hero />);
    expect(screen.getByRole('link', { name: 'Make my feed' }).getAttribute('href')).toBe('/quest/start');
  });

  it('plays a piece its source really has', () => {
    for (const { source, piece } of MOODS) expect(piece).toBeLessThan(SOURCES[source].pieces);
  });

  it('moves between moods with Left and Right arrow keys', () => {
    render(<Hero />);
    const first = screen.getByRole('button', { name: MOODS[0].label });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: MOODS[1].label }).getAttribute('aria-pressed')).toBe('true');
  });
});
