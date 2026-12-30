'use client';

import { useDeferredValue, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Copy, Crown, Download, ListChecks, GraduationCap, Mail, RotateCcw, Search, ShieldCheck, UserMinus, UserPlus, UserRound, X } from 'lucide-react';
import type { MenuItem } from '@/src/client/components/ui/PaperMenu';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { useToast } from '@/src/client/hooks/useToast';
import { Face } from '@/src/modules/social/shared/face/Face';
import { ago } from '@/src/modules/social/shared/ago';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { InviteButton } from '../cohort/components/InviteButton';
import { LIMITS, ROLE_LINES, ROLE_NAMES, STATE_NAMES, STATES, type InviteLine, type OverviewPage, type PeoplePage, type PersonLine, type RemovedPerson, type Role, type State } from '@/src/modules/cohort/shared/manage';
import { Act, Dots, Empty, Pick, Sure, Swipe, Top, Waiting } from './parts';
import { areaKey, areaPath, ask, useArea, useChange, useHead } from './useManage';
import styles from './Manage.module.css';

type Tab = 'all' | 'team' | 'invites' | 'removed';
const people = (count: number) => `${count.toLocaleString('en')} ${count === 1 ? 'person' : 'people'}`;

export function People() {
  const { id, title, may } = useHead();
  const [tab, setTab] = useState<Tab>('all');
  const [mailing, setMailing] = useState(false);
  return (
    <>
      <Top title="People">
        {may('run') && <Act Icon={Mail} onClick={() => setMailing(true)}>Invite by email</Act>}
        <InviteButton cohortId={id} title={title} isLoggedIn className={styles.button}><UserPlus aria-hidden="true" /><span>Share a link</span></InviteButton>
      </Top>
      <Pick label="Show" on={tab} onPick={setTab} all={[{ key: 'all', name: 'Everybody' }, { key: 'team', name: 'Team' }, ...(may('run') ? [{ key: 'invites' as const, name: 'Email invites' }] : []), { key: 'removed', name: 'Removed' }]} />
      {(tab === 'all' || tab === 'team') && <Members key={tab} team={tab === 'team'} />}
      {tab === 'invites' && <Invites onNew={() => setMailing(true)} />}
      {tab === 'removed' && <Removed />}
      {mailing && <MailSheet onClose={() => setMailing(false)} onSent={() => setTab('invites')} />}
    </>
  );
}

