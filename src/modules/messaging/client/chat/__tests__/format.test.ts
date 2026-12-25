import { describe, expect, it } from 'vitest';
import { onlyEmoji, parse, plain } from '../text/format';

describe('parse', () => {
  it('reads marks, also inside each other', () => {
    expect(parse('a **b _c_** ~~d~~ ||e||')).toEqual(['a ', { type: 'bold', inside: ['b ', { type: 'italic', inside: ['c'] }] }, ' ', { type: 'struck', inside: ['d'] }, ' ', { type: 'spoiler', inside: ['e'] }]);
  });
  it('leaves marks without an end, sums and snake_case as they were typed', () => {
    for (const text of ['2 ** 3 = 8', '**open', 'my_file_name', 'a || b || c', '`one', '||||']) expect(parse(text).join('')).toBe(text);
  });
  it('reads no marks in code', () => {
    expect(parse('`**a**`')).toEqual([{ type: 'code', text: '**a**' }]);
    expect(parse('```js\nlet a_b_c;\n```\nok')).toEqual([{ type: 'block', text: 'let a_b_c;' }, 'ok']);
  });
  it('ends a link where the sentence goes on', () => {
    expect(parse('see https://a.one/x_y_z.')).toEqual(['see ', { type: 'link', href: 'https://a.one/x_y_z', text: 'a.one/x_y_z' }, '.']);
    expect(parse('(www.a.one/b(c))')).toEqual(['(', { type: 'link', href: 'https://www.a.one/b(c)', text: 'a.one/b(c)' }, ')']);
  });
  it('never makes a link of anything but http', () => {
    for (const text of ['javascript:alert(1)', 'data:text/html,x', '<img src=x onerror=alert(1)>']) expect(parse(text)).toEqual([text]);
  });
  it('finds names, not addresses of letters', () => {
    expect(parse('hi @lena, me@lena.one')).toEqual(['hi ', { type: 'name', username: 'lena' }, ', me@lena.one']);
  });
  it('stays quick with a long line of marks', () => {
    const from = performance.now();
    parse('**a'.repeat(1300));
    parse('_'.repeat(4000));
    expect(performance.now() - from).toBeLessThan(500);
  });
});

describe('plain', () => {
  it('drops marks and keeps a spoiler covered', () => expect(plain('**a**\n||secret||')).toBe('a ▒▒▒▒▒▒'));
});

describe('onlyEmoji', () => {
  it('counts up to three, families and flags as one', () => {
    expect(['😂', '😂 ❤️', '👨‍👩‍👧🇮🇳👍🏽', '😂😂😂😂', 'ok 😂', '3', ''].map(onlyEmoji)).toEqual([1, 2, 3, 0, 0, 0, 0]);
  });
});
