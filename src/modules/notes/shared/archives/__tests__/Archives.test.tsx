// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ArchiveNote } from '../../sharing';

const at = vi.hoisted(() => ({ archives: vi.fn(), takeOut: vi.fn(), load: vi.fn(), addCohort: vi.fn(), push: vi.fn(), router: null as unknown }));
at.router = { push: at.push };
vi.mock('next/navigation', () => ({ useRouter: () => at.router }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'maya' } } }) }));
vi.mock('@/src/modules/notes/client/sharing/api', () => ({ shareApi: { archives: at.archives, takeOut: at.takeOut } }));
vi.mock('@/src/modules/notes/client/sharing/noteSharing', () => ({ useNoteSharing: () => ({ ready: true, notes: new Map(), cohorts: [{ id: 'club', title: 'Paper club', public: true }] }), sharingOf: () => ({ addCohort: at.addCohort }) }));
vi.mock('@/src/modules/notes/client/notes/repositories/notes.repository', () => ({ notesRepository: { load: at.load } }));
vi.mock('@/src/modules/notes/client/personal-workspace/local/facade', () => ({ LocalWorkspace: { getLocalWorkspace: () => ({ getRepository: () => ({ getAllNotes: async () => [] }) }) } }));
import { Archives } from '../Archives';

const note = (id: string, more: Partial<ArchiveNote> = {}): ArchiveNote => ({ id, title: `Note ${id}`, kind: 'canvas', owner: { id: 'sam', name: 'Sam', username: 'sam', image: null }, sharedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), saves: 0, mine: false, preview: null, ...more });
const show = (props: { runs?: boolean; guest?: boolean } = {}) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Archives cohortId="club" runs={false} guest={false} {...props} /></QueryClientProvider>);
beforeEach(() => { Object.values(at).forEach((mock) => vi.isMockFunction(mock) && mock.mockReset()); at.takeOut.mockResolvedValue({ ok: true }); });
afterEach(cleanup);

it('shows whose note it is, and names one without a title after its owner', async () => {
  at.archives.mockResolvedValue({ total: 1, notes: [note('1', { title: '', saves: 12 })] });
  show();
  const link = await screen.findByRole('link', { name: /Sam’s drawing/ });
  expect(link.getAttribute('href')).toBe('/notes/s/1');
  expect(screen.getByText('Sam · 2 days ago · 12 saves')).toBeDefined();
  expect(screen.queryByRole('button', { name: /Options/ })).toBeNull();
});

it('is one line and one button when empty, and for the guest only the line', async () => {
  at.archives.mockResolvedValue({ total: 0, notes: [] });
  show();
  expect(await screen.findByRole('heading', { name: 'No notes yet' })).toBeDefined();
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Share a note']);
  cleanup();
  show({ guest: true });
  await screen.findByRole('heading', { name: 'No notes yet' });
  expect(screen.queryByRole('button')).toBeNull();
});

it('asks twice before taking down somebody else’s note', async () => {
  at.archives.mockResolvedValue({ total: 1, notes: [note('1')] });
  show({ runs: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Options for Note 1' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Take down' }));
  expect(at.takeOut).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Take down for good' }));
  await waitFor(() => expect(at.takeOut).toHaveBeenCalledWith('1', 'club'));
});

it('sorts, searches and pages', async () => {
  at.archives.mockImplementation(async (_id: string, { page }: { page: string }) => ({ total: 30, notes: page === '0' ? Array.from({ length: 24 }, (_, i) => note(String(i))) : [note('23'), ...Array.from({ length: 6 }, (_, i) => note(`x${i}`))] }));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Show 6 more' }));
  await waitFor(() => expect(screen.getAllByRole('link')).toHaveLength(30));
  fireEvent.click(screen.getByRole('button', { name: 'Most saved' }));
  await waitFor(() => expect(at.archives).toHaveBeenLastCalledWith('club', { sort: 'saved', q: '', page: '0' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yours' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'birds ' } });
  await waitFor(() => expect(at.archives).toHaveBeenLastCalledWith('club', { sort: 'newest', q: 'birds', page: '0', mine: '1' }));
});

it('shares one of my own notes, and goes to Notes when there are none', async () => {
  at.archives.mockResolvedValue({ total: 1, notes: [note('1')] });
  at.load.mockResolvedValue({ notes: [{ id: 'n1', title: 'Mine', archived: false, contentType: 'canvas', updatedAt: '2026-12-20T00:00:00.000Z' }, { id: 'n2', title: 'Trashed', archived: true, updatedAt: '' }] });
  at.addCohort.mockResolvedValue(undefined);
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Share a note' }));
  fireEvent.click(await screen.findByRole('button', { name: /Mine/ }));
  expect(screen.queryByText('Trashed')).toBeNull();
  expect(screen.getByText('Anyone can join this cohort and read it. They also see what you change later.')).toBeDefined();
  await waitFor(() => expect(at.addCohort).toHaveBeenCalledWith('n1', 'club'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  at.load.mockResolvedValue({ notes: [] });
  fireEvent.click(screen.getByRole('button', { name: 'Share a note' }));
  await waitFor(() => expect(at.push).toHaveBeenCalledWith('/notes'));
});
