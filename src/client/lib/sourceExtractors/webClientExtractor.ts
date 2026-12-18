import { sha256 } from '@/src/modules/cohort-builder/shared/cohort-builder/hash';
import type { ClientSourceExtraction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { INTAKE_LIMITS } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';

const BACK_MATTER_HEADING = /^(references|notes|citations|sources|bibliography|further reading|external links|see also|footnotes|works cited|notes and references|references and notes)$/i;

export interface WebExtractionOptions {
  maxChars?: number;
}

export async function extractWebClient(
  url: string,
  options: WebExtractionOptions = {}
): Promise<ClientSourceExtraction & { title: string; host: string; kind: 'web' | 'notion' }> {
  // Long pages are kept whole (up to the cohort text budget) and split into parts by `splitExtraction`.
  const maxChars = options.maxChars ?? INTAKE_LIMITS.totalTextBytes;

  // Fetch SSRF-safe HTML payload via stateless proxy
  const previewRes = await fetch(`/api/import/link-preview?url=${encodeURIComponent(url)}`);
  if (!previewRes.ok) {
    const errorData = await previewRes.json().catch(() => null);
    throw new Error(
      typeof errorData?.error === 'string' && errorData.error.length < 160 && !/[{}]|HTTP \d/.test(errorData.error)
        ? errorData.error
        : 'We couldn’t open that page. It may be private or need a login. Try “Paste text” instead.',
    );
  }

  const {
    title = 'Web Article',
    host = new URL(url).hostname,
    kind = 'web',
    content = '',
  } = await previewRes.json();

  let extractedText = '';
  const locations: Array<{ start: number; end: number }> = [];

  // Parse HTML directly with browser's native C++ DOMParser (zero worker threads!)
  if (typeof DOMParser !== 'undefined' && content) {
    const doc = new DOMParser().parseFromString(content, 'text/html');

    // Remove boilerplate elements
    const removeSelectors = ['script', 'style', 'nav', 'footer', 'header', 'aside', 'noscript', 'svg', 'iframe'];
    removeSelectors.forEach((sel) => {
      doc.querySelectorAll(sel).forEach((el) => el.remove());
    });

    const root = doc.querySelector('main') || doc.querySelector('article') || doc.body;

    const blockNodes = root.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, blockquote, pre');
    const seenTexts = new Set<string>();
    // Back matter (citations, link lists) is not learning material: skip it until the next heading
    // at the same or a higher level.
    let skipBelowLevel = 0;

    for (const node of Array.from(blockNodes)) {
      const text = node.textContent?.replace(/[\r\n\t]+/g, ' ').trim();
      const tag = node.tagName.toLowerCase();
      const level = /^h[1-6]$/.test(tag) ? Number(tag[1]) : 0;
      if (level) {
        if (skipBelowLevel && level > skipBelowLevel) continue;
        skipBelowLevel = text && BACK_MATTER_HEADING.test(text.replace(/\[edit\]$/i, '').trim()) ? level : 0;
        if (skipBelowLevel) continue;
      } else if (skipBelowLevel) continue;
      if (!text || text.length < 5 || seenTexts.has(text)) continue;
      seenTexts.add(text);

      let formatted = text;
      if (tag === 'h1') formatted = `# ${text}`;
      else if (tag === 'h2') formatted = `## ${text}`;
      else if (tag === 'h3') formatted = `### ${text}`;
      else if (tag === 'li') formatted = `• ${text}`;

      if (extractedText.length > 0) extractedText += '\n\n';
      const start = extractedText.length;
      extractedText += formatted;
      const end = extractedText.length;

      locations.push({ start, end });

      if (extractedText.length >= maxChars) {
        extractedText = extractedText.slice(0, maxChars);
        locations[locations.length - 1].end = extractedText.length;
        break;
      }
    }
  }

  if (!extractedText.trim()) throw new Error('We couldn’t find readable text on that page. It may need a login. Try “Paste text” instead.');

  const checksum = sha256(extractedText);

  return {
    title,
    host,
    kind,
    text: extractedText,
    locations,
    checksum,
    provenance: {
      parserVersion: 'web-client-dom-v1',
      rawChecksum: checksum,
      scope: 'main_article',
      finalUrl: url,
    },
  };
}

