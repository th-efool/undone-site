/** Getting things off the page: a picture, a poster, a printed document, Markdown. */
import katex from 'katex';
import 'katex/contrib/mhchem';
import { toTex } from './maths';
import { escapeHtml, isTitle, toDom } from './richtext';
import { cardMore, cardTitle } from './cards';
import type { Box } from './links';
import { drawLine } from './pen';
import { chartSvg, plotSvg } from './plot';
import { cellValue, footRow } from './sheet';
import { HUES, INK, tileMarkdown, tileTitle, type Tile } from './tile';

export type { Box };

const typeset = new Map<string, string>();
export function mathHtml(source: string): string {
  let html = typeset.get(source);
  if (html === undefined) {
    try {
      html = source ? katex.renderToString(`\\displaystyle ${toTex(source)}`, { throwOnError: false, trust: false }) : '';
    } catch {
      html = escapeHtml(source);
    }
    if (typeset.size > 500) typeset.clear();
    typeset.set(source, html);
  }
  return `<span class="ut-math math" data-src="${escapeHtml(source)}" contenteditable="false">${html || '<i>formula</i>'}</span>`;
}

export const withMaths = (html: string) =>
  html.replace(/<span class="math">([^<]*)<\/span>/g, (_, source) => mathHtml(toDom(source).textContent ?? ''));

export const inkSvg = (paths: readonly string[], box: string, width = 4) =>
  `<svg viewBox="${box}" fill="none" stroke="${INK}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${paths.map((line) => drawLine(line, 1, width)).join('')}</svg>`;

export function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 20_000);
}

const asDataUrl = async (url: string) => {
  if (url.startsWith('data:')) return url;
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read a picture.'));
    reader.readAsDataURL(blob);
  });
};

/** The styles the page uses, with its fonts inside: a picture made from HTML cannot load anything. */
async function ownStyles(maths: boolean): Promise<string> {
  const out: string[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // Another site's sheet.
    }
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule && (/\.(ut|k-|far)/.test(rule.selectorText) || (maths && rule.selectorText.includes('.katex')))) out.push(rule.cssText);
      if (rule instanceof CSSFontFaceRule) {
        const family = rule.style.getPropertyValue('font-family');
        if (!/manrope/i.test(family) && !(maths && /katex/i.test(family))) continue;
        const range = rule.style.getPropertyValue('unicode-range');
        if (range && !/U\+0?0?00-0?0?FF/i.test(range)) continue; // Latin only, or the picture gets very heavy.
        const url = rule.cssText.match(/url\("?([^")]+)"?\)/)?.[1];
        if (!url) continue;
        try {
          out.push(rule.cssText.replace(/src:[^;]+;/, `src: url(${await asDataUrl(new URL(url, sheet.href ?? location.href).href)});`));
        } catch { /* The picture is made with the next best font. */ }
      }
    }
  }
  return out.join('\n');
}

