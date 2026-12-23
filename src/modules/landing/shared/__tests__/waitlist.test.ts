import { describe, expect, it } from 'vitest';
import { DIAL, cleanEmail, cleanPhone, readSignup } from '../waitlist';

describe('waitlist rules', () => {
  it('tidies an email and turns down what is not one', () => {
    expect(cleanEmail('  Asha@Example.CO.in ')).toBe('asha@example.co.in');
    for (const bad of ['', 'asha', 'asha@', 'asha@example', 'a b@example.com', 'asha@example..com', 'a@@example.com']) expect(cleanEmail(bad)).toBeNull();
  });

  it('puts the country in front, however the number is typed', () => {
    for (const typed of ['98765 43210', '098765-43210', '+91 98765 43210', '0091 98765 43210']) expect(cleanPhone(typed, '91')).toBe('+919876543210');
    expect(cleanPhone('+44 7700 900123', '91')).toBe('+447700900123');
    expect(cleanPhone('(415) 555-0123', '1')).toBe('+14155550123');
    // Italy keeps its zero.
    expect(cleanPhone('06 6982 1234', '39')).toBe('+390669821234');
  });

  it('turns down numbers that cannot be', () => {
    for (const bad of ['', '12345', '12345 67890', '98765 4321', 'call me', '98765+43210']) expect(cleanPhone(bad, '91')).toBeNull();
  });

  it('knows a calling code for every country on the list', () => {
    for (const [code, dial] of Object.entries(DIAL)) { expect(code).toMatch(/^[A-Z]{2}$/); expect(dial).toMatch(/^[1-9]\d{0,2}$/); }
  });

  it('lets the number be left out, but not be wrong', () => {
    expect(readSignup({ email: 'a@b.co' })).toEqual({ email: 'a@b.co', phone: '', channel: '' });
    expect(readSignup({ email: 'a@b.co', phone: '+919876543210', channel: 'sms' })).toEqual({ email: 'a@b.co', phone: '+919876543210', channel: 'sms' });
    expect(readSignup({ email: 'a@b.co', phone: '+919876543210', channel: 'pigeon' })?.channel).toBe('whatsapp');
    for (const bad of [null, 'x', {}, { email: 1 }, { email: 'a@b.co', phone: '123' }, { email: 'a@b.co', phone: {} }]) expect(readSignup(bad)).toBeNull();
  });
});
