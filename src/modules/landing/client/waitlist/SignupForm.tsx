import Link from 'next/link';
import { CONSENT, DIAL } from '../../shared/waitlist';
import type { Signup } from './useSignup';

/** The same questions in both designs. Each brings its own stylesheet, and its own words inside the boxes. */
export function SignupForm({ signup: s, styles, id, hints }: { signup: Signup; styles: Record<string, string>; id: string; hints: { email: string; phone: string } }) {
  return (
    <form data-waitlist onSubmit={s.send} noValidate className={styles.form} inert={s.isIn}>
      <div className={styles.fields}>
        <label className={styles.field} data-good={s.goodEmail || undefined} data-wrong={s.problem?.field === 'email' || undefined}>
          <span>Email</span>
          <input data-bare-input name="email" type="email" inputMode="email" autoComplete="email" placeholder={hints.email} defaultValue={s.email} onChange={(e) => s.setEmail(e.target.value)} aria-invalid={s.problem?.field === 'email'} aria-describedby={`${id}-note`} required />
        </label>
        <div className={styles.field} data-good={s.goodPhone || undefined} data-wrong={s.problem?.field === 'phone' || undefined}>
          <label htmlFor={`${id}-phone`}>Phone</label>
          <span className={styles.land}>
            <b aria-hidden="true">+{DIAL[s.land]}</b>
            <select aria-label="Country code" value={s.land} onChange={(e) => s.setLand(e.target.value)}>
              {Object.entries(DIAL).map(([code, dial]) => <option key={code} value={code}>{code} +{dial}</option>)}
            </select>
          </span>
          <input data-bare-input id={`${id}-phone`} name="phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder={hints.phone} defaultValue={s.phone} onChange={(e) => s.setPhone(e.target.value)} aria-invalid={s.problem?.field === 'phone'} aria-describedby={`${id}-note`} />
          <span className={styles.by} role="radiogroup" aria-label="How should we reach this number?">
            {(['whatsapp', 'sms'] as const).map((way) => (
              <label key={way}>
                <input type="radio" name="channel" value={way} checked={s.channel === way} onChange={() => s.setChannel(way)} />
                <i>{way === 'whatsapp' ? 'WhatsApp' : 'Text'}</i>
              </label>
            ))}
          </span>
        </div>
      </div>
      <input className={styles.trap} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <button type="submit" disabled={!s.alive} className={styles.go} aria-disabled={s.step === 'sending'}>{s.step === 'sending' ? 'One second…' : 'Wake me when it opens'}</button>
      <p id={`${id}-note`} className={styles.note} role={s.problem ? 'alert' : undefined} data-wrong={!!s.problem || undefined}>
        {s.problem?.text ?? <>{CONSENT.text} <Link href="/policy">Privacy</Link></>}
      </p>
    </form>
  );
}
