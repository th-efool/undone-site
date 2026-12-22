// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';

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
  WhyFeedMattersSection,
  FlexibleOrderSection,
  EverydayMomentsSection,
  CompoundingPayoffSection,
  FaqClosingSection,
} from '..';

describe('Landing sections after the film', () => {
  it('renders every section with expected landmark IDs and headings', () => {
    const { container } = render(
      <>
        <DayStorySection />
        <WhyFeedMattersSection />
        <FlexibleOrderSection />
        <EverydayMomentsSection />
        <CompoundingPayoffSection />
        <FaqClosingSection />
      </>
    );

    const expectedIds = [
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

    expect(screen.getByRole('heading', { name: 'Courses expect two free hours.' })).toBeTruthy();
    expect(screen.getByText(/The secret wasn’t shorter videos\./i)).toBeTruthy();
    expect(screen.getByText(/Never stall out on a/i)).toBeTruthy();
    expect(screen.getByText(/Four moments that used to/i)).toBeTruthy();
    expect(screen.getByText(/Finish courses you put off/i)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'FAQ' })).toBeTruthy();
  });

  it('tells the whole story in words and offers a button for each moment', () => {
    const { container } = render(<DayStorySection />);
    for (const line of ['Undone makes it fit.', 'On a bus. Just listen.', 'Ten minutes. One that fits.', 'Curious. Go exploring.', 'Tired. Something lighter.', '26 minutes today. None of it planned.']) {
      expect([...container.querySelectorAll('p')].some((p) => p.textContent === line)).toBe(true);
    }
    const moments = within(screen.getByRole('group', { name: 'Pick a moment' })).getAllByRole('button');
    expect(moments.map((button) => button.textContent)).toEqual(['On a bus', '10 minutes', 'Curious', 'Tired']);
    expect(container.querySelector('#player-showcase')).not.toBeNull();
  });

  it('toggles FAQ accordion items accessibly', () => {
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
