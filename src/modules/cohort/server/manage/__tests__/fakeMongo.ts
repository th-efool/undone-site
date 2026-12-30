type Row = Record<string, unknown>;
const valueOf = (value: unknown) => (value instanceof Date ? value.getTime() : value ?? null);
const matches = (row: Row, filter: Row): boolean => Object.entries(filter).every(([key, want]) => {
  if (key === '$or') return (want as Row[]).some((part) => matches(row, part));
  const have = valueOf(row[key]);
  if (want && typeof want === 'object' && !(want instanceof Date)) {
    return Object.entries(want as Row).every(([sign, side]) => {
      if (sign === '$in') return (side as unknown[]).includes(have);
      const other = valueOf(side) as number;
      return sign === '$gt' ? (have as number) > other : sign === '$gte' ? (have as number) >= other : sign === '$lt' ? (have as number) < other : false;
    });
  }
  return have === valueOf(want);
});

/** Just enough of a Mongoose model to hold rows in a test. */
export function fakeModel() {
  const rows: Row[] = [];
  const answer = <T>(value: T) => ({ exec: async () => structuredClone(value), lean: () => answer(value), sort: () => answer(value), limit: () => answer(value) });
  const list = (found: Row[]) => {
    const query = {
      sort(by: Row) { found = [...found].sort((a, b) => { for (const [key, way] of Object.entries(by)) { const [x, y] = [valueOf(a[key]) as number, valueOf(b[key]) as number]; if (x !== y) return (x < y ? -1 : 1) * (way as number); } return 0; }); return query; },
      limit(count: number) { found = found.slice(0, count); return query; }, lean: () => query, exec: async () => structuredClone(found),
    };
    return query;
  };
  const set = (found: Row[], change: Row) => { for (const row of found) Object.assign(row, change.$set); return answer({ matchedCount: found.length, modifiedCount: found.length }); };
  const drop = (found: Row[]) => { for (const row of found) rows.splice(rows.indexOf(row), 1); return Object.assign(Promise.resolve({}), { exec: async () => ({ deletedCount: found.length }) }); };
  return {
    rows,
    /** Open questions by cohort and kind, with the pipeline's own filter and the person it asks for. */
    aggregate: ([{ $match }, { $group }]: [{ $match: Row }, { $group: { mine: { $sum: { $cond: [{ $eq: [string, string] }, number, number] } } } }]) => {
      const me = $group.mine.$sum.$cond[0].$eq[1];
      return answer([...Map.groupBy(rows.filter((row) => matches(row, $match)), (row) => `${row.cohortId} ${row.kind}`).values()].map((some) => ({
        _id: { cohort: some[0].cohortId, kind: some[0].kind }, mine: some.filter((row) => row.forUser === me).length, all: some.filter((row) => !row.forUser).length,
      })) as Row[]);
    },
    create: async (row: Row) => { if (rows.some((other) => other._id === row._id)) throw Object.assign(new Error('duplicate'), { code: 11000 }); rows.push(structuredClone(row)); },
    find: (filter: Row) => list(rows.filter((row) => matches(row, filter))),
    findOne: (filter: Row) => answer(rows.find((row) => matches(row, filter)) ?? null),
    findById: (id: string) => answer(rows.find((row) => row._id === id) ?? null),
    exists: async (filter: Row) => rows.some((row) => matches(row, filter)) || null,
    distinct: (key: string, filter: Row) => answer([...new Set(rows.filter((row) => matches(row, filter)).map((row) => row[key]))]),
    countDocuments: (filter: Row) => answer(rows.filter((row) => matches(row, filter)).length),
    updateOne: (filter: Row, change: Row) => set(rows.filter((row) => matches(row, filter)).slice(0, 1), change),
    updateMany: (filter: Row, change: Row) => set(rows.filter((row) => matches(row, filter)), change),
    deleteOne: (filter: Row) => drop(rows.filter((row) => matches(row, filter)).slice(0, 1)),
    deleteMany: (filter: Row) => drop(rows.filter((row) => matches(row, filter))),
  };
}

type Progress = { completedAt?: Date; userId: string; cohortId: string; lessonId: string; chunkId: string; status: string; lastWatchedAt: Date };
/** The three questions the management pages ask about progress. */
export function fakeProgress() {
  const model = fakeModel();
  return {
    ...model,
    aggregate: ([{ $match }]: { $match: Row }[]) => {
      const found = model.rows.filter((row) => matches(row, $match)) as unknown as Progress[];
      const weeks = $match.completedAt ? found.map((row) => ({ _id: { u: row.userId, ago: Math.floor((Date.now() - row.completedAt!.getTime()) / 604_800_000) } })).filter((row, index, all) => all.findIndex((other) => other._id.u === row._id.u && other._id.ago === row._id.ago) === index) : null;
      const people = Map.groupBy(found, (row) => row.userId);
      const ways = [...people].map(([_id, mine]) => ({
        _id, last: new Date(Math.max(...mine.map((row) => row.lastWatchedAt.getTime()))),
        lessons: [...Map.groupBy(mine, (row) => row.lessonId)].map(([l, pieces]) => ({ l, n: new Set(pieces.filter((row) => row.status === 'COMPLETED').map((row) => row.chunkId)).size })),
      }));
      const active = [...Map.groupBy(found, (row) => row.cohortId)].map(([_id, mine]) => ({ _id, people: [...new Set(mine.map((row) => row.userId))] }));
      const query = { allowDiskUse: () => query, exec: async (): Promise<unknown> => weeks ?? (typeof $match.cohortId === 'string' ? ways : active) };
      return query;
    },
  };
}
