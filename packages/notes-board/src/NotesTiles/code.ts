/** Colours for code, light enough for every language at once: words, numbers, strings and remarks. Pure, no DOM. */
const WORDS = 'abstract and as async await bool boolean break case catch char class const continue def default del do double elif else enum export extends extern false final finally float fn for from func function global if implements import in int interface is lambda let long match module mut namespace new nil none not null or package pass private protected pub public raise return select self static string struct super switch this throw throws true try type typeof union unsigned use using var virtual void volatile where while with yield'.split(' ');
const PIECES = /(\/\*.*?\*\/|\/\/.*$|(?<=^|\s)#(?!\w*\d*[)\]}]).*$|--\s.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d[\d_.]*(?:e[+-]?\d+)?|0x[\da-f]+)\b|\b([a-z]+)\b/gi;
const esc = (text: string) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export function colourCode(line: string): string {
  let out = '';
  let at = 0;
  for (const m of line.matchAll(PIECES)) {
    const kind = m[1] ? 'r' : m[2] ? 's' : m[3] ? 'n' : WORDS.includes(m[4]) || (/^[A-Z]+$/.test(m[4]) && WORDS.concat('insert', 'update', 'delete', 'create', 'table', 'values', 'order', 'by', 'group', 'join', 'on').includes(m[4].toLowerCase())) ? 'k' : '';
    if (!kind) continue;
    out += `${esc(line.slice(at, m.index))}<span class="ut-c${kind}">${esc(m[0])}</span>`;
    at = m.index + m[0].length;
  }
  return out + esc(line.slice(at));
}
