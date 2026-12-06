// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { render, screen, cleanup } from '@testing-library/react';
import { StrikeHeadline } from '../StrikeHeadline';
import { Reveal } from '../Reveal';
import { FAQ_ITEMS } from '../../sections/FaqClosingSection/faqItems';
import { FaqClosingSection } from '../../sections/FaqClosingSection';

afterEach(() => cleanup());

describe('landing system primitives', () => {
  it('StrikeHeadline keeps both strings readable with a decorative-only ink', () => {
    const { container } = render(<StrikeHeadline problem="Courses expect two free hours." answer="Undone adapts." />);
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading.textContent).toBe('Courses expect two free hours. Undone adapts.');
    expect(screen.getByText('Courses expect two free hours.')).toBeTruthy();
    // The strike is a CSS background, so it adds no nodes to the accessibility tree.
    expect(container.querySelector('svg')).toBeNull();
  });

  it('renders finished state where IntersectionObserver is unavailable', () => {
    const { container } = render(
      <>
        <StrikeHeadline problem="A" answer="B" />
        <Reveal>content</Reveal>
      </>
    );
    expect(container.querySelector('.lx-strike')?.getAttribute('data-in')).toBe('true');
    expect(container.querySelector('[data-reveal]')?.getAttribute('data-in')).toBe('true');
  });
});

describe('FAQ structured data parity', () => {
  it('visible FAQ renders exactly the shared FAQ_ITEMS used by the JSON-LD', () => {
    render(<FaqClosingSection />);
    for (const item of FAQ_ITEMS) {
      expect(screen.getByRole('button', { name: item.question })).toBeTruthy();
      expect(screen.getByText(item.answer, { exact: true })).toBeTruthy();
    }
  });
});
