// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
}));
import {
  CoreFlipSection,
  PlayerShowcaseSection,
  SmartSegmentsSection,
  WhyFeedMattersSection,
  FlexibleOrderSection,
  EverydayMomentsSection,
  CompoundingPayoffSection,
  FaqClosingSection,
} from '..';

describe('Landing Continuation Sections (S1–S8)', () => {
  it('renders all eight sections with expected landmark IDs and headings', () => {
    const { container } = render(
      <>
        <CoreFlipSection />
        <PlayerShowcaseSection />
        <SmartSegmentsSection />
        <WhyFeedMattersSection />
        <FlexibleOrderSection />
        <EverydayMomentsSection />
        <CompoundingPayoffSection />
        <FaqClosingSection />
      </>
    );

    const expectedIds = [
      'core-flip',
      'player-showcase',
      'how-it-works',
      'why-the-feed',
      'flexible-order',
      'everyday-moments',
      'compounding-payoff',
      'faq',
    ];
    for (const id of expectedIds) {
      expect(container.querySelector(`section#${id}`)).not.toBeNull();
    }

    expect(screen.getByRole('heading', { name: /You saved it\. You never finished it\./i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /You finish a feed\. You quit a course\./i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Match your moment\./i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Undone turns your saved courses into a feed\./i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Hit a heavy lecture\? It comes back later\./i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Open it any time\. It knows what's next\./i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /The course you abandoned, finished\./i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'FAQ' })).toBeTruthy();
  });

  it('toggles S2 mood wheel buttons with aria-pressed', () => {
    render(<PlayerShowcaseSection />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBe(4);
    expect(buttons[1].getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(buttons[0]);
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[1].getAttribute('aria-pressed')).toBe('false');
  });

  it('toggles S8 FAQ accordion items accessibly', () => {
    render(<FaqClosingSection />);
    const firstQuestion = screen.getByRole('button', {
      name: /Do courses need to be designed as microlearning first\?/i,
    });
    expect(firstQuestion.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(firstQuestion);
    expect(firstQuestion.getAttribute('aria-expanded')).toBe('true');

    const panelId = firstQuestion.getAttribute('aria-controls');
    expect(panelId).toBeTruthy();
    const panel = document.getElementById(panelId!);
    expect(panel?.hasAttribute('hidden')).toBe(false);

    fireEvent.click(firstQuestion);
    expect(firstQuestion.getAttribute('aria-expanded')).toBe('false');
    expect(panel?.hasAttribute('hidden')).toBe(true);
  });
});
