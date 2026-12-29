'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe, Link2, Lock, Ticket } from 'lucide-react';
import { useToast } from '@/src/client/hooks/useToast';
import { getAvatar } from '@/src/client/mock/avatars';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { invitePath, type Audience, type FriendAround } from '@/src/modules/cohort/shared/invite';
import styles from './InviteButton.module.css';

type Around = Audience & { friends: FriendAround[] };
const WHO = {
  PUBLIC: { Icon: Globe, says: 'Public. Anybody can find this and join.' },
  INVITE_ONLY: { Icon: Ticket, says: 'Invite only. People with the link can look around, then join.' },
  PRIVATE: { Icon: Lock, says: 'Private. Nobody new can come in.' },
};

interface InviteButtonProps { cohortId: string; title: string; isLoggedIn: boolean; className?: string; children: React.ReactNode }

/** Shares a cohort: who can get in, one link, and friends to tell. */
export function InviteButton({ cohortId, title, isLoggedIn, className, children }: InviteButtonProps) {
  const [open, setOpen] = useState(false);
  const toast = useToast();

  const send = async (path: string) => {
    const url = `${window.location.origin}${path}`;
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast.error(`Copy it yourself: ${url}`, 15_000);
    }
  };
  const publicPath = `/cohort/${encodeURIComponent(cohortId)}/overview`;

  return (
    <>
      <button type="button" className={className} aria-label="Share cohort" onClick={() => (isLoggedIn ? setOpen(true) : void send(publicPath))}>{children}</button>
      {open && <InviteSheet cohortId={cohortId} publicPath={publicPath} send={send} onClose={() => setOpen(false)} />}
    </>
  );
}

function InviteSheet({ cohortId, publicPath, send, onClose }: { cohortId: string; publicPath: string; send: (path: string) => Promise<void>; onClose: () => void }) {
  const toast = useToast();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<string[]>([]);
  const key = ['cohort-audience', cohortId];
  const link = apiUrl(`/api/cohort/${encodeURIComponent(cohortId)}/invite-link`);
  const { data, isError, refetch } = useQuery({
    queryKey: key, staleTime: 0, refetchOnMount: true, retry: false,
    queryFn: async (): Promise<Around> => {
      const response = await fetch(link, { credentials: 'include' });
      if (!response.ok) throw new Error();
      return response.json();
    },
  });

  const run = async (work: () => Promise<Response>, done?: (body: { message?: string | null }) => void) => {
    setBusy(true);
    try {
      const response = await work();
      const body = await response.json().catch(() => null);
      if (!response.ok) toast.error(body?.error ?? 'That didn’t work. Try again.');
      else done?.(body);
    } catch {
      toast.error('That didn’t work. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const change = (method: 'POST' | 'DELETE') => run(() => fetch(link, { method, credentials: 'include' }), (body) => client.setQueryData(key, body));
  const tell = (friend: FriendAround) => run(
    () => fetch(apiUrl('/api/social'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ action: 'invite', userId: friend.id, cohortId }) }),
    ({ message }) => { setAsked([...asked, friend.id]); if (message) toast.success(message); },
  );

  const who = data && WHO[data.visibility];
  const others = data ? data.learners - 1 : 0;
  const says = !data || !who ? null : data.visibility === 'INVITE_ONLY' && data.runs && !data.code ? 'The invite link has ended. Nobody new can come in.'
    : data.visibility === 'PRIVATE' && data.runs ? (others > 0 ? `Private. You and ${others === 1 ? 'one other person' : `${others} other people`} can see this.` : 'Private. Only you can see this.')
    : who.says;
  const path = data?.visibility === 'PUBLIC' ? publicPath : data?.code ? invitePath(data.code) : null;
  return (
    <PaperSheet title="Bring somebody along" onClose={onClose}>
      {!data && <p className={paper.quiet} role="status">{isError ? <>This didn’t load. <button type="button" className={paper.plain} onClick={() => void refetch()}>Try again</button></> : 'One moment…'}</p>}
      {data && who && <p className={styles.who}><who.Icon aria-hidden="true" />{says}{data.until && ` The link works until ${new Date(data.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`}</p>}
      {path && <button type="button" className={paper.main} onClick={() => void send(path)}><Link2 aria-hidden="true" />{data?.visibility === 'PUBLIC' ? 'Share the link' : 'Share the invite link'}</button>}
      {data && (data.visibility === 'PRIVATE' ? data.decides : data.runs) && data.visibility !== 'PUBLIC' && !path && <button type="button" className={paper.main} disabled={busy} onClick={() => void change('POST')}><Link2 aria-hidden="true" />{data.visibility === 'PRIVATE' ? 'Make an invite link' : 'Make a new link'}</button>}
      {data && !path && !(data.visibility === 'PRIVATE' ? data.decides : data.runs) && <p className={paper.quiet}>Whoever made this cohort hands out the invites.</p>}
      {data && path && data.friends.length > 0 && (
        <ul className={styles.friends}>
          {data.friends.map((friend) => (
            <li key={friend.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- photo hosts are whatever people signed in with */}
              <img src={friend.image || getAvatar(friend.id)} alt="" referrerPolicy="no-referrer" />
              <b>{friend.name}</b>
              {friend.member ? <small>Already in</small> : asked.includes(friend.id) ? <small>Told</small> : <button type="button" disabled={busy} onClick={() => void tell(friend)}>Invite</button>}
            </li>
          ))}
        </ul>
      )}
      {data?.decides && data.visibility === 'INVITE_ONLY' && path && <button type="button" className={paper.plain} disabled={busy} onClick={() => void change('DELETE')}>Turn the link off. Whoever is in stays in.</button>}
    </PaperSheet>
  );
}
