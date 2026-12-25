import { expect, it, vi } from 'vitest';

const redirect = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ redirect }));

import BodyDoublingPage from '../page';

it('leads old links to the social page', () => {
  BodyDoublingPage();
  expect(redirect).toHaveBeenCalledWith('/social');
});
