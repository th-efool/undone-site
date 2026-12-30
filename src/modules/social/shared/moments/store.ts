import { EMPTY, MEMORY_HEADER, merge, readMemory, sameMemory, type Memory } from './memory';

/** The memory of whoever is signed in here. It is written down at once and goes to the server with the next look at Today, which happens anyway. */
let mine: { id: string; memory: Memory; /** Something the server has not heard. */ news: boolean } | null = null;
const place = (id: string) => `undone_moments:${id}`;
const written = (id: string) => { try { return readMemory(JSON.parse(localStorage.getItem(place(id)) ?? 'null')); } catch { return EMPTY; } };
const write = (id: string, memory: Memory) => { try { localStorage.setItem(place(id), JSON.stringify(memory)); } catch { /* A private window: it holds for this visit. */ } };

/** What is known now, from this browser, from other tabs and from the server's last answer. */
export function recall(id: string, fromServer: Memory): Memory {
  const known = readMemory(fromServer);
  const memory = [written(id), ...(mine?.id === id ? [mine.memory] : [])].reduce(merge, known);
  const news = !sameMemory(memory, known);
  mine = { id, memory, news };
  if (news) write(id, memory);
  return memory;
}
export function remember(id: string, change: (memory: Memory) => Memory): Memory {
  const memory = readMemory(change(mine?.id === id ? mine.memory : written(id)));
  mine = { id, memory, news: true };
  write(id, memory);
  return memory;
}
/** For the request for Today. */
export const memoryHeader = (): Record<string, string> => (mine?.news ? { [MEMORY_HEADER]: JSON.stringify(mine.memory) } : {});
