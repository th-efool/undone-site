/** Looks up a paper by its DOI or a book by its ISBN. Only the number is sent, and only when somebody asks. */
export interface Source { title: string; line: string; url: string }

export const readDoi = (text: string) => text.match(/\b10\.\d{4,9}\/[^\s"<>]+[^\s"<>.,;)]/)?.[0] ?? null;
export function readIsbn(text: string): string | null {
  const digits = text.replace(/isbn(?:-1[03])?:?/i, '').replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{9}[\dX]$/.test(digits)) return [...digits].reduce((sum, d, n) => sum + (d === 'X' ? 10 : +d) * (10 - n), 0) % 11 === 0 ? digits : null;
  return /^97[89]\d{10}$/.test(digits) && [...digits].reduce((sum, d, n) => sum + +d * (n % 2 ? 3 : 1), 0) % 10 === 0 ? digits : null;
}
const names = (all: string[]) => (all.length > 3 ? `${all[0]} and others` : all.join(', ').replace(/, ([^,]*)$/, ' and $1'));
const text = (value: unknown) => (typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim() : '');

export async function findSource(asked: string): Promise<Source | null> {
  const get = async (url: string) => {
    const response = await fetch(url, { signal: AbortSignal.timeout?.(8000), credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('not now');
    return response.json();
  };
  const doi = readDoi(asked);
  if (doi) {
    const work = (await get(`https://api.crossref.org/works/${encodeURIComponent(doi)}`))?.message;
    const title = text(work?.title?.[0]);
    if (!title) return null;
    const who = names((work.author ?? []).map((a: { given?: string; family?: string; name?: string }) => text(a.name) || [text(a.given), text(a.family)].filter(Boolean).join(' ')).filter(Boolean));
    const year = work.issued?.['date-parts']?.[0]?.[0];
    return { title, url: `https://doi.org/${doi}`, line: [who && `${who}${year ? ` (${year})` : ''}.`, `${title}.`, text(work['container-title']?.[0]) && `${text(work['container-title'][0])}.`].filter(Boolean).join(' ') };
  }
  const isbn = readIsbn(asked);
  if (!isbn) return null;
  const book = (await get(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`))?.[`ISBN:${isbn}`];
  const title = text(book?.title);
  if (!title) return null;
  const who = names((book.authors ?? []).map((a: { name?: string }) => text(a.name)).filter(Boolean));
  const year = text(book.publish_date).match(/\d{4}/)?.[0];
  return { title, url: `https://openlibrary.org/isbn/${isbn}`, line: [who && `${who}${year ? ` (${year})` : ''}.`, `${title}.`, text(book.publishers?.[0]?.name) && `${text(book.publishers[0].name)}.`].filter(Boolean).join(' ') };
}
