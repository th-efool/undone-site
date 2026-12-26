/** What someone leaves on /waitlist, and the rules both the form and the server hold it to. */
export type Channel = 'whatsapp' | 'sms';
export interface Signup { email: string; phone: string; channel: Channel | '' }

/** The words people agree to under the button. Change the version with the words: it is stored with every sign-up. */
export const CONSENT = { version: '2026-12-26', text: 'Add your own number to hear first. Only early access news.' };

/** Country and calling code. A code that is not here can be typed into the number with a +. */
export const DIAL: Record<string, string> = Object.fromEntries(
  ('IN91 US1 GB44 AE971 AR54 AT43 AU61 BD880 BE32 BR55 CA1 CH41 CL56 CN86 CO57 CZ420 DE49 DK45 EG20 ES34 FI358 FR33 GH233 GR30 HK852 HU36 ID62 IE353 IL972 IT39 '
    + 'JP81 KE254 KR82 LK94 MA212 MX52 MY60 NG234 NL31 NO47 NP977 NZ64 PE51 PH63 PK92 PL48 PT351 QA974 RO40 SA966 SE46 SG65 TH66 TR90 TW886 UA380 VN84 ZA27')
    .split(' ').map((pair) => [pair.slice(0, 2), pair.slice(2)]),
);

export function cleanEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/.test(email) ? email : null;
}

/** The number with its country code ("+919876543210"), or null if it cannot be one. */
export function cleanPhone(value: string, dial = ''): string | null {
  if (!/^[\d\s().+-]+$/.test(value)) return null;
  const typed = value.replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (typed.lastIndexOf('+') > 0) return null;
  const digits = typed.startsWith('+') ? typed.slice(1) : dial + (dial === '39' ? typed : typed.replace(/^0/, ''));
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  if (digits.startsWith('91') && !/^91[6-9]\d{9}$/.test(digits)) return null;
  return `+${digits}`;
}

/** What the server accepts. The number may be left out, but not be wrong. */
export function readSignup(body: unknown): Signup | null {
  if (!body || typeof body !== 'object') return null;
  const { email, phone = '', channel } = body as Record<string, unknown>;
  if (typeof email !== 'string' || typeof phone !== 'string' || phone.length > 40) return null;
  const address = cleanEmail(email);
  const number = phone.trim() ? cleanPhone(phone) : '';
  if (!address || number === null) return null;
  return { email: address, phone: number, channel: number ? (channel === 'sms' ? 'sms' : 'whatsapp') : '' };
}
