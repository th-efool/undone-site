/** Titles arrive as creators and imports wrote them; these make them read well in a list. */
export const cleanSeason = (title = '') => title.replace(/^season\s*\d+\s*[:.–—-]\s*/i, '').trim() || title;
export const cleanLesson = (title = '') =>
  title.replace(/^Source study \d+:\s*/i, '').replace(/\s+\|\s.*$/, '').replace(/\s*(\.{3}|…)$/, '').trim() || title;

/** Imported cohorts repeat lesson names, so repeats become "part 1", "part 2". */
export function lessonTitles(titles: (string | undefined)[]) {
  const names = titles.map(cleanLesson);
  const seen = new Map<string, number>();
  return names.map((name) => {
    if (names.filter((other) => other === name).length < 2) return name;
    const part = (seen.get(name) ?? 0) + 1;
    seen.set(name, part);
    return `${name}, part ${part}`;
  });
}
