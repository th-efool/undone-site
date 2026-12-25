// @vitest-environment jsdom
import { createRef } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatApi } from '../api';
import { chatStore, useChats } from '../store';
import { ChatUiContext, type ChatUi } from '../ui';
import { WriteLine } from '../write/WriteLine';
import { chat, maya, message } from './made';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
const ui = { replyTo: null, editing: null, reply: vi.fn(), edit: vi.fn(), show: vi.fn(), insert: vi.fn() } as unknown as ChatUi;
const Line = () => { const row = useChats((state) => state.chats.c1); return row ? <WriteLine chat={row} insert={createRef()} /> : null; };
const field = () => screen.getByLabelText<HTMLTextAreaElement>(/Write to|Message/);

beforeEach(async () => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
  vi.stubGlobal('CSS', { supports: () => true });
  vi.spyOn(chatApi, 'home').mockResolvedValue({ me: maya, guest: false, chats: [chat('c1')], fresh: [], requests: [], cursor: '1' });
  vi.spyOn(chatApi, 'mine').mockResolvedValue({ chat: null });
  const at = new Date().toISOString();
  vi.spyOn(chatApi, 'messages').mockResolvedValue({ messages: [message(1, { mine: true, at }), message(2, { at })], older: false, newer: false, readSeq: 2 });
  await chatStore.load();
  await chatStore.reload('c1');
  render(<QueryClientProvider client={new QueryClient()}><ChatUiContext.Provider value={ui}><Line /></ChatUiContext.Provider></QueryClientProvider>);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('keys in the writing line', () => {
  it('Enter sends, Shift+Enter and an unfinished word do not', () => {
    const send = vi.spyOn(chatStore, 'send').mockResolvedValue();
    fireEvent.change(field(), { target: { value: ' hey ' } });
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true });
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    expect(send).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(send).toHaveBeenCalledExactlyOnceWith('c1', expect.objectContaining({ text: 'hey' }));
  });
  it('Enter in an empty line sends nothing', () => {
    const send = vi.spyOn(chatStore, 'send').mockResolvedValue();
    fireEvent.change(field(), { target: { value: '  ' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(send).not.toHaveBeenCalled();
  });
  it('Arrow up in an empty line changes my last message', () => {
    fireEvent.change(field(), { target: { value: 'x' } });
    fireEvent.keyDown(field(), { key: 'ArrowUp' });
    expect(ui.edit).not.toHaveBeenCalled();
    fireEvent.change(field(), { target: { value: '' } });
    fireEvent.keyDown(field(), { key: 'ArrowUp' });
    expect(ui.edit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'm1' }));
  });
});
