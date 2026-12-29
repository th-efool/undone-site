// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { calculate, sumBefore, toTex } from '../maths';
import { clean, fromMarkdown, inline, linesOf, markedLines, toMarkdown } from '../richtext';
import { cellValue, readTable, sortRows, toCsv } from '../sheet';
import { cardsIn, isDue, remember } from '../study';
import { flatten, HUES, readTile, textOn, writeTile, type Tile } from '../tile';
import { dueIn, nextDay, readLine, readTask, repeatLabel, stamp, stampAll } from '../when';

const NOW = new Date(2026, 11, 29, 10); // A Tuesday.
const day = (date: Date | null) => date && [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');

describe('reading days and times', () => {
  it.each([
    ['Read chapter 7 fri 3pm 45m', 'Read chapter 7', '2027-1-1', '15:00', 45],
    ['Essay tomorrow at 14:30 for 1h 30m', 'Essay', '2026-12-30', '14:30', 90],
    ['Lab report on 4 Jan', 'Lab report', '2027-1-4', null, null],
    ['Call Sam Jan 4th noon', 'Call Sam', '2027-1-4', '12:00', null],
    ['Gym 6:15am', 'Gym', '2026-12-29', '06:15', null],
    ['Revise in 2 weeks', 'Revise', '2027-1-12', null, null],
    ['Practice paper 2h', 'Practice paper', null, null, 120],
    ['Read 20 pages of chapter 3', 'Read 20 pages of chapter 3', null, null, null],
    ['Buy sunscreen and mondo tape', 'Buy sunscreen and mondo tape', null, null, null],
    ['Solve problems 3 to 9', 'Solve problems 3 to 9', null, null, null],
  ])('%s', (line, title, date, time, minutes) => {
    const read = readTask(line, NOW);
    expect([read.title, day(read.date), read.time, read.minutes]).toEqual([title, date, time, minutes]);
  });
  it.each([
    ['Water plants every 2 weeks', 'Water plants', '2026-12-29', 'every 2 weeks'],
    ['Seminar every mon and thu 3pm', 'Seminar', '2026-12-31', 'every Mon, Thu'],
    ['Stretch daily', 'Stretch', '2026-12-29', 'every day'],
    ['Stand up every weekday', 'Stand up', '2026-12-29', 'every weekday'],
    ['Clean 4 Jan every 3 days after done', 'Clean', '2027-1-4', 'every 3 days after done'],
    ['Ask everybody about every monument', 'Ask everybody about every monument', null, undefined],
  ])('repeats: %s', (line, title, date, repeat) => {
    const read = readTask(line, NOW);
    expect([read.title, day(read.date), read.repeat]).toEqual([title, date, repeat]);
    if (repeat) expect(repeatLabel(repeat)).toBe(repeat);
  });
  it('goes to the next day without piling up missed ones', () => {
    const next = (repeat: string, last: Date) => day(nextDay(repeat, last, NOW));
    expect(next('every week', new Date(2026, 11, 1))).toBe('2026-12-29');
    expect(next('every day', new Date(2026, 11, 29))).toBe('2026-12-30');
    expect(next('every Mon, Thu', new Date(2026, 11, 28))).toBe('2026-12-31');
    expect(next('every month', new Date(2027, 0, 31))).toBe('2027-2-28');
    expect(next('every 3 days after done', new Date(2026, 11, 20))).toBe('2027-1-1');
  });
  it('keeps a repeat in a note, and says where the words stood', () => {
    expect(stampAll('Gym @every mon 6pm 1h', NOW)).toBe('Gym @4 Jan 6pm 1h every Mon');
    expect(dueIn('Gym @4 Jan 6pm 1h every Mon, Thu now', NOW)).toMatchObject({ raw: '@4 Jan 6pm 1h every Mon, Thu', repeat: 'every Mon, Thu' });
    expect(stamp({ date: new Date(2027, 0, 4), time: null, minutes: null, repeat: 'every day' })).toBe('@4 Jan every day');
    const line = 'Read fri 3pm';
    expect(readLine(line, NOW).marks.map(([a, b]) => line.slice(a, b))).toEqual(['fri', '3pm']);
    expect(readLine('Call Fri tomorrow', NOW, ['fri']).title).toBe('Call Fri tomorrow');
  });
  it('fixes the day in a note so it does not move every week', () => {
    expect(stampAll('Read @fri 3pm 45m please', NOW)).toBe('Read @1 Jan 3pm 45m please');
    expect(stampAll('mail me@today.com', NOW)).toBe('mail me@today.com');
    expect(stampAll('Read @1 Jan 3pm 45m', NOW)).toBe('Read @1 Jan 3pm 45m');
  });
  it('knows what is late', () => {
    expect(dueIn('x @28 Dec', NOW)?.late).toBe(true);
    expect(dueIn('x @today', NOW)?.late).toBe(false);
    expect(dueIn('x @29 Dec 9am', NOW)?.late).toBe(true);
    expect(dueIn('no date', NOW)).toBeNull();
  });
});

describe('maths', () => {
  it.each([
    ['x^2/2', '\\frac{x^{2}}{2}'], ['wL^2/8d', '\\frac{wL^{2}}{8d}'], ['1/2 mv^2', '\\frac{1}{2}mv^{2}'],
    ['x = (-b +- sqrt(b^2-4ac))/2a', 'x=\\frac{-b\\pm \\sqrt{b^{2}-4ac}}{2a}'], ['T = H/cos(theta)', 'T=\\frac{H}{\\cos \\left(\\theta \\right)}'],
    ['sin^2 x + cos^2 x = 1', '\\sin ^{2}x+\\cos ^{2}x=1'], ['a*b/c', 'a\\cdot \\frac{b}{c}'], ['e^-x', 'e^{-x}'],
    ['lim_(x->0) sin(x)/x', '\\lim _{x\\to 0}\\frac{\\sin \\left(x\\right)}{x}'], ['\\frac12', '\\frac12'], ['^', ''],
  ])('%s', (typed, tex) => expect(toTex(typed)).toBe(tex));
  it('works out sums without running code', () => {
    expect(calculate('2+3*4^2')).toBe(50);
    expect(calculate('0.1+0.2')).toBe(0.3);
    expect(calculate('-2^2')).toBe(-4);
    for (const bad of ['alert(1)', '1/0', 'constructor(1)', '(1', '2 3 x', '']) expect(calculate(bad)).toBeNull();
    expect(sumBefore('costs 230*1.2=')).toBe(276);
    expect(sumBefore('on 2024-12-29=')).toBeNull();
  });
});

describe('tables', () => {
  const rows = [['Item', 'Price (£)', 'Unit qty', 'Cost'], ['Pen', '2', '3', '=Price*Unit qty'], ['Ink', '4.5', '2', '=Price*Unit qty'], ['', '', '', '=sum']];
  it('adds up and keeps the total last when sorted', () => {
    expect(cellValue(rows, 3, 3)).toBe('15');
    expect(sortRows(rows, 3).map((row) => row[0])).toEqual(['Item', 'Ink', 'Pen', '']);
  });
  it('survives a formula that points at itself', () => expect(cellValue([['A', 'B'], ['=B', '=A']], 1, 0)).toBe('Can’t work that out'));
  it('does not hand Excel a formula', () => expect(toCsv([['a'], ['+cmd'], ['-5']])).toBe("\ufeffa\r\n'+cmd\r\n-5"));
  it('reads Markdown tables', () => {
    expect(readTable('| a | b |\n| --- | --- |\n| 1 | x \\| y |')).toEqual([['a', 'b'], ['1', 'x | y']]);
    expect(readTable('just\ntext')).toBeNull();
  });
});

describe('Markdown', () => {
  const source = '## Bridges\n\nThe **deck** is *light*, ~~not~~ ==strong== and `thin`.\n\n### Why\n\n- one\n- two\n\n1. first\n\n- [ ] read\n- [x] email\n\n> quoted\n\n---\n\n[site](https://a.b/c)';
  it('comes back the same', () => expect(toMarkdown(fromMarkdown(source))).toBe(source));
  it('leaves ordinary symbols alone', () => {
    expect(fromMarkdown('2 * 3 * 4 and snake_case_name costs $5 and $6')).toBe('<div>2 * 3 * 4 and snake_case_name costs $5 and $6</div>');
  });
  it('drops anything unsafe', () => {
    const out = clean('<div onclick="x()">a<script>bad()</script><img src=x onerror=bad()><a href="javascript:bad()">b</a></div><iframe src="x"></iframe>');
    expect(out).toBe('<div>ab</div>');
  });
  it('keeps text beside a list', () => expect(linesOf(clean('hello<ul><li>a</li></ul>'))).toEqual(['hello', 'a']));
});

describe('study cards', () => {
  it('come from :: and from highlights', () => {
    const cards = cardsIn(markedLines('<div>Tacoma fell in <mark>1940</mark></div><div>Flutter :: Twist feeding itself</div><div>plain</div>'));
    expect(cards.map(({ question, answer }) => [question, answer])).toEqual([['Tacoma fell in _____', '1940'], ['Flutter', 'Twist feeding itself']]);
  });
  it('come back later each time, and at once when forgotten', () => {
    const once = remember(undefined, 'good', NOW);
    expect(once.due).toBe('2026-12-30');
    expect(remember(once, 'good', NOW).due).toBe('2027-01-01');
    expect(isDue(once, NOW)).toBe(false);
    expect(isDue(remember(once, 'again', NOW), NOW)).toBe(true);
  });
});

describe('storing', () => {
  const base = { x: 1, y: 2, w: 300, hue: 2, tone: 1, p: null, at: 5 };
  const tiles: Tile[] = [
    { ...base, id: 'a', k: 'text', html: '<div>Hello</div>', sr: { q: { step: 1, due: '2027-01-01' } } },
    { ...base, id: 'b', k: 'table', title: 'T', rows: [['a'], ['1']], p: { id: 'a', s: 'r', o: 8 } },
    { ...base, id: 'c', k: 'board', title: 'B', cols: [{ n: 'To do', cards: ['x'] }] },
    { ...base, id: 'd', k: 'image', f: 'asset', cap: 'Slide', ar: 1.5, iw: 300, ocr: 'words' },
    { ...base, id: 'e', k: 'link', url: 'https://a.b', host: 'a.b', cap: 'A' },
  ];
  it.each(tiles.map((tile) => [tile.k, tile] as const))('%s comes back the same', (_, tile) => {
    expect(readTile(JSON.parse(JSON.stringify(writeTile(tile, { w: 300, h: 100 }))))).toEqual(tile);
  });
  it('checks what sync brings in', () => {
    const bad = writeTile({ ...base, id: 'z', k: 'draw', ink: ['M0 0"/><script>'], ar: 1, iw: 10, hue: 99 } as Tile, { w: 1, h: 1 });
    expect(readTile(bad)).toMatchObject({ hue: 4 });
    expect(readTile(bad)?.ink).toBeUndefined();
    const link = writeTile({ ...base, id: 'y', k: 'link', url: 'javascript:bad()' } as Tile, { w: 1, h: 1 });
    expect(readTile(link)?.url).toBe('');
  });
  it('gives thumbnails and readers its words', () => {
    expect(flatten(writeTile(tiles[0], { w: 300, h: 100 }))).toMatchObject({ fill: '#4FAFAA', lines: ['Hello'] });
  });
});

describe('colours', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };
  /** The faintest words on a tile (done tasks, hints) are drawn at 80%. */
  const faded = (ink: string, on: string) =>
    `#${[1, 3, 5].map((i) => Math.round(parseInt(ink.slice(i, i + 2), 16) * 0.8 + parseInt(on.slice(i, i + 2), 16) * 0.2).toString(16).padStart(2, '0')).join('')}`;
  it('keeps words readable on every tile, faded ones too', () => {
    HUES.forEach((tones, hue) => tones.forEach((fill, tone) => {
      const ink = textOn(hue, tone) === '#fff' ? '#ffffff' : textOn(hue, tone);
      expect(contrast(ink, fill), `${fill} words`).toBeGreaterThanOrEqual(5.5);
      expect(contrast(faded(ink, fill), fill), `${fill} faded`).toBeGreaterThanOrEqual(4.5);
    }));
  });
});

describe('Markdown marks', () => {
  it('keeps heading levels, list starts and both ways to write bold', () => {
    const text = '# One\n\n## Two\n\n### Three\n\n4. four\n5. five';
    expect(fromMarkdown(text)).toBe('<h1>One</h1><h2>Two</h2><h3>Three</h3><ol start="4"><li>four</li><li>five</li></ol>');
    expect(toMarkdown(clean(fromMarkdown(text)))).toBe(text);
    expect(inline('__b__ ***both*** snake_case_name')).toBe('<b>b</b> <b><i>both</i></b> snake_case_name');
  });
});
