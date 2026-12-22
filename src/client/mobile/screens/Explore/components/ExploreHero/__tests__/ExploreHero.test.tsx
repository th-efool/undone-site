// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { ExploreHero } from '../ExploreHero';

describe('ExploreHero', () => {
  afterEach(() => {
    cleanup();
  });

  it('loads the hero art first and hides it from screen readers', () => {
    const { container } = render(<ExploreHero />);
    const art = container.querySelector('img');
    expect(art?.getAttribute('fetchpriority')).toBe('high');
    expect(art?.getAttribute('alt')).toBe('');
  });

  it('renders the headline and supporting line', () => {
    render(<ExploreHero />);
    expect(screen.getByRole('heading', { name: /sink down\s*the rabbit hole/i })).toBeTruthy();
    expect(screen.getByText('See how far your curiosity takes you.')).toBeTruthy();
  });
});
