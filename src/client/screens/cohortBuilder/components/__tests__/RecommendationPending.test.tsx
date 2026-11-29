// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { RecommendationPending } from '../RecommendationPending';

describe('RecommendationPending Component', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders status feedback and cancel button without fake skeleton placeholder cards', () => {
    const onCancel = vi.fn();
    const { container } = render(<RecommendationPending query="Machine Learning" onCancel={onCancel} />);

    expect(screen.getByRole('heading', { name: 'Finding your people…' })).toBeTruthy();
    expect(screen.getByText(/Machine Learning/)).toBeTruthy();
    const statusBox = screen.getByRole('status');
    expect(statusBox.textContent).toContain('Searching for matching cohorts and creators right now…');

    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    fireEvent.click(cancelBtn);
    expect(onCancel).toHaveBeenCalledTimes(1);

    expect(container.querySelector('[class*="skeleton"]')).toBeNull();
    expect(container.querySelectorAll('[class*="shimmer"]').length).toBe(0);
  });

  it('omits Cancel when no onCancel is given and handles empty query fallback', () => {
    render(<RecommendationPending query="" />);
    expect(screen.getByText('A learning journey starts with your curiosity.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
});