function Members({ team }: { team: boolean }) {
  const { id, may } = useHead();
  const [typed, setTyped] = useState('');
  const q = useDeferredValue(typed.trim());
  // A number on the overview leads here.
  const asked = useSearchParams().get('state') as State;
  const [state, setState] = useState<State | ''>(!team && STATES.includes(asked) ? asked : '');
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [removing, setRemoving] = useState<{ id: string; name: string }[] | null>(null);
  const [rolling, setRolling] = useState<PersonLine[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const from = useRef<string | null>(null);
  const states = useArea<OverviewPage>('overview').data?.numbers.states;
  const change = useChange();
  const query = { q, state, group: team ? 'team' : '' };
  const pages = useInfiniteQuery({
    queryKey: areaKey(id, 'people', query),
    queryFn: ({ pageParam }) => ask<PeoplePage>(areaPath(id, 'people', { ...query, cursor: pageParam })),
    initialPageParam: '', getNextPageParam: (page) => page.next ?? undefined, placeholderData: (before) => before,
  });
  const all = pages.data?.pages.flatMap((page) => page.people) ?? [];
  const { total = 0, matching = 0 } = pages.data?.pages[0] ?? {};
  const filtered = !!(q || state);
  const rest = () => { setPicking(false); setPicked([]); };
  const role = (who: PersonLine[], to: Exclude<Role, 'owner'>) => change.mutate({ area: 'people', body: { do: 'role', people: who.map((person) => person.id), role: to }, said: who.length === 1 ? `${who[0].name} is ${to === 'learner' ? 'a learner' : `a ${ROLE_NAMES[to].toLowerCase()}`} now.` : `${people(who.length)} are ${ROLE_NAMES[to].toLowerCase()}s now.` }, { onSuccess: () => { setRolling(null); rest(); } });
  const pick = (person: PersonLine, range: boolean) => {
    const order = all.filter((one) => one.mine).map((one) => one.id);
    const [a, b] = [order.indexOf(from.current ?? ''), order.indexOf(person.id)];
    const add = range && a >= 0 ? order.slice(Math.min(a, b), Math.max(a, b) + 1) : null;
    from.current = person.id;
    setPicked((add ? [...new Set([...picked, ...add])] : picked.includes(person.id) ? picked.filter((one) => one !== person.id) : [...picked, person.id]).slice(0, LIMITS.peoplePerCall));
  };
  const chosen = all.filter((person) => picked.includes(person.id));
  const now = all.find((person) => person.id === open);
  const items = (person: PersonLine): (MenuItem | false)[] => [
    !!person.username && { label: 'See profile', icon: UserRound, onPick: () => window.location.assign(`/u/${encodeURIComponent(person.username!)}`) },
    person.mine && may('run') && { label: 'Change role', icon: ShieldCheck, onPick: () => setRolling([person]) },
    person.mine && { label: 'Remove', icon: UserMinus, danger: true, onPick: () => setRemoving([person]) },
  ];
  return (
    <>
      {!team && (
        <div className={styles.tools}>
          <label className={styles.search}><Search aria-hidden="true" /><input type="search" value={typed} placeholder="Find somebody" aria-label="Find somebody" onChange={(event) => setTyped(event.target.value)} /></label>
          <Pick label="How they are doing" on={state} onPick={setState} all={[{ key: '' as State | '', name: 'All' }, ...STATES.map((one) => ({ key: one, name: STATE_NAMES[one], count: states?.[one], dot: one }))]} />
        </div>
      )}
      {!pages.data ? <Waiting of={pages} tall /> : !all.length ? (filtered ? <Empty title="Nobody like that" line="Try another name, or show all." /> : <Empty picture="hot-air-balloon" title={team ? 'Just you so far' : 'Nobody here yet'} line={team ? 'Open somebody’s menu under Everybody to make them a helper.' : 'Share the link, or send invites by email.'} />) : (
        <section className={styles.box}>
          {!team && <header className={styles.count}><p>{filtered ? `${matching.toLocaleString('en')} of ${people(total)}` : people(total)}</p><span>{(picking || all.some((person) => person.mine)) && <button type="button" aria-pressed={picking} onClick={() => { setPicking(!picking); setPicked([]); }}><ListChecks aria-hidden="true" />{picking ? 'Done' : 'Pick several'}</button>}{may('run') && <a href={apiUrl(areaPath(id, 'export'))} download><Download aria-hidden="true" />Download</a>}</span></header>}
          <ul className={styles.people}>
            {all.map((person) => {
              const line = person.role === 'learner' || person.done > 0 ? [person.state === null ? null : STATE_NAMES[person.state], person.done > 0 && person.done < 100 ? `${person.done}% done` : null].filter(Boolean).join(', ') : `Since ${new Date(person.joinedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
              const body = <><Face person={person} /><span className={styles.who}><b>{person.name}{person.me && ' (you)'}</b><small>{person.role !== 'learner' && <em data-role={person.role}>{ROLE_NAMES[person.role]}</em>}{line}</small></span></>;
              return (
                <li key={person.id}>
                  {picking ? <label data-off={!person.mine || undefined}><input type="checkbox" disabled={!person.mine || (!picked.includes(person.id) && picked.length >= LIMITS.peoplePerCall)} checked={picked.includes(person.id)} readOnly onClick={(event) => pick(person, event.shiftKey)} />{body}</label>
                    : <Swipe actions={person.mine ? [...(may('run') ? [{ label: 'Role', onPick: () => setRolling([person]) }] : []), { label: 'Remove', danger: true, onPick: () => setRemoving([person]) }] : []}><div className={styles.person}><button type="button" aria-haspopup="dialog" onClick={() => setOpen(person.id)}>{body}{!team && person.role === 'learner' && <span className={styles.meter} data-state={person.state ?? undefined} aria-hidden="true"><i style={{ width: `${person.done}%` }} /></span>}</button><Dots label={person.name} items={items(person)} /></div></Swipe>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {pages.hasNextPage && <button type="button" className={styles.more} disabled={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>{pages.isFetchingNextPage ? 'One moment…' : 'Show more people'}</button>}
      {picking && picked.length > 0 && <div className={styles.dock} role="status"><span>{people(picked.length)}</span><button type="button" onClick={() => setPicked([])}>None</button><button type="button" onClick={() => setRemoving(chosen)}>Remove</button>{may('run') && <button type="button" data-main onClick={() => setRolling(chosen)}>Change role</button>}</div>}
      {removing && (
        <Sure title={removing.length === 1 ? `Remove ${removing[0].name}?` : `Remove ${people(removing.length)}?`} yes="Remove" danger busy={change.isPending} onClose={() => setRemoving(null)}
          onYes={() => change.mutate({ area: 'people', body: { do: 'remove', people: removing.map((person) => person.id) }, said: removing.length === 1 ? `${removing[0].name} is out.` : `${people(removing.length)} are out.` }, { onSuccess: () => { setRemoving(null); setOpen(null); rest(); } })}>
          <p className={paper.lead}>They lose access and leave the group chat. They can’t join again until you let them back in. Their progress is kept.</p>
        </Sure>
      )}
      {now && !rolling && !removing && <PersonSheet person={now} onClose={() => setOpen(null)} onRole={may('run') ? () => setRolling([now]) : undefined} onRemove={() => setRemoving([now])} />}
      {rolling && <RoleSheet who={rolling} busy={change.isPending} onPick={(to) => role(rolling, to)} onClose={() => setRolling(null)} />}
    </>
  );
}

/** One person: how far they are, since when, and what may be done about it. */
function PersonSheet({ person, onRole, onRemove, onClose }: { person: PersonLine; onRole?: () => void; onRemove: () => void; onClose: () => void }) {
  const learns = person.role === 'learner' || person.done > 0;
  return (
    <PaperSheet title={person.name} size="medium" onClose={onClose} footer={person.mine ? <><button type="button" className={paper.soft} onClick={onRemove}>Remove</button>{onRole && <button type="button" className={paper.main} onClick={onRole}>Change role</button>}</> : undefined}>
      <div className={styles.card1}><Face person={person} /><div><b>{ROLE_NAMES[person.role]}{person.me && ', and you'}</b><small>{ROLE_LINES[person.role]}</small></div></div>
      {learns && <div className={styles.far} data-state={person.state ?? undefined}><p><b>{person.done}%</b> of the lessons finished</p><i aria-hidden="true"><i style={{ width: `${person.done}%` }} /></i><small>{person.state ? STATE_NAMES[person.state] : 'Keeps their days private'}</small></div>}
      <p className={paper.quiet}>In since {new Date(person.joinedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
      {person.username && <a className={paper.plain} href={`/u/${encodeURIComponent(person.username)}`}>See profile</a>}
    </PaperSheet>
  );
}

const ROLE_ICONS = { learner: GraduationCap, moderator: ShieldCheck, 'co-manager': Crown };
function RoleSheet({ who, busy, onPick, onClose }: { who: PersonLine[]; busy: boolean; onPick: (role: Exclude<Role, 'owner'>) => void; onClose: () => void }) {
  const { may } = useHead();
  return (
    <PaperSheet title={who.length === 1 ? `What may ${who[0].name} do?` : `What may these ${people(who.length)} do?`} onClose={onClose}>
      <ul className={styles.options}>
        {(['learner', 'moderator', 'co-manager'] as const).filter((role) => role !== 'co-manager' || may('own')).map((role) => {
          const Icon = ROLE_ICONS[role];
          return <li key={role}><button type="button" disabled={busy} aria-pressed={who.every((person) => person.role === role)} onClick={() => (who.every((person) => person.role === role) ? onClose() : onPick(role))}><Icon aria-hidden="true" /><span><b>{ROLE_NAMES[role]}</b><small>{ROLE_LINES[role]}</small></span></button></li>;
        })}
      </ul>
    </PaperSheet>
  );
}

const useCopy = () => {
  const toast = useToast();
  return async (text: string, said = 'Copied.') => { try { await navigator.clipboard.writeText(text); toast.success(said); } catch { toast.error(`Copy it yourself: ${text}`, 15_000); } };
};

function Invites({ onNew }: { onNew: () => void }) {
  const page = useArea<{ invites: InviteLine[] }>('invites');
  const change = useChange<{ sent?: boolean; link?: string | null }>();
  const copy = useCopy();
  if (!page.data) return <Waiting of={page} tall />;
  if (!page.data.invites.length) return <Empty picture="globe-atlas" title="No invites by email yet" line="Each one works once, for seven days."><button type="button" className={paper.main} onClick={onNew}>Invite by email</button></Empty>;
  return (
    <section className={styles.box}>
      <ul className={styles.people}>
        {page.data.invites.map((invite) => (
          <li key={invite.id}>
            <div className={styles.person}>
              <i className={styles.round} aria-hidden="true"><Mail /></i>
              <span className={styles.who}><b>{invite.email}</b><small><em data-state={invite.state}>{invite.state === 'waiting' ? 'Waiting' : invite.state === 'joined' ? 'Joined' : 'Ended'}</em>{invite.by}, {ago(invite.sentAt)}</small></span>
              <Dots label={invite.email} items={invite.state === 'joined' ? [] : [
                { label: 'Send again', icon: RotateCcw, onPick: () => change.mutate({ area: 'people', body: { do: 'resend', invite: invite.id }, said: 'Sent again. The older link no longer works.' }, { onSuccess: (answer) => { if (!answer.sent && answer.link) void copy(answer.link, 'The mail didn’t go out. The new link is copied, so you can send it yourself.'); } }) },
                { label: 'Take back', icon: X, danger: true, onPick: () => change.mutate({ area: 'people', body: { do: 'revoke', invite: invite.id }, said: 'The invite no longer works.' }) },
              ]} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MailSheet({ onSent, onClose }: { onSent: () => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [failed, setFailed] = useState<{ email: string; link: string | null }[] | null>(null);
  const change = useChange<{ changeId: string | null; invites: { email: string; sent: boolean; link: string | null }[] }>();
  const copy = useCopy();
  const toast = useToast();
  const emails = [...new Set(text.split(/[\s,;]+/).map((email) => email.trim()).filter(Boolean))];
  const bad = emails.filter((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email));
  const problem = emails.length > LIMITS.emailsPerCall ? `Up to ${LIMITS.emailsPerCall} at once.` : /[\s,;]$/.test(text) && bad.length ? `“${bad[0]}” is not an email address.` : '';
  const drop = (email: string) => setText(emails.filter((one) => one !== email).join('\n'));
  const send = () => change.mutate({ area: 'people', body: { do: 'invite', emails } }, {
    onSuccess: ({ invites }) => {
      const lost = invites.filter((invite) => !invite.sent);
      if (lost.length < invites.length) toast.success(`Sent to ${people(invites.length - lost.length)}.`);
      onSent();
      if (lost.length) setFailed(lost); else onClose();
    },
  });
  if (failed) return (
    <PaperSheet title="Send these yourself" onClose={onClose}>
      <p className={paper.lead}>The mail didn’t go out. The invites are ready, so pass on the links another way. Each works once.</p>
      <ul className={styles.options}>{failed.map(({ email, link }) => <li key={email}><button type="button" disabled={!link} onClick={() => void copy(link!, 'Link copied.')}><Copy aria-hidden="true" /><span><b>{email}</b><small>Copy the link</small></span></button></li>)}</ul>
    </PaperSheet>
  );
  return (
    <PaperSheet title="Invite by email" size="medium" keep={!!text} onClose={onClose} onSubmit={() => { if (emails.length && !bad.length && !problem) send(); }} footer={<button type="submit" className={paper.main} disabled={!emails.length || bad.length > 0 || !!problem || change.isPending}>{change.isPending ? 'Sending…' : emails.length > 1 ? `Send ${emails.length} invites` : 'Send the invite'}</button>}>
      <label className={styles.field}><span>Addresses<small>One or more, on separate lines or with commas</small></span><textarea rows={4} inputMode="email" autoCapitalize="off" spellCheck={false} value={text} aria-invalid={!!problem || undefined} aria-describedby="mail-problem" onChange={(event) => setText(event.target.value)} /></label>
      {emails.length > 1 && <ul className={styles.chips}>{emails.map((email) => <li key={email} data-bad={bad.includes(email) || undefined}>{email}<button type="button" aria-label={`Leave out ${email}`} onClick={() => drop(email)}><X aria-hidden="true" /></button></li>)}</ul>}
      <p id="mail-problem" className={styles.problem} role="alert">{problem}</p>
      <p className={paper.quiet}>Each gets a link that works once, for seven days. They join as learners.</p>
    </PaperSheet>
  );
}

function Removed() {
  const page = useArea<{ people: RemovedPerson[] }>('removed');
  const change = useChange();
  if (!page.data) return <Waiting of={page} tall />;
  if (!page.data.people.length) return <Empty title="Nobody was removed" line="Whoever you remove shows up here, and you can let them back in." />;
  return <section className={styles.box}><ul className={styles.people}>{page.data.people.map((person) => <li key={person.id}><div className={styles.person}><Face person={person} /><span className={styles.who}><b>{person.name}</b><small>Removed {ago(person.at)}</small></span><button type="button" className={styles.small} disabled={change.isPending} onClick={() => change.mutate({ area: 'people', body: { do: 'allow', people: [person.id] }, said: `${person.name} may join again.` })}>Allow back</button></div></li>)}</ul></section>;
}
