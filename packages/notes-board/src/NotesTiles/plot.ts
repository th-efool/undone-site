/** The graph of a formula, and a table as a picture. Plain SVG in the colours of the note. Pure, no DOM. */
import { calculate } from './maths';
import { cellValue, isNumber, type Rows } from './sheet';

export interface Plot {
  /** Right side of `y = …`. */
  f: string;
  /** The letters in it that can be slid. */
  v: Record<string, number>;
  /** Half the width that is shown, around zero. */
  r: number;
}
const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const NAMES = /^(x|y|pi|e|sqrt|sin|cos|tan|ln|log|abs|round|exp)$/i;

/** `y = 2x^2 + b` as something that can be worked out: `2*x^2+b`. */
export function toSum(source: string): string {
  return source
    .replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=/i, '')
    .replace(/\\(?:cdot|times)/g, '*').replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))').replace(/\\sqrt\{([^{}]*)\}/g, 'sqrt($1)').replace(/\\left|\\right|\\/g, '').replace(/[{]/g, '(').replace(/[}]/g, ')')
    .replace(/\b(sin|cos|tan|ln|log|sqrt|abs|exp)\s+([a-z0-9]+)/gi, '$1($2)')
    .replace(/\s+/g, '')
    .replace(/[a-z]+/gi, (word) => (NAMES.test(word) ? word : word.split('').join('*')))
    .replace(/(\d|\))(?=[a-z(])/gi, '$1*')
    .replace(/(^|[^a-z])([a-z])(?=\()/gi, '$1$2*')
    .replace(/(pi|[a-z])(?=(?:sqrt|sin|cos|tan|ln|log|abs|exp)\()/gi, (m) => m);
}
export function readPlot(source: string, before?: Plot): Plot | null {
  const f = source.trim().replace(/^\$|\$$/g, '').slice(0, 200);
  const sum = toSum(f);
  if (!/x/i.test(sum) && !/^[\d.+\-*/()]+$/.test(sum)) return null;
  const letters = [...new Set((sum.match(/[a-z]+/gi) ?? []).filter((name) => !NAMES.test(name)))].slice(0, 5);
  const v = Object.fromEntries(letters.map((name) => [name, before?.v[name] ?? 1]));
  return [0.37, 1.3, -2.1, 4].some((x) => valueAt(sum, x, v) !== null) ? { f, v, r: before?.r ?? 6 } : null;
}
const valueAt = (sum: string, x: number, v: Record<string, number>): number | null =>
  calculate(sum.replace(/exp\(/gi, 'e^('), (name) => (name.toLowerCase() === 'x' ? x : name in v ? v[name] : name === 'e' ? Math.E : NaN));

const nice = (span: number, parts: number) => {
  const raw = span / parts;
  const ten = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((n) => n * ten >= raw) ?? 10) * ten;
};
const short = (n: number) => (Math.abs(n) >= 1e6 ? n.toExponential(0) : String(Number(n.toPrecision(3))));

export function plotSvg(plot: Plot, w: number, h: number): string {
  const sum = toSum(plot.f);
  const values = Array.from({ length: 241 }, (_, n) => { const x = -plot.r + (n / 240) * plot.r * 2; return [x, valueAt(sum, x, plot.v)] as const; });
  const found = values.flatMap(([, y]) => (y === null ? [] : [y])).sort((a, b) => a - b);
  if (!found.length) return `<svg viewBox="0 0 ${w} ${h}"><text x="${w / 2}" y="${h / 2}" text-anchor="middle" fill="currentColor" font-size="15">This formula has no graph here</text></svg>`;
  // One runaway value near a gap would flatten the rest, so the ends are left off.
  let [low, high] = [found[Math.floor(found.length * 0.03)], found[Math.ceil(found.length * 0.97) - 1]];
  if (low > 0 && low < high * 0.6) low = 0;
  if (high < 0 && high > low * 0.6) high = 0;
  if (high - low < 1e-6) [low, high] = [low - 1, high + 1];
  const pad = (high - low) * 0.12;
  [low, high] = [low - pad, high + pad];
  const X = (x: number) => ((x + plot.r) / (plot.r * 2)) * w;
  const Y = (y: number) => h - ((y - low) / (high - low)) * h;
  const [axisX, axisY] = [Math.max(14, Math.min(w - 26, X(0))), Math.max(14, Math.min(h - 20, Y(0)))];
  let marks = '';
  const [sx, sy] = [nice(plot.r * 2, 7), nice(high - low, 5)];
  for (let x = Math.ceil(-plot.r / sx) * sx; x < plot.r; x += sx) if (Math.abs(x) > sx / 2) marks += `<path d="M${X(x)} 0V${h}" opacity="0.1"/><text x="${X(x)}" y="${axisY + 15}" text-anchor="middle">${short(x)}</text>`;
  for (let y = Math.ceil(low / sy) * sy; y < high; y += sy) if (Math.abs(y) > sy / 2) marks += `<path d="M0 ${Y(y)}H${w}" opacity="0.1"/><text x="${axisX + 6}" y="${Y(y) + 4}">${short(y)}</text>`;
  let d = '';
  let last: number | null = null;
  for (const [x, y] of values) {
    // Off the paper, or across a gap: the line stops and starts again.
    const jump: boolean = y === null || Math.abs(y - low) > (high - low) * 6 || (last !== null && Math.abs(y - last) > (high - low) * 1.5);
    if (y !== null && Math.abs(y - low) <= (high - low) * 6) d += `${jump || last === null ? 'M' : 'L'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`;
    last = jump && y === null ? null : y;
  }
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Graph of ${esc(plot.f)}" fill="none" stroke="currentColor"><g stroke-width="1" font-size="12" font-weight="600"><path d="M0 ${axisY}H${w}M${axisX} 0V${h}" opacity="0.45"/><g class="ut-axis">${marks}</g></g><path d="${d}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

const DAY = /^\s*(\d{4}-\d\d?-\d\d?|\d{1,2}[/.]\d{1,2}([/.]\d{2,4})?|\d{4}|(week|day|month)\s*\d+|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?(\s+\d{1,4})?|\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\s*$/i;
const amount = (text: string) => parseFloat(text.replace(/[^\d.eE-]/g, ''));
const isTotal = (row: readonly string[]) => row.some((cell) => /^=\s*(sum|total|average|avg|mean|count|min|max)/i.test(cell));

/** A small chart for each column of numbers, one under the other, so no two measures ever share a scale. */
export function chartSvg(rows: Rows, w: number): string | null {
  const body = rows.map((row, y) => ({ row, y })).slice(1).filter(({ row }) => !isTotal(row) && row.some((cell) => cell.trim()));
  const cell = (y: number, x: number) => cellValue(rows, y, x).trim();
  const numeric = rows[0].map((_, x) => { const all = body.map(({ y }) => cell(y, x)).filter(Boolean); return all.length > 0 && all.every(isNumber); });
  const named = numeric.findIndex((is) => !is);
  const names = named < 0 ? 0 : named;
  const measures = numeric.flatMap((is, x) => (is && (x !== names || named >= 0) ? [x] : [])).slice(0, 3);
  if (!body.length || !measures.length) return null;
  const label = (y: number, n: number) => cell(y, names) || String(n + 1);
  const overTime = body.length > 2 && body.every(({ y }) => DAY.test(cell(y, names)));
  let top = 0;
  let out = '';
  for (const x of measures) {
    const values = body.map(({ y }, n) => ({ name: label(y, n), text: cell(y, x), n: amount(cell(y, x)) || 0 }));
    const [low, high] = [Math.min(0, ...values.map((v) => v.n)), Math.max(0, ...values.map((v) => v.n))];
    const span = high - low || 1;
    out += `<text x="0" y="${top + 14}" font-weight="800" font-size="14">${esc(rows[0][x] || 'Value')}</text>`;
    top += 26;
    if (overTime) {
      const h = 130;
      const X = (n: number) => 10 + (n / (values.length - 1)) * (w - 20);
      const Y = (v: number) => top + h - 8 - ((v - low) / span) * (h - 30);
      out += `<path d="M0 ${Y(0)}H${w}" stroke="currentColor" opacity="0.25"/><path d="${values.map((v, n) => `${n ? 'L' : 'M'}${X(n).toFixed(1)} ${Y(v.n).toFixed(1)}`).join('')}" fill="none" stroke="var(--deep)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      const peak = values.reduce((best, v, n) => (v.n > values[best].n ? n : best), 0);
      values.forEach((v, n) => {
        const said = n === peak || n === values.length - 1;
        out += `<g><title>${esc(`${v.name}: ${v.text}`)}</title><circle cx="${X(n)}" cy="${Y(v.n)}" r="14" fill="transparent"/><circle cx="${X(n)}" cy="${Y(v.n)}" r="4" fill="var(--deep)" stroke="var(--bg)" stroke-width="2"/>${said ? `<text x="${X(n)}" y="${Y(v.n) - 9}" text-anchor="${n === 0 ? 'start' : n === values.length - 1 ? 'end' : 'middle'}" font-size="13" font-weight="700">${esc(v.text)}</text>` : ''}</g>`;
      });
      const every = Math.ceil(values.length / Math.max(2, Math.floor(w / 70)));
      values.forEach((v, n) => { if (n % every === 0) out += `<text x="${X(n)}" y="${top + h + 10}" text-anchor="${n === 0 ? 'start' : n === values.length - 1 ? 'end' : 'middle'}" font-size="12" opacity="0.8">${esc(v.name.slice(0, 12))}</text>`; });
      top += h + 28;
    } else {
      const side = Math.min(w * 0.36, Math.max(...values.map((v) => Math.min(18, v.name.length) * 7.4)) + 10);
      const room = w - side - Math.max(...values.map((v) => v.text.length * 8)) - 10;
      const zero = side + ((0 - low) / span) * room;
      for (const v of values.slice(0, 40)) {
        const long = (Math.abs(v.n) / span) * room;
        const from = v.n < 0 ? zero - long : zero;
        const r = Math.min(4, long);
        // Square where it starts, round where it ends.
        const d = v.n < 0 ? `M${zero} ${top}H${from + r}a${r} ${r} 0 0 0 ${-r} ${r}V${top + 16 - r}a${r} ${r} 0 0 0 ${r} ${r}H${zero}Z` : `M${zero} ${top}H${from + long - r}a${r} ${r} 0 0 1 ${r} ${r}V${top + 16 - r}a${r} ${r} 0 0 1 ${-r} ${r}H${zero}Z`;
        out += `<g><title>${esc(`${v.name}: ${v.text}`)}</title><rect x="0" y="${top - 4}" width="${w}" height="24" fill="transparent"/><text x="0" y="${top + 13}" font-size="13" font-weight="600">${esc(v.name.length > 18 ? `${v.name.slice(0, 17)}…` : v.name)}</text><path d="${d}" fill="var(--deep)"/><text x="${(v.n < 0 ? zero : from + long) + 7}" y="${top + 13}" font-size="13" font-weight="700">${esc(v.text)}</text></g>`;
        top += 24;
      }
      top += 14;
    }
  }
  return `<svg viewBox="0 0 ${w} ${Math.ceil(top)}" width="${w}" height="${Math.ceil(top)}" role="img" aria-label="Chart" fill="currentColor">${out}</svg>`;
}
