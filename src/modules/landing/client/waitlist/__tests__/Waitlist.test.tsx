// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Waitlist } from '../Waitlist';

const send = vi.fn();
const reply = (ok: boolean, body: object = {}) => ({ ok, json: async () => body });
const fill = (email: string, phone = '') => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Phone'), { target: { value: phone } });
  fireEvent.click(screen.getByRole('button', { name: /wake me/i }));
};

describe.each([['phone', true], ['wide', false]])('Waitlist, %s', (_, upright) => {
  beforeEach(() => {
    vi.stubGlobal('fetch', send.mockReset().mockResolvedValue(reply(true)));
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('aspect-ratio') ? upright : true, addEventListener: () => {}, removeEventListener: () => {} }));
    window.scrollTo = vi.fn() as never;
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('sends a clean number and then says you are in', async () => {
    render(<Waitlist />);
    fireEvent.change(screen.getByLabelText('Country code'), { target: { value: 'IN' } });
    fill('asha@example.com', '98765 43210');
    expect(await screen.findByText(/You’re in\./)).toBeTruthy();
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ email: 'asha@example.com', phone: '+919876543210', channel: 'whatsapp', website: '' });
    expect(screen.getByText(/We’ll WhatsApp you/)).toBeTruthy();
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('promises an email to someone who left no number', async () => {
    render(<Waitlist />);
    fill('asha@example.com');
    expect(await screen.findByText(/We’ll email you/)).toBeTruthy();
  });

  it('points at the field that is wrong and sends nothing', () => {
    render(<Waitlist />);
    fill('asha');
    expect(screen.getByRole('alert').textContent).toMatch(/email/);
    expect(document.activeElement).toBe(screen.getByLabelText('Email'));
    fill('asha@example.com', '123');
    expect(document.activeElement).toBe(screen.getByLabelText('Phone'));
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps what was typed before the page came alive', async () => {
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(<Waitlist />);
    expect(container.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
    // The server sends both designs. Only the one that fits the screen can be typed in.
    const forms = container.querySelectorAll('form');
    expect(forms.length).toBe(2);
    forms[upright ? 1 : 0].querySelector<HTMLInputElement>('[name=email]')!.value = 'quick@example.com';
    render(<Waitlist />, { container, hydrate: true });
    await waitFor(() => expect(container.querySelector('main')!.dataset.warmth).toBe('1'));
    expect(container.querySelectorAll('form').length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: /wake me/i }));
    expect(await screen.findByText(/You’re in\./)).toBeTruthy();
    expect(JSON.parse(send.mock.calls[0][1].body).email).toBe('quick@example.com');
  });

  it('keeps what was typed when sending fails, and lets them try again', async () => {
    send.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<Waitlist />);
    fill('asha@example.com');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('That didn’t go through. Please try again.'));
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('asha@example.com');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /wake me/i })); });
    expect(await screen.findByText(/You’re in\./)).toBeTruthy();
  });
});
