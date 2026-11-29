// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearIntakeDraft,
  draftForContent,
  persistTypingDraft,
  readIntakeDraft,
  readIntakeDraftRecord,
  readLegacyPrompt,
  saveIntakeDraft,
  submitIntake,
} from '../intake-draft';

const base = { requestId: '54103d7b-2709-4dd6-bb18-522f96b97241', prompt: 'Learn pottery', mode: 'search' as const };
const linkSource = {
  id: 'link-1', version: 1, label: 'Pottery basics', text: 'Wedging clay…', checksum: 'a'.repeat(64), state: 'ready' as const,
  input: { kind: 'web' as const, url: 'https://example.com/pottery' },
};
const fileSource = { id: 'file-1', version: 1, label: 'glazes.pdf', text: 'Glaze chemistry', checksum: 'b'.repeat(64), state: 'ready' as const };

beforeEach(() => {
  sessionStorage.clear();
  clearIntakeDraft();
});
afterEach(() => vi.restoreAllMocks());

describe('intake draft storage', () => {
  it('does not delete another owner’s draft; it is simply hidden', () => {
    saveIntakeDraft(base, 'owner-a');
    expect(readIntakeDraft('owner-b')).toBeNull();
    expect(readIntakeDraft('owner-a')?.prompt).toBe('Learn pottery');
  });

  it('storage full: keeps the prompt and link sources, and names the files to re-attach', () => {
    const realSet = Storage.prototype.setItem;
    let calls = 0;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      calls += 1;
      if (calls === 1) throw new DOMException('full', 'QuotaExceededError');
      return realSet.call(this, key, value);
    });
    const { dropped } = saveIntakeDraft({ ...base, sources: [linkSource, fileSource] }, 'owner-a');
    expect(dropped).toEqual(['glazes.pdf']);

    const stored = JSON.parse(sessionStorage.getItem('undone:cohort-intake')!);
    expect(stored.body.prompt).toBe('Learn pottery');
    expect(stored.body.sources.map((s: { id: string }) => s.id)).toEqual(['link-1']);
    expect(stored.dropped).toEqual(['glazes.pdf']);
    clearIntakeDraft(); // drop the in-memory copy to read what a reload would see
    sessionStorage.setItem('undone:cohort-intake', JSON.stringify(stored));
    const record = readIntakeDraftRecord('owner-a');
    expect(record?.draft.prompt).toBe('Learn pottery');
    expect(record?.dropped).toEqual(['glazes.pdf']);
  });

  it('keeps one request identity per content', () => {
    const first = draftForContent({ prompt: 'Learn pottery', mode: 'search' }, 'owner-a');
    saveIntakeDraft(first, 'owner-a');
    expect(draftForContent({ prompt: 'Learn pottery ', mode: 'search' }, 'owner-a').requestId).toBe(first.requestId);
    expect(draftForContent({ prompt: 'Learn pottery', mode: 'plan' }, 'owner-a').requestId).not.toBe(first.requestId);
  });

  it('typing drafts never mark the draft as submitted and keep a submitted flag on unchanged content', () => {
    persistTypingDraft({ prompt: 'Half typed', mode: 'search' }, null);
    expect(readIntakeDraftRecord()?.submitted).toBe(false);
    const draft = draftForContent({ prompt: 'Half typed', mode: 'search' }, null);
    saveIntakeDraft(draft, null, { submitted: true });
    persistTypingDraft({ prompt: 'Half typed', mode: 'search' }, null);
    expect(readIntakeDraftRecord()?.submitted).toBe(true);
  });

  it('migrates the retired landing-query keys once', () => {
    sessionStorage.setItem('undone:landing-query', 'old landing goal');
    expect(readLegacyPrompt()).toBe('old landing goal');
    expect(sessionStorage.getItem('undone:landing-query')).toBeNull();
  });
});

describe('submitIntake', () => {
  it('clears the draft after success', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ workspaceId: 'ws-1' }) });
    const result = await submitIntake(base, 'owner-a');
    expect(result).toEqual({ ok: true, workspaceId: 'ws-1' });
    expect(readIntakeDraft('owner-a')).toBeNull();
  });

  it('maps codes to plain messages and keeps the draft on failure', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ code: 'INVALID_INPUT' }) });
    const result = await submitIntake(base, 'owner-a');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.retryable).toBe(false);
      expect(result.message).not.toContain('INVALID_INPUT');
    }
    expect(readIntakeDraftRecord('owner-a')?.submitted).toBe(true);
  });

  it('turns a rate limit into a friendly, retryable message', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 429, text: async () => '' });
    const result = await submitIntake(base, 'owner-a');
    expect(result).toMatchObject({ ok: false, code: 'RATE_LIMITED', retryable: true });
  });
});
