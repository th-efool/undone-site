// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionErrorBoundary } from '../SectionErrorBoundary';

const reportSpy = vi.fn();
vi.mock('@/src/client/feedback/site-failures', () => ({
  reportRuntimeError: (...args: unknown[]) => reportSpy(...args),
}));

function Bomb({ explode }: { explode: boolean }) {
  if (explode) throw new Error('boom-widget');
  return <div>Recovered widget</div>;
}

function Harness() {
  const [explode, setExplode] = useState(true);
  const [clicks, setClicks] = useState(0);
  return (
    <div>
      <button type="button" onClick={() => setClicks((c) => c + 1)}>
        Sibling button ({clicks})
      </button>
      <button type="button" onClick={() => setExplode(false)}>
        Fix child
      </button>
      <SectionErrorBoundary name="Notes panel">
        <Bomb explode={explode} />
      </SectionErrorBoundary>
    </div>
  );
}

describe('SectionErrorBoundary', () => {
  afterEach(() => {
    cleanup();
    reportSpy.mockClear();
  });

  it('isolates crashes so sibling UI stays interactive and retries cleanly', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Harness />);

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(/Notes panel couldn't load/i)).toBeTruthy();
    expect(reportSpy).toHaveBeenCalledTimes(1);

    // Sibling UI still works.
    const sibling = screen.getByRole('button', { name: /Sibling button/i });
    fireEvent.click(sibling);
    expect(screen.getByRole('button', { name: 'Sibling button (1)' })).toBeTruthy();

    // Fix underlying cause and retry section.
    fireEvent.click(screen.getByRole('button', { name: 'Fix child' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Recovered widget')).toBeTruthy();

    consoleError.mockRestore();
  });
});
