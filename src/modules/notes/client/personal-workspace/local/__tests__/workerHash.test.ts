import { describe, it, expect } from 'vitest';
import { computeSha256 } from '@/src/modules/notes/shared/personal-workspace/serialization';
import { sha256Async } from '../workerHash';

describe('sha256Async', () => {
  it('matches computeSha256 for empty and short strings', async () => {
    expect(await sha256Async('')).toBe(computeSha256(''));
    expect(await sha256Async('undone-notes-payload')).toBe(computeSha256('undone-notes-payload'));
  });

  it('matches computeSha256 for payloads >= 32 KB', async () => {
    const large = 'x'.repeat(40 * 1024);
    const actual = await sha256Async(large);
    expect(actual).toHaveLength(64);
    expect(actual).toBe(computeSha256(large));
  });
});
