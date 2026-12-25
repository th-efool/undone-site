// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NewGroup } from '../dialogs/NewGroup';
import { chatApi } from '../api';
import { chatStore } from '../store';

const person = (id: string) => ({ id, name: id, fullName: id, username: id.toLowerCase(), image: null });
beforeEach(async () => {
  vi.spyOn(chatApi, 'home').mockResolvedValue({ me: person('Maya'), guest: false, chats: [], fresh: ['Kai', 'Nora'].map((id) => ({ person: { ...person(id), here: false, lastHere: null }, since: '' })), requests: [], cursor: '' });
  vi.spyOn(chatApi, 'search').mockResolvedValue({ chats: [], people: [person('Tom')], messages: [], total: 0 });
  await chatStore.load();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('takes people first, then a name, and makes the group once', async () => {
  const make = vi.spyOn(chatStore, 'newGroup').mockResolvedValue({ chat: {} as never, invited: [] });
  const close = vi.fn();
  render(<NewGroup onClose={close} />);
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  expect(button('Next').disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: /Kai/ }));
  // Somebody I do not know yet, with Enter.
  const search = screen.getByRole('textbox', { name: 'Add people' });
  fireEvent.change(search, { target: { value: 'to' } });
  await screen.findByRole('checkbox', { name: /Tom/ });
  fireEvent.keyDown(search, { key: 'Enter' });
  expect(screen.getByText('2 people')).toBeTruthy();

  fireEvent.click(button('Next'));
  expect(button('Make the group').disabled).toBe(true);
  fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: ' Night owls ' } });
  fireEvent.click(button('Back'));
  expect(screen.getByText('2 people')).toBeTruthy();
  fireEvent.click(button('Next'));
  fireEvent.click(button('Make the group'));
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(make).toHaveBeenCalledTimes(1);
  expect(make.mock.calls[0][0]).toMatchObject({ title: 'Night owls', people: ['Kai', 'Tom'], place: 'night', rules: { pin: false, media: true } });
});