export async function toPicture(root: HTMLElement, world: HTMLElement, ids: ReadonlySet<string>, box: Box, boxes: ReadonlyMap<string, Box>, poster: boolean): Promise<Blob> {
  const pad = 40;
  const [w, h] = [box.w + pad * 2, box.h + pad * 2];
  const scale = Math.min(2, 12_000 / Math.max(w, h), Math.sqrt(6e7 / (w * h)));
  const holder = document.createElement('div');
  holder.className = poster ? 'far' : '';
  holder.style.cssText = `position:absolute;left:${pad - box.x}px;top:${pad - box.y}px`;
  for (const node of world.children as HTMLCollectionOf<HTMLElement>) {
    const id = node.dataset.id;
    if (id && !ids.has(id)) continue;
    if (node.matches('.ut-areas')) {
      const spaces = node.cloneNode(true) as HTMLElement;
      spaces.style.setProperty('--az', '1');
      spaces.querySelectorAll<HTMLElement>('[data-area]').forEach((one) => { if (!ids.has(one.dataset.area!)) one.remove(); });
      holder.append(spaces);
      continue;
    }
    if (node.matches('.ut-links')) {
      const lines = node.cloneNode(true) as HTMLElement;
      lines.querySelectorAll<SVGElement>('[data-link]').forEach((line) => { if (!line.dataset.link!.replace(/^@/, '').split('|').every((end) => ids.has(end))) line.remove(); });
      holder.append(lines);
      continue;
    }
    if (!id) {
      const [x, y] = [parseFloat(node.style.left), parseFloat(node.style.top)];
      if (![...ids].some((one) => { const b = boxes.get(one)!; return x < b.x + b.w + 2 && b.x < x + 16 && y < b.y + b.h + 2 && b.y < y + 16; })) continue;
    }
    const copy = node.cloneNode(true) as HTMLElement;
    copy.classList.remove('sel');
    copy.querySelectorAll('.ut-add,.katex-mathml').forEach((el) => el.remove());
    copy.querySelectorAll('.ut-more').forEach((el) => { el.textContent = ''; });
    for (const img of copy.querySelectorAll('img')) img.src = await asDataUrl(img.src);
    holder.append(copy);
  }
  const page = document.createElement('div');
  page.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  page.className = 'ut';
  const family = getComputedStyle(root).fontFamily;
  page.style.cssText = `position:relative;width:${w}px;height:${h}px;font-family:${family.replace(/"/g, "'")}`;
  const style = document.createElement('style');
  style.textContent = await ownStyles(Boolean(holder.querySelector('.katex')));
  page.append(style, holder);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}">` +
    `<foreignObject width="${w}" height="${h}">${new XMLSerializer().serializeToString(page)}</foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  await new Promise((resolve) => setTimeout(resolve, 150)); // Fonts inside the picture settle after it decodes.
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Too large'))), 'image/png'));
}

/** The notes each one is linked to, by name, whichever end the link was drawn from. */
function relatedNames(groups: readonly Tile[][]): Map<string, string[]> {
  const all = new Map(groups.flat().map((tile) => [tile.id, tile]));
  const names = new Map<string, string[]>();
  const add = (tile: Tile, other: Tile, label?: string) => {
    const name = tileTitle(other);
    if (name) names.set(tile.id, [...(names.get(tile.id) ?? []), label ? `${name} (${label})` : name]);
  };
  for (const tile of all.values()) for (const link of tile.links ?? []) {
    const other = all.get(link.to);
    if (!other) continue;
    add(tile, other, link.label);
    add(other, tile, link.label);
  }
  return names;
}

/** Everything as one document, group by group. `full` has pictures and typeset maths, for print; otherwise it is for pasting. */
export function toHtml(groups: readonly Tile[][], full: boolean, picture: (tile: Tile) => string): string {
  const say = (text: string) => escapeHtml(text);
  const part = (tile: Tile, first: boolean): string => {
    switch (tile.k) {
      case 'text': {
        const body = toDom(tile.html ?? '');
        const top = body.firstElementChild;
        if (top?.tagName === 'DIV' && isTitle(top.textContent ?? '') && (first || body.children.length > 1)) {
          const title = document.createElement(first ? 'h1' : 'h2');
          title.append(...top.childNodes);
          top.replaceWith(title);
        }
        body.querySelectorAll('.tasks li').forEach((li) => li.prepend(li.classList.contains('done') ? '☑ ' : '☐ '));
        return full ? withMaths(body.innerHTML) : body.innerHTML;
      }
      case 'table':
        return `<h2>${say(tile.title ?? '')}</h2><table>${tile.rows!.map((row, y) => `<tr>${row.map((_, x) => `<${y ? 'td' : 'th'}>${say(cellValue(tile.rows!, y, x))}</${y ? 'td' : 'th'}>`).join('')}</tr>`).join('')}${footRow(tile.rows!, tile.heads).map((row) => `<tr>${row.map((cell) => `<td><b>${say(cell)}</b></td>`).join('')}</tr>`).join('')}</table>${full && tile.chart ? `<figure class="sk" style="--deep:${HUES[tile.hue][0]};--bg:#fff">${chartSvg(tile.rows!, 420) ?? ''}</figure>` : ''}`;
      case 'plot':
        return full ? `<figure class="sk">${plotSvg(tile.plot!, 480, 300)}<figcaption>${mathHtml(tileTitle(tile))}</figcaption></figure>` : `<p>${say(tileTitle(tile))}</p>`;
      case 'board':
        return `<h2>${say(tile.title ?? '')}</h2>${tile.cols!.map((col) => `<h3>${say(col.n)}</h3><ul>${col.cards.map((card) => {
          const { steps, notes } = cardMore(card);
          return `<li>${say(cardTitle(card))}${steps.length ? `<ul>${steps.map((one) => `<li>${one.done ? '☑' : '☐'} ${say(one.text)}</li>`).join('')}</ul>` : ''}${notes ? `<br>${say(notes).replace(/\n/g, '<br>')}` : ''}</li>`;
        }).join('')}</ul>`).join('')}`;
      case 'link': {
        const href = /^https?:\/\//i.test(tile.url ?? '') ? tile.url! : '';
        return href
          ? `<p><a href="${say(href)}">${say(tile.cap || href)}</a></p>`
          : `<p>${say(tile.cap || tile.url || '')}</p>`;
      }
      case 'area':
        return `<h1>${say(tile.title ?? '')}</h1>`;
      case 'file':
        return `<p>${say(tile.cap ?? '')} (${say(tile.name ?? '')})</p>`;
      default: {
        if (!full) return tile.cap ? `<p><i>Picture: ${say(tile.cap)}</i></p>` : '';
        const box = `0 0 ${tile.iw} ${tile.iw! / tile.ar!}`;
        const drawing = tile.ink?.length ? inkSvg(tile.ink, box, (4 * tile.iw!) / tile.w) : '';
        const shown = tile.k === 'image' ? `<div class="fig"><img src="${say(picture(tile))}">${drawing}</div>` : `<div class="sk">${drawing}</div>`;
        return `<figure>${shown}<figcaption>${say(tile.cap ?? '')}</figcaption></figure>`;
      }
    }
  };
  const names = relatedNames(groups);
  const related = (tile: Tile) => (names.has(tile.id) ? `<p><i>Related: ${say(names.get(tile.id)!.join(', '))}</i></p>` : '');
  return groups.map((group) => `<section>${group.map((tile, index) => part(tile, index === 0) + related(tile)).join('')}</section>`).join('');
}

export const groupsToMarkdown = (name: string, groups: readonly Tile[][], names = relatedNames(groups)) =>
  `# ${name}\n\n${groups.map((group) => group.map((tile) => [tileMarkdown(tile), names.has(tile.id) ? `Related: ${names.get(tile.id)!.join(', ')}` : ''].filter(Boolean).join('\n\n')).filter(Boolean).join('\n\n')).join('\n\n---\n\n')}\n`;

export async function printPage(name: string, html: string) {
  const page = document.createElement('div');
  page.className = 'ut-print';
  page.innerHTML = `<header>${escapeHtml(name)}</header>${html}`;
  document.body.append(page);
  await Promise.all([...page.querySelectorAll('img')].map((img) => img.decode().catch(() => undefined)));
  addEventListener('afterprint', () => page.remove(), { once: true });
  print();
}
