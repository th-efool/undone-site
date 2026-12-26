// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { arrive, leave } from '../deviceData';

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const fill = () => {
  localStorage.setItem('sidequest_bookmark_c1', 'true');
  localStorage.setItem('sidequest_note_c1', 'My own words');
  localStorage.setItem('sidequest_pomodoro_data_v1', '{"stats":{}}');
  localStorage.setItem('sidequest_home_search_query', 'divorce lawyer');
};
const shown = () => Object.keys(localStorage).filter((key) => key.startsWith('sidequest_')).sort();

it('leaves nothing for the next person, and gives it back to its owner', async () => {
  arrive('maya');
  fill();
  localStorage.setItem('undone_theme', 'dark');
  await leave('maya');
  expect(shown()).toEqual([]);
  arrive('sam');
  expect(shown()).toEqual([]);
  localStorage.setItem('sidequest_note_c1', 'Sam was here');
  await leave('sam');
  arrive('maya');
  expect(localStorage.getItem('sidequest_note_c1')).toBe('My own words');
  expect(localStorage.getItem('sidequest_bookmark_c1')).toBe('true');
  expect(localStorage.getItem('undone_theme')).toBe('dark');
  expect(localStorage.getItem('undone_aside:sam:sidequest_note_c1')).toBe('Sam was here');
});

it('changes over too when somebody else logs in without a log out before', () => {
  arrive('maya');
  fill();
  arrive('sam');
  expect(localStorage.getItem('sidequest_note_c1')).toBeNull();
  arrive('maya');
  expect(localStorage.getItem('sidequest_note_c1')).toBe('My own words');
});

it('turns notifications off here, for the browser and the server', async () => {
  const unsubscribe = vi.fn(async () => true);
  const fetch = vi.fn(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetch);
  const getSubscription = async () => ({ endpoint: 'https://push.test/a?b', unsubscribe });
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription } }) } });
  await leave('maya');
  expect(unsubscribe).toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('endpoint=https%3A%2F%2Fpush.test%2Fa%3Fb'), expect.objectContaining({ method: 'DELETE' }));
});
