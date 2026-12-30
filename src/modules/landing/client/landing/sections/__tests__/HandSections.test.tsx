// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { ChoosingSection, DayStorySection, GoodPartsSection, NeighboursSection, PileSection } from '..';
import { BEATS, beatAt, pieceBeat, restOf } from '../DayStorySection/beats';
import { SCENES } from '../DayStorySection/story';

class Observer { observe() {} unobserve() {} disconnect() {} }

/** An upright screen, with or without motion. */
const hold = (still = false) => vi.stubGlobal('matchMedia', (query: string) => ({
  matches: query.includes('aspect-ratio') || (still && query.includes('reduced-motion')),
  addEventListener() {}, removeEventListener() {},
}));

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('IntersectionObserver', Observer);
  hold();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('the story in beats', () => {
  it('lands every beat on its own resting place and shows each moment before its piece', () => {
    BEATS.forEach((_, beat) => expect(beatAt(restOf(beat))).toBe(beat));
    expect([beatAt(-1), beatAt(2)]).toEqual([0, BEATS.length - 1]);
    SCENES.slice(1).forEach((_, index) => {
      expect(BEATS[pieceBeat(index + 1) - 1]).toEqual({ kind: 'place', scene: index + 1 });
    });
  });
});

describe('landing sections held upright', () => {
  it('keeps one version, with the ids the menus link to', () => {
    const { container } = render(<><DayStorySection /><PileSection /><GoodPartsSection /><ChoosingSection /><NeighboursSection /></>);
    for (const id of ['how-it-works', 'player-showcase', 'the-pile', 'good-parts', 'why-the-feed', 'community']) {
      expect(container.querySelectorAll(`#${id}`)).toHaveLength(1);
    }
  });

  it('sends both versions from the server, for the stylesheet to choose', () => {
    expect(renderToString(<PileSection />).match(/id="the-pile"/g)).toHaveLength(2);
  });

  it('turns the pages with arrows when motion is off', () => {
    hold(true);
    const { container } = render(<DayStorySection />);
    const beat = () => container.querySelector('[data-beat]')!.getAttribute('data-beat');
    expect(beat()).toBe('pile');
    fireEvent.click(screen.getByRole('button', { name: 'On in the story' }));
    expect(beat()).toBe('long');
    fireEvent.click(screen.getByRole('button', { name: 'Back in the story' }));
    expect(beat()).toBe('pile');
  });

  it('brings the right piece when play is pressed and replays when dismissed', () => {
    const { container } = render(<ChoosingSection />);
    const first = container.querySelector('article')!;
    expect(first.hasAttribute('data-played')).toBe(false);
    fireEvent.click(within(first).getByRole('button', { name: /press play/i }));
    expect(first.hasAttribute('data-played')).toBe(true);
    fireEvent.click(within(first).getByRole('button', { name: /replay/i }));
    expect(first.hasAttribute('data-played')).toBe(false);
  });

  it('goes through the story of a friend with arrows when motion is off', () => {
    hold(true);
    const { container } = render(<GoodPartsSection />);
    const said = () => container.querySelector('h2[data-on], h2 ~ p[data-on]')!.textContent;
    expect(said()).toMatch(/whole life/);
    for (let n = 0; n < 6; n += 1) fireEvent.click(screen.getByRole('button', { name: 'On in the story' }));
    expect(said()).toMatch(/Undone tells it/);
  });
});
