// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthStory } from '../authStory/AuthStory';

vi.stubGlobal('ResizeObserver', class {
  observe() {}
  disconnect() {}
});
vi.stubGlobal('matchMedia', () => ({ matches: false }));

afterEach(() => cleanup());

describe('AuthStory', () => {
  it('links the Undone wordmark back to / and lets visitors pick a playlist item', () => {
    const { container } = render(<AuthStory />);
    expect(screen.getByRole('link', { name: 'Undone' }).getAttribute('href')).toBe('/');

    const firstRow = container.querySelector('[class*="playlist"] [class*="row"]')!;
    fireEvent.click(firstRow);
    expect(container.textContent).toContain('What is Machine Learning?');
  });
});
