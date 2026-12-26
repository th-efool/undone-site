// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hero } from '../Hero';
import { MOODS, SOURCES } from '../moods';

vi.mock('@/src/client/hooks/useTheme', () => ({ useTheme: () => ({}) }));
vi.mock('../Curtain', () => ({ Curtain: () => null }));
vi.mock('../components/HeaderNav', () => ({ HeaderNav: () => null }));
vi.mock('../components/FeaturedCohortsStrip', () => ({ FeaturedCohortsStrip: () => null }));

afterEach(cleanup);

describe('the hero', () => {
  it('shows the moods as pictures that are named only for screen readers', () => {
    render(<Hero />);
    const moods = within(screen.getByRole('group', { name: /right now i.m/i })).getAllByRole('button');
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

  it('leads to making a feed', () => {
    render(<Hero />);
    expect(screen.getByRole('link', { name: 'Make my feed' }).getAttribute('href')).toBe('/quest/start');
  });

  it('plays a piece its source really has', () => {
    for (const { source, piece } of MOODS) expect(piece).toBeLessThan(SOURCES[source].pieces);
  });
});
