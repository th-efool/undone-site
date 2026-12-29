/** Tables that add up. A cell that starts with `=` is worked out from its column or its row. Pure, no DOM. */
import { calculate } from './maths';

export type Rows = string[][];

export const isNumber = (text: string) => /^[-+]?[$€£₹]?\s?\d[\d,. ]*\s?%?$/.test(text.trim());
const toNumber = (text: string) => (isNumber(text) ? parseFloat(text.replace(/[^\d.eE-]/g, '')) : NaN);
const flat = (name: string) => name.replace(/\(.*?\)/g, '').replace(/[^\p{L}\d]/gu, '').toLowerCase();
const isTotal = (cell: string) => /^=\s*(sum|total|average|avg|mean|count|min|max)/i.test(cell);

export function cellValue(rows: Rows, y: number, x: number, depth = 0): string {
  const raw = rows[y]?.[x] ?? '';
  if (raw[0] !== '=' || raw.length < 2) return raw;
  if (depth > 20) return 'Loops back on itself';
  const name = raw.slice(1).trim().toLowerCase().replace('()', '');
  if (/^(sum|total|average|avg|mean|count|min|max)$/.test(name)) {
    const values = rows
      .slice(1, y)
      .map((_, index) => toNumber(cellValue(rows, index + 1, x, depth + 1)))
      .filter((value) => !Number.isNaN(value));
    if (!values.length) return '0';
    const sum = values.reduce((a, b) => a + b, 0);
    const result =
      name === 'count' ? values.length
      : name === 'min' ? Math.min(...values)
      : name === 'max' ? Math.max(...values)
      : name === 'sum' || name === 'total' ? sum
      : sum / values.length;
    return String(Number(result.toPrecision(10)));
  }
  // Column names may have spaces, so the longest ones are swapped for their short form first.
  let sum = raw.slice(1);
  const names = rows[0].map((head) => head.replace(/\(.*?\)/g, '').trim());
  for (const head of names.filter((head) => /[^\p{L}\d]/u.test(head)).sort((a, b) => b.length - a.length)) {
    sum = sum.split(new RegExp(head.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')).join(flat(head));
  }
  const heads = rows[0].map(flat);
  const value = calculate(sum, (column) => {
    const index = heads.indexOf(column.toLowerCase());
    return index < 0 || index === x ? NaN : toNumber(cellValue(rows, y, index, depth + 1));
  });
  return value === null ? 'Can’t work that out' : String(value);
}

/** Sorts by a column, or turns the order round when it already is. The heading and total rows stay put. */
export function sortRows(rows: Rows, x: number): Rows {
  const body = rows.slice(1).map((row, index) => ({ row, value: cellValue(rows, index + 1, x) }));
  const plain = body.filter(({ row }) => !row.some(isTotal));
  const totals = body.filter(({ row }) => row.some(isTotal));
  const sorted = [...plain].sort((a, b) => {
    const [m, n] = [toNumber(a.value), toNumber(b.value)];
    return Number.isNaN(m) || Number.isNaN(n) ? a.value.localeCompare(b.value) : m - n;
  });
  if (sorted.every((entry, index) => entry === plain[index])) sorted.reverse();
  return [rows[0], ...[...sorted, ...totals].map(({ row }) => row)];
}

/** For Excel. Text that would run as a formula there gets a quote in front. */
export const toCsv = (rows: Rows): string =>
  `\ufeff${rows
    .map((row, y) =>
      row
        .map((_, x) => {
          let value = cellValue(rows, y, x);
          if (/^[=+@\t]|^-(?!\d)/.test(value)) value = `'${value}`;
          return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
        })
        .join(','),
    )
    .join('\r\n')}`;

/** A Markdown or tab-separated table, else null. */
export function readTable(text: string): Rows | null {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return null;
  if (lines.every((line) => line.trim().startsWith('|')) && /^\s*\|[\s:|-]+$/.test(lines[1])) {
    const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
    return [lines[0], ...lines.slice(2)].map(cells);
  }
  return text.includes('\t') ? lines.map((line) => line.split('\t').map((cell) => cell.trim())) : null;
}
