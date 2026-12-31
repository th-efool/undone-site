import { describe, expect, it } from 'vitest';
import { computeWeakEtag, etagMatches, jsonWithEtag } from '../etag';

describe('http etag helper', () => {
  it('computes deterministic weak SHA-256 ETags', () => {
    const a = computeWeakEtag(JSON.stringify({ ok: true, n: 1 }));
    const b = computeWeakEtag(JSON.stringify({ ok: true, n: 1 }));
    const c = computeWeakEtag(JSON.stringify({ ok: true, n: 2 }));

    expect(a).toMatch(/^W\/"[a-f0-9]{32}"$/);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('matches exact, weak/strong equivalent, comma-separated, and wildcard tags', () => {
    const tag = 'W/"abc123"';
    expect(etagMatches('W/"abc123"', tag)).toBe(true);
    expect(etagMatches('"abc123"', tag)).toBe(true);
    expect(etagMatches('"other", W/"abc123"', tag)).toBe(true);
    expect(etagMatches('*', tag)).toBe(true);
    expect(etagMatches('W/"different"', tag)).toBe(false);
    expect(etagMatches(null, tag)).toBe(false);
  });

  it('returns 200 with ETag on miss and 0-byte 304 on If-None-Match hit', async () => {
    const payload = { hello: 'world' };
    const first = jsonWithEtag(new Request('https://undone.one/api/test'), payload, {
      cacheControl: 'private, max-age=60, must-revalidate',
    });

    expect(first.status).toBe(200);
    expect(first.headers.get('vary')).toBe('Cookie');
    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();
    expect(await first.json()).toEqual(payload);

    const second = jsonWithEtag(
      new Request('https://undone.one/api/test', {
        headers: { 'if-none-match': etag! },
      }),
      payload,
      { cacheControl: 'private, max-age=60, must-revalidate' },
    );

    expect(second.status).toBe(304);
    expect(await second.text()).toBe('');
  });

  it('omits Vary: Cookie on public Cache-Control responses', () => {
    const res = jsonWithEtag(undefined, { public: true }, {
      cacheControl: 'public, max-age=60, s-maxage=300',
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('vary')).toBeNull();
  });
});
