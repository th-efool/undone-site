import { NextRequest } from 'next/server';
import { openWebSource, webSourceUrl } from '@/src/modules/cohort-builder/server/cohort-creation/materials/web-fetch';
import { tooMany } from '../limit';
import { devLogger } from '@/src/shared/lib/dev-logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_PREVIEW_BYTES = 512 * 1024; // 512 KB
const BLOCK_TAGS = new Set(['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'math', 'object', 'embed', 'noframes', 'noembed']);
const SELF_CLOSING_BLOCKS = new Set(['svg', 'embed']);

/** ASCII-only lowercasing preserving 1:1 code-unit length so slice indices never desync on Unicode chars like 'İ'. */
function toAsciiLower(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : input[i];
  }
  return out;
}

/** Linear-time stripper for non-content blocks with exact length-preserving matching. */
function stripNonContentBlocks(html: string): string {
  const lower = toAsciiLower(html);
  const out: string[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = lower.indexOf('<', i);
    if (lt === -1) {
      out.push(html.slice(i));
      break;
    }
    out.push(html.slice(i, lt));
    if (lower.startsWith('<!--', lt)) {
      const commentEnd = lower.indexOf('-->', lt + 4);
      i = commentEnd === -1 ? html.length : commentEnd + 3;
      continue;
    }
    let j = lt + 1;
    while (j < lower.length) {
      const ch = lower.charCodeAt(j);
      if (ch >= 97 && ch <= 122) j += 1;
      else break;
    }
    const tag = lower.slice(lt + 1, j);
    const nextCh = lower[j] ?? '';
    if (BLOCK_TAGS.has(tag) && (nextCh === '>' || nextCh === '/' || /\s/.test(nextCh))) {
      const openEnd = lower.indexOf('>', j);
      if (openEnd === -1) break;
      if (SELF_CLOSING_BLOCKS.has(tag) && lower[openEnd - 1] === '/') {
        i = openEnd + 1;
        continue;
      }
      const closeMarker = `</${tag}`;
      let closePos = lower.indexOf(closeMarker, openEnd + 1);
      while (closePos !== -1) {
        const afterClose = lower[closePos + closeMarker.length] ?? '';
        if (afterClose === '>' || afterClose === '/' || /\s/.test(afterClose)) {
          const closeEnd = lower.indexOf('>', closePos + closeMarker.length);
          i = closeEnd === -1 ? html.length : closeEnd + 1;
          break;
        }
        closePos = lower.indexOf(closeMarker, closePos + closeMarker.length);
      }
      if (closePos === -1) break;
    } else {
      out.push('<');
      i = lt + 1;
    }
  }
  return out.join('');
}

/** Linear-time `<title>` extractor (avoids quadratic regex backtracking on unclosed tags). */
function extractTitleLinear(html: string, fallback: string): string {
  const lower = toAsciiLower(html);
  const start = lower.indexOf('<title');
  if (start === -1) return fallback;
  const after = lower[start + 6] ?? '';
  if (after !== '>' && !/\s/.test(after)) return fallback;
  const openEnd = lower.indexOf('>', start + 6);
  if (openEnd === -1) return fallback;
  const close = lower.indexOf('</title', openEnd + 1);
  if (close === -1) return fallback;
  const inner = html.slice(openEnd + 1, close).replace(/[\r\n\t]+/g, ' ').trim();
  return inner ? inner.slice(0, 300) : fallback;
}

export async function GET(request: NextRequest) {
  const logger = devLogger.scoped('LinkPreviewRoute');
  const rawUrl = request.nextUrl.searchParams.get('url');

  if (!rawUrl || !rawUrl.trim()) {
    return Response.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  const url = rawUrl.trim();

  let targetUrl: URL;
  try {
    targetUrl = webSourceUrl(url);
  } catch (err: any) {
    return Response.json({ error: err.message || 'Invalid or restricted URL' }, { status: 400 });
  }

  const limited = await tooMany(request, 'lookup');
  if (limited) return limited;

  const host = targetUrl.hostname.toLowerCase();
  const isNotion = host.includes('notion.so') || host.includes('notion.site');
  const kind = isNotion ? 'notion' : 'web';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const webRes = await openWebSource(url, controller.signal);
    try {
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      for await (const chunk of webRes.bytes) {
        const buf = Buffer.from(chunk);
        const remaining = MAX_PREVIEW_BYTES - totalBytes;
        if (remaining <= 0) break;
        const slice = buf.byteLength > remaining ? buf.subarray(0, remaining) : buf;
        chunks.push(slice);
        totalBytes += slice.byteLength;
        if (totalBytes >= MAX_PREVIEW_BYTES) break;
      }

      // Strip heavy non-content blocks in linear time so unclosed tags cannot stall the event loop.
      const rawHtml = stripNonContentBlocks(Buffer.concat(chunks).toString('utf8'));

      // Extract title linearly so repeated unclosed `<title` tags cannot trigger ReDoS.
      const title = extractTitleLinear(rawHtml, targetUrl.hostname);

      const mediaType = webRes.mediaType || 'text/html';

      return Response.json(
        {
          url: targetUrl.href,
          title,
          host: targetUrl.hostname,
          kind,
          mediaType,
          content: rawHtml,
        },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
          },
        }
      );
    } finally {
      webRes.close();
    }
  } catch (err: any) {
    logger.warn(`Failed to preview link "${url}": ${err.message}`);
    return Response.json(
      { error: 'Failed to fetch link preview' },
      { status: 502 }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

