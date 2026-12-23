'use client';

import { useEffect, useState } from 'react';
import { Link2, Search } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { apiUrl } from '@/src/shared/api/apiUrl';
import type { BodyDoubling } from '@/src/modules/social/shared/contracts';
import { getAvatar } from '@/src/client/mock/avatars';
import { useShareLink } from '../useShareLink';
import type { Act } from '../useSocial';
import styles from './Sheet.module.css';

type Found = { id: string; name: string | null; username: string | null; image: string | null };

/** Your link first, because most friends are not on Undone yet; a search for those who are. */
export function FriendsSheet({ data, act, busy, onClose }: { data: BodyDoubling; act: Act; busy: boolean; onClose: () => void }) {
  const share = useShareLink(data.me.code);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ for: string; people: Found[] | null }>({ for: '', people: [] });
  const asked = query.trim();
  const known = new Set([...data.friends.map(({ id }) => id), ...data.requests.map(({ person }) => person.id)]);
  const waiting = data.requests.filter(({ incoming }) => !incoming);

  useEffect(() => {
    if (asked.length < 2) return;
    const stop = new AbortController();
    const later = window.setTimeout(async () => {
      try {
        const response = await fetch(apiUrl(`/api/people?q=${encodeURIComponent(asked)}`), { credentials: 'include', signal: stop.signal });
        if (!response.ok) throw new Error();
        setFound({ for: asked, people: await response.json() });
      } catch {
        if (!stop.signal.aborted) setFound({ for: asked, people: null });
      }
    }, 300);
    return () => { window.clearTimeout(later); stop.abort(); };
  }, [asked]);

  return (
    <PaperSheet title="Add a friend" onClose={onClose}>
      <p className={paper.lead}>Send your link. When they open it, you’re friends.</p>
      <button type="button" className={paper.main} onClick={share}><Link2 aria-hidden="true" />Share my link</button>
      {data.me.guest && <p className={paper.quiet}>You’re on the guest account, which everybody can use. With your own you can look people up too.</p>}
      {!data.me.guest && <label className={styles.search}><Search aria-hidden="true" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Already on Undone? Their name" autoComplete="off" /></label>}
      {asked.length >= 2 && (
        <ul className={styles.people} aria-live="polite">
          {found.for !== asked && <li className={paper.quiet}>Looking…</li>}
          {found.for === asked && !found.people && <li className={paper.quiet}>The search didn’t answer. Try again.</li>}
          {found.for === asked && found.people?.length === 0 && <li className={paper.quiet}>Nobody by that name. Send them your link.</li>}
          {found.for === asked && found.people?.slice(0, 8).map((person) => (
            <li key={person.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- photo hosts are whatever people signed in with */}
              <img src={person.image || getAvatar(person.id)} alt="" referrerPolicy="no-referrer" />
              <span><b>{person.name || person.username}</b>{person.username && <small>@{person.username}</small>}</span>
              {known.has(person.id) ? <small>{data.friends.some(({ id }) => id === person.id) ? 'Friends' : 'Asked'}</small>
                : <button type="button" disabled={busy} onClick={() => act({ action: 'befriend', userId: person.id })}>Ask</button>}
            </li>
          ))}
        </ul>
      )}
      {waiting.length > 0 && <p className={paper.quiet}>Still to answer: {waiting.map(({ person }) => person.name).join(', ')}.</p>}
    </PaperSheet>
  );
}
