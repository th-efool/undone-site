/** The small HTML a note is kept in: cleaning it, reading its lines, and going to and from Markdown. Needs a DOM. */
import { toTex } from './maths';

const KEPT: Record<string, string> = {
  B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', DEL: 's', STRIKE: 's', MARK: 'mark', CODE: 'code',
  UL: 'ul', OL: 'ol', LI: 'li', H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', P: 'div', DIV: 'div', PRE: 'div',
  TR: 'div', BLOCKQUOTE: 'blockquote', BR: 'br', HR: 'hr', A: 'a',
};
const BLOCK = /^(DIV|P|UL|OL|H\d|BLOCKQUOTE|PRE|TABLE|TBODY|SECTION|ARTICLE|MAIN|HEADER|TR|HR)$/;
/** A link to another page, or to one note on it. */
export const PAGE_LINK = /^undone:page\/([\w-]+)(?:#([\w-]+))?$/;
const DROPPED = /^(SCRIPT|STYLE|META|TITLE|HEAD|TEMPLATE|IFRAME|OBJECT)$/;

export const escapeHtml = (text: unknown): string =>
  String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const toDom = (html: string): HTMLElement =>
  new DOMParser().parseFromString(`<body>${html || ''}`, 'text/html').body;

/** Keeps only the tags a note can have, with no attributes but safe links. Anything pasted or synced goes through it. */
export function clean(html: string): string {
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml((node as Text).data.replace(/\u200b/g, ''));
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    if (DROPPED.test(el.tagName)) return '';
    if (el.classList.contains('math')) return `<span class="math">${escapeHtml(el.dataset.src || el.textContent)}</span>`;
    const inner = [...el.childNodes].map(walk).join('');
    const tag = KEPT[el.tagName];
    if (!tag) return inner + (el.tagName === 'TD' ? ' ' : '');
    if (tag === 'br' || tag === 'hr') return `<${tag}>`;
    if (tag === 'div' && [...el.children].some((child) => BLOCK.test(child.tagName))) return inner;
    if (tag === 'li' && !inner.trim()) return '';
    if (tag === 'a') {
      const href = el.getAttribute('href') ?? '';
      if (PAGE_LINK.test(href)) return `<a href="${href}">${inner}</a>`;
      return /^(https?:|mailto:)/i.test(href) ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${inner}</a>` : inner;
    }
    const from = tag === 'ol' ? Number(el.getAttribute('start')) : 0;
    const named = (name: string) => (el.classList.contains(name) ? ` class="${name}"` : '');
    const kind =
      tag === 'mark' ? named('hot') || named('ask') : tag === 'blockquote' ? named('box') : /^h\d$/.test(tag) ? named('shut') : from > 1 ? ` start="${Math.floor(from)}"` : tag === 'ul' && el.classList.contains('tasks') ? ' class="tasks"' : tag === 'li' && el.classList.contains('done') ? ' class="done"' : '';
    return `<${tag}${kind}>${inner}</${tag}>`;
  };
  let out = '';
  let line = '';
  for (const node of toDom(html).childNodes) {
    const part = walk(node);
    if (!part.trim() && node.nodeType === Node.TEXT_NODE) continue;
    if (node.nodeType === Node.ELEMENT_NODE && BLOCK.test((node as Element).tagName)) {
      if (line) out += `<div>${line}</div>`;
      line = '';
      out += part;
    } else line += part;
  }
  return out + (line && `<div>${line}</div>`);
}

const leaves = (html: string): Element[] => {
  const out: Element[] = [];
  const walk = (parent: Element) => {
    for (const child of parent.children) {
      if (/^(UL|OL)$/.test(child.tagName)) walk(child);
      else out.push(child);
    }
  };
  walk(toDom(html));
  return out;
};

/** The words of a note, one entry per line. */
export const linesOf = (html: string): string[] =>
  leaves(html).map((el) => (el.textContent ?? '').trim()).filter(Boolean);

/** The same, with highlights kept as `==word==`, for study cards. */
export const markedLines = (html: string): string[] =>
  leaves(html).map((el) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll('mark:not(.hot, .ask)').forEach((mark) => mark.replaceWith(`==${mark.textContent}==`));
    return (copy.textContent ?? '').trim();
  }).filter(Boolean);

/** `**bold**`, `*italic*`, `` `code` ``, `~~gone~~`, `==marked==`, `[a](https://b)` and `$maths$`, as HTML. */
export function inline(text: string): string {
  const rules: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
    [/`([^`\ufeff]+)`/, (m) => `<code>${escapeHtml(m[1])}</code>`],
    [/\$(?=\S)([^$\n]*?[^$\s])\$(?!\d)/, (m) => `<span class="math">${escapeHtml(m[1])}</span>`],
    [/\[([^\]\ufeff]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/, (m) => `<a href="${escapeHtml(m[2])}" target="_blank" rel="noopener">${inline(m[1])}</a>`],
    [/\*\*\*(?=\S)([^*]+?)(?<=\S)\*\*\*/, (m) => `<b><i>${inline(m[1])}</i></b>`],
    [/(?<!\w)__(?=\S)(.+?)(?<=\S)__(?!\w)/, (m) => `<b>${inline(m[1])}</b>`],
    [/\*\*(?=\S)(.+?)(?<=\S)\*\*/, (m) => `<b>${inline(m[1])}</b>`],
    [/(?<![\w*])\*(?=[^\s*])([^*]+?)(?<=\S)\*(?![\w*])/, (m) => `<i>${inline(m[1])}</i>`],
    [/(?<![\w_])_(?=[^\s_])([^_]+?)(?<=\S)_(?![\w_])/, (m) => `<i>${inline(m[1])}</i>`],
    [/~~(?=\S)(.+?)(?<=\S)~~/, (m) => `<s>${inline(m[1])}</s>`],
    [/==(?=\S)([^=]+?)(?<=\S)==/, (m) => `<mark${m[1][0] === '!' ? ' class="hot"' : m[1][0] === '?' ? ' class="ask"' : ''}>${inline(m[1].replace(/^[!?]/, ''))}</mark>`],
  ];
  let first: { m: RegExpMatchArray; html: string } | null = null;
  for (const [pattern, make] of rules) {
    const m = text.match(pattern);
    if (m && (!first || m.index! < first.m.index!)) first = { m, html: make(m) };
  }
  if (!first) return escapeHtml(text);
  const { m, html } = first;
  return escapeHtml(text.slice(0, m.index)) + html + inline(text.slice(m.index! + m[0].length));
}

/** Markdown, or just text, as a note. */
export function fromMarkdown(text: string): string {
  let out = '';
  let list: 'ul' | 'ol' | 'tasks' | null = null;
  let code = false;
  const close = () => {
    if (list) out += list === 'ol' ? '</ol>' : '</ul>';
    list = null;
  };
  const item = (kind: NonNullable<typeof list>, html: string, done = false, from = 1) => {
    if (list !== kind) {
      close();
      out += kind === 'tasks' ? '<ul class="tasks">' : from > 1 ? `<ol start="${from}">` : `<${kind}>`;
      list = kind;
    }
    out += `<li${done ? ' class="done"' : ''}>${html}</li>`;
  };
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (/^\s*```/.test(line)) {
      close();
      code = !code;
      continue;
    }
    if (code) {
      out += `<div><code>${escapeHtml(line) || ' '}</code></div>`;
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^\s*(?:[-*+]\s+)?\[( |x|X)?\]\s+(.+)/))) item('tasks', inline(m[2]), /x/i.test(m[1] ?? ''));
    else if ((m = line.match(/^\s*[-*+•]\s+(.+)/)) && !/^\s*([-*])(\s*\1){2,}\s*$/.test(line)) item('ul', inline(m[1]));
    else if ((m = line.match(/^\s*(\d+)[.)]\s+(.+)/))) item('ol', inline(m[2]), false, +m[1]);
    else {
      close();
      if ((m = line.match(/^(#{1,6})\s+(.+)/))) out += `<h${Math.min(3, m[1].length)}>${inline(m[2])}</h${Math.min(3, m[1].length)}>`;
      else if ((m = line.match(/^>\s?\[!\w+\]\s*(.*)/))) out += `<blockquote class="box">${inline(m[1]) || '<br>'}</blockquote>`;
      else if ((m = line.match(/^>\s?(.*)/))) out += `<blockquote>${inline(m[1]) || '<br>'}</blockquote>`;
      else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) out += '<hr>';
      else if (line.trim()) out += `<div>${inline(line)}</div>`;
    }
  }
  close();
  return out;
}

const inlineMarkdown = (parent: Node): string =>
  [...parent.childNodes].map((node) => {
    if (node.nodeType === Node.TEXT_NODE) return (node as Text).data;
    const el = node as HTMLElement;
    const inner = inlineMarkdown(el);
    if (el.classList.contains('math')) return `$${toTex(el.textContent ?? '')}$`;
    switch (el.tagName) {
      case 'B': return `**${inner}**`;
      case 'I': return `*${inner}*`;
      case 'S': return `~~${inner}~~`;
      case 'MARK': return `==${el.classList.contains('hot') ? '!' : el.classList.contains('ask') ? '?' : ''}${inner}==`;
      case 'CODE': return `\`${inner}\``;
      case 'A': return PAGE_LINK.test(el.getAttribute('href') ?? '') ? `[[${inner}]]` : `[${inner}](${el.getAttribute('href')})`;
      case 'BR': return '\n';
      case 'UL': case 'OL': return `\n${listMarkdown(el, 1)}`;
      default: return inner;
    }
  }).join('');

const listMarkdown = (list: Element, depth: number): string =>
  [...list.children].map((li, index) => {
    const mark = list.tagName === 'OL' ? `${index + (Number(list.getAttribute('start')) || 1)}. ` : list.classList.contains('tasks') ? `- [${li.classList.contains('done') ? 'x' : ' '}] ` : '- ';
    return '  '.repeat(depth) + mark + inlineMarkdown(li);
  }).join('\n');

/** Lines under a folded heading are left out of sight until it is opened. */
export function foldLines(html: string): string {
  if (!html.includes('class="shut"')) return html;
  const dom = toDom(html);
  for (const heading of dom.querySelectorAll(':scope > .shut')) {
    for (let next = heading.nextElementSibling; next && !(/^H\d$/.test(next.tagName) && next.tagName <= heading.tagName); next = next.nextElementSibling) next.classList.add('ut-hid');
  }
  return dom.innerHTML;
}

/** A short first line is the title of a note. */
export const isTitle = (text: string) => text.length <= 70;

export function toMarkdown(html: string): string {
  const blocks = [...toDom(html).children];
  return blocks.map((el, index) => {
    const text = inlineMarkdown(el);
    if (/^(UL|OL)$/.test(el.tagName)) return listMarkdown(el, 0);
    if (el.tagName === 'HR') return '---';
    if (el.tagName === 'BLOCKQUOTE') return `> ${el.classList.contains('box') ? '[!NOTE] ' : ''}${text}`;
    if (/^H[1-3]$/.test(el.tagName)) return `${'#'.repeat(+el.tagName[1])} ${text}`;
    if (index === 0 && blocks.length > 1 && isTitle(el.textContent ?? '')) return `## ${text}`;
    return text;
  }).join('\n\n');
}
