import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';

export function computeWeakEtag(payload: string): string {
  const hash = createHash('sha256').update(payload).digest('hex').slice(0, 32);
  return `W/"${hash}"`;
}

function normalizeTag(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
}

export function etagMatches(ifNoneMatch: string | null | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const target = normalizeTag(etag);
  return ifNoneMatch
    .split(',')
    .some((candidate) => {
      const clean = candidate.trim();
      return clean === '*' || normalizeTag(clean) === target;
    });
}

export interface JsonWithEtagOptions {
  cacheControl: string;
  status?: number;
  extraHeaders?: Record<string, string>;
}

/**
 * Serializes `data` once, attaches a deterministic SHA-256 weak ETag,
 * and returns a 0-byte 304 Not Modified when `If-None-Match` matches.
 */
export function jsonWithEtag(
  request: Request | undefined,
  data: unknown,
  options: JsonWithEtagOptions,
): NextResponse {
  const body = JSON.stringify(data);
  const etag = computeWeakEtag(body);

  const headers: Record<string, string> = {
    'Cache-Control': options.cacheControl,
    ETag: etag,
    ...(options.cacheControl.trimStart().startsWith('private') ? { Vary: 'Cookie' } : {}),
    ...options.extraHeaders,
  };

  if (etagMatches(request?.headers.get('if-none-match'), etag)) {
    return new NextResponse(null, { status: 304, headers });
  }

  return new NextResponse(body, {
    status: options.status ?? 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...headers,
    },
  });
}
