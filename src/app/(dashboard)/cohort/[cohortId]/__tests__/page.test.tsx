import { describe, it, expect, vi } from 'vitest';

import CohortPage from '../page';
import { permanentRedirect } from 'next/navigation';

vi.mock('next/navigation', () => ({
  permanentRedirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

describe('Cohort root page', () => {
  it('permanently redirects to /cohort/[cohortId]/overview', async () => {
    await expect(CohortPage({ params: Promise.resolve({ cohortId: 'cohort-xyz' }) })).rejects.toThrow('NEXT_REDIRECT');
    expect(permanentRedirect).toHaveBeenCalledWith('/cohort/cohort-xyz/overview');
  });
});
