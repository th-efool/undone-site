import Link from 'next/link';
import { X } from 'lucide-react';
import type { BodyDoubling } from '@/src/modules/social/shared/contracts';
import { Face } from '@/src/modules/social/shared/face/Face';
import type { PersonView } from './sheets/PersonSheet';
import type { Act } from './useSocial';
import styles from './BodyDoubling.module.css';

/** What waits for an answer: who wants to be friends, and what friends sent. */
export function Asks({ data, act, busy, onOpen }: { data: BodyDoubling; act: Act; busy: boolean; onOpen: (id: string, view?: PersonView) => void }) {
  const { me, friends, notes } = data;
  const asking = data.requests.filter(({ incoming }) => incoming);
  if (!asking.length && !notes.length) return null;
  const canNudge = (id?: string) => me.done && friends.some((friend) => friend.id === id && friend.lines.length > 0 && !friend.now);
  return (
    <section className={styles.asks} aria-label="For you">
      {asking.map(({ id, person, guest }) => (
        <article key={id}>
          <Face person={person} />
          <p><b>{person.name} wants to be friends</b>{guest && 'Many people share the guest account. All of them would see your days.'}</p>
          <div>
            <button type="button" className={styles.act} data-strong disabled={busy} onClick={() => act({ action: 'answer', friendshipId: id, accept: true })}>Yes</button>
            <button type="button" className={styles.act} disabled={busy} onClick={() => act({ action: 'answer', friendshipId: id, accept: false })}>Not now</button>
          </div>
        </article>
      ))}
      {notes.map((note) => (
        <article key={note.id}>
          {note.person && <Face person={note.person} />}
          <p><b>{note.title}</b>{note.body}</p>
          {note.href && <div><Link className={styles.act} data-strong href={note.href}>Have a look</Link></div>}
          {(note.type === 'nudge' || note.type === 'reminder') && !me.done && <div><Link className={styles.act} data-strong href="/play">Fine, I’ll do it</Link></div>}
          {note.type === 'nudge' && canNudge(note.person?.id) && <div><button type="button" className={styles.act} onClick={() => onOpen(note.person!.id, 'nudge')}>Nudge back</button></div>}
        </article>
      ))}
      {notes.length > 0 && <button type="button" className={styles.clear} disabled={busy} onClick={() => act({ action: 'read' })}><X aria-hidden="true" />Clear</button>}
    </section>
  );
}
