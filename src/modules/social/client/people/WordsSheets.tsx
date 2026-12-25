'use client';

import { useEffect, useState } from 'react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { LIMITS } from '@/src/modules/social/shared/people';
import { peopleApi } from '@/src/modules/social/shared/people-ui/api';
import { usernameProblem } from './username';
import styles from './Sheets.module.css';

interface Common<T> { value: T; busy: boolean; onSave: (value: T) => void; onClose: () => void }

function Form({ title, ready, busy, onSave, onClose, children }: { title: string; ready: boolean; busy: boolean; onSave: () => void; onClose: () => void; children: React.ReactNode }) {
  return (
    <PaperSheet
      title={title} size="medium" onClose={onClose} onSubmit={() => { if (ready && !busy) onSave(); }}
      footer={<><button type="button" className={paper.soft} onClick={onClose}>Cancel</button><button type="submit" className={paper.main} disabled={!ready || busy}>Save</button></>}
    >
      {children}
    </PaperSheet>
  );
}

export function NameSheet({ value, onSave, ...common }: Common<string>) {
  const [name, setName] = useState(value);
  return (
    <Form title="Your name" ready={!!name.trim()} onSave={() => onSave(name.trim())} {...common}>
      <label className={styles.field}>What friends call you<input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={LIMITS.name} autoComplete="name" /></label>
    </Form>
  );
}

export function BioSheet({ value, onSave, ...common }: Common<string>) {
  const [bio, setBio] = useState(value);
  return (
    <Form title="A line about you" ready onSave={() => onSave(bio.trim())} {...common}>
      <div>
        <label className={styles.field}>Not your job<textarea autoFocus rows={3} value={bio} onChange={(event) => setBio(event.target.value.replace(/\n/g, ' '))} maxLength={LIMITS.bio} placeholder="Turns long evenings into short, sharp stories." /></label>
        <p className={styles.hint} style={{ textAlign: 'right', marginTop: 6 }}>{LIMITS.bio - bio.length} left</p>
      </div>
    </Form>
  );
}

const IDEAS = ['the worst film ever made', 'how to fold a fitted sheet', 'Lisbon in February', 'why my sourdough died', 'the best seat on a night train', 'one song, on repeat, for a year', 'my grandmother’s card tricks', 'a very small island', 'birds that hold grudges'];

export function AskSheet({ value, onSave, ...common }: Common<string[]>) {
  const [things, setThings] = useState(() => Array.from({ length: LIMITS.askMe }, (_, index) => value[index] ?? ''));
  const [idea, setIdea] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setIdea((now) => now + LIMITS.askMe), 4000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <Form title="Ask me about" ready onSave={() => onSave(things.map((thing) => thing.trim()).filter(Boolean))} {...common}>
      <p className={paper.quiet}>Up to three things you could talk about all evening.</p>
      <div className={styles.things}>
        {things.map((thing, index) => (
          <div key={index} className={styles.field}>
            <input autoFocus={index === 0} value={thing} maxLength={LIMITS.askMeLength} aria-label={`Thing ${index + 1}`} placeholder={IDEAS[(idea + index) % IDEAS.length]} onChange={(event) => setThings(things.map((one, at) => (at === index ? event.target.value : one)))} />
          </div>
        ))}
      </div>
    </Form>
  );
}

/** Looks while you type whether a username is still free. */
export function UsernameSheet({ value, onSave, ...common }: Common<string>) {
  const [name, setName] = useState(value);
  const [answer, setAnswer] = useState<{ for: string; problem: string | null } | null>(null);
  const problem = usernameProblem(name);
  const same = name === value;
  useEffect(() => {
    if (problem || same) return;
    const stop = new AbortController();
    const later = window.setTimeout(() => {
      peopleApi.checkUsername(name, stop.signal).then(
        ({ why }) => setAnswer({ for: name, problem: why }),
        (error: Error) => { if (!stop.signal.aborted) setAnswer({ for: name, problem: error.message }); },
      );
    }, 250);
    return () => { window.clearTimeout(later); stop.abort(); };
  }, [name, problem, same]);
  const known = answer?.for === name ? answer : null;
  const bad = name ? problem ?? known?.problem : null;
  const good = !problem && !same && !!known && !known.problem;
  return (
    <Form title="Your username" ready={good} onSave={() => onSave(name)} {...common}>
      <div>
        <label className={styles.field}>
          How people find you
          <span className={styles.at}><span aria-hidden="true">@</span><input autoFocus value={name} onChange={(event) => setName(event.target.value.toLowerCase().replace(/^@|\s/g, ''))} maxLength={LIMITS.username.max} autoComplete="username" autoCapitalize="none" spellCheck={false} aria-describedby="username-says" /></span>
        </label>
        <p id="username-says" className={styles.hint} style={{ marginTop: 6 }} data-good={good || undefined} data-bad={!!bad || undefined} role="status">
          {bad ?? (good ? `@${name} is yours if you want it` : !name || same ? `${LIMITS.username.min} to ${LIMITS.username.max} letters, numbers and _` : 'One moment…')}
        </p>
      </div>
    </Form>
  );
}
