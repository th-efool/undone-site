'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CalendarDays, ChevronDown, ChevronLeft, ChevronsUpDown, House, History as Clock, PencilLine, Settings2, Sparkles, UsersRound, type LucideIcon } from 'lucide-react';
import { PaperMenu } from '@/src/client/components/ui/PaperMenu';
import { managePath, STATUS_NAMES, type CohortLine, type ManageHead } from '@/src/modules/cohort/shared/manage';
import { AiMark, Cover } from './parts';
import { ask, HeadProvider } from './useManage';
import styles from './Manage.module.css';

type Place = Parameters<typeof managePath>[1];
export const PLACES: { path: Place; name: string; line: string; Icon: LucideIcon | typeof AiMark }[] = [
  { path: '', name: 'Overview', line: '', Icon: House },
  { path: 'lessons', name: 'Lessons', line: 'Order, titles, new ones', Icon: BookOpen },
  { path: 'details', name: 'Details', line: 'Title, cover, description', Icon: PencilLine },
  { path: 'feed', name: 'Feed', line: 'How each piece is scored', Icon: Sparkles },
  { path: 'people', name: 'People', line: 'Learners, team, invites', Icon: UsersRound },
  { path: 'together', name: 'Together', line: 'Events, chat, shared notes', Icon: CalendarDays },
  { path: 'ai', name: 'Your AI', line: 'Let it do the long work', Icon: AiMark },
  { path: 'history', name: 'History', line: 'Who changed what', Icon: Clock },
  { path: 'settings', name: 'Settings', line: 'Who can join, offline, archive', Icon: Settings2 },
];

export const useMine = (initial?: CohortLine[]) => useQuery({ queryKey: ['manage', 'mine'], queryFn: () => ask<{ cohorts: CohortLine[] }>('/api/cohort/manage'), staleTime: 30_000, ...(initial && { initialData: { cohorts: initial } }) });

/** Around every management page: which cohort, and the places in it. On phones the overview is the way in and every page has a way back. */
export function ManageFrame({ head, children }: { head: ManageHead; children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const last = path.split('/').pop() ?? '';
  const open: Place = PLACES.some((place) => place.path && place.path === last) ? last as Place : '';
  const [at, setAt] = useState<HTMLElement | null>(null);
  const [going, setGoing] = useState<HTMLElement | null>(null);
  const mine = useMine().data?.cohorts;
  // Title, cover and status come fresh from the list, so a change shows here at once.
  const fresh = mine?.find((cohort) => cohort.id === head.id);
  const now: ManageHead = fresh ? { ...head, title: fresh.title, pictures: fresh.pictures, painted: fresh.painted, role: fresh.role, status: fresh.status } : head;
  // The one thing the list says is waiting, marked at the page it waits on.
  const waits = fresh?.waitingTo?.split('/').pop();
  const others = mine?.filter((cohort) => cohort.id !== head.id) ?? [];
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  // Nobody stays on a page they no longer run.
  useEffect(() => { if (mine && !mine.some((cohort) => cohort.id === head.id) && mine.length < 200) router.replace('/cohort/manage'); }, [mine, head.id, router]);

  return (
    <HeadProvider value={now}>
      <div className={styles.page} data-place={open || 'overview'}>
        <aside className={styles.side}>
          <Link className={styles.back} href="/cohort/manage"><ChevronLeft aria-hidden="true" />Cohorts you run</Link>
          {others.length
            ? <button type="button" className={styles.which} aria-haspopup="menu" aria-label={`${now.title}. Go to another cohort`} onClick={(event) => setAt(event.currentTarget)}><Which head={now} /><ChevronsUpDown aria-hidden="true" /></button>
            : <div className={styles.which}><Which head={now} /></div>}
          {at && <PaperMenu at={at} label="Go to another cohort" onClose={() => setAt(null)} items={others.slice(0, 12).map((cohort) => ({ label: cohort.title, onPick: () => router.push(managePath(cohort.id, open)) }))} />}
          <nav className={styles.places} aria-label="Manage this cohort">
            {PLACES.map(({ path: place, name, Icon }) => <Link key={place} href={managePath(head.id, place)} aria-current={open === place ? 'page' : undefined} data-gap={place === 'people' || place === 'ai' || undefined}><Icon aria-hidden="true" />{name}{waits === place && place && <i role="img" aria-label="Something waits here" />}</Link>)}
          </nav>
        </aside>
        <header className={styles.bar}>
          <Link href={open ? managePath(head.id) : '/cohort/manage'} aria-label={open ? `Back to ${now.title}` : 'Back to the cohorts you run'}><ChevronLeft aria-hidden="true" /></Link>
          {open
            ? <button type="button" aria-haspopup="menu" aria-label={`${PLACES.find((place) => place.path === open)!.name}. Go to another page of ${now.title}`} onClick={(event) => setGoing(event.currentTarget)}><span><b>{PLACES.find((place) => place.path === open)!.name}</b><small>{now.title}</small></span><ChevronDown aria-hidden="true" /></button>
            : <span>Cohorts you run</span>}
          {going && <PaperMenu at={going} label={now.title} onClose={() => setGoing(null)} items={PLACES.map(({ path: place, name, Icon }) => ({ label: name, icon: Icon, note: place === open ? 'Here' : waits === place && place ? 'Waits for you' : undefined, onPick: () => router.push(managePath(head.id, place)) }))} />}
        </header>
        <main className={styles.main}>{children}</main>
      </div>
    </HeadProvider>
  );
}

function Which({ head }: { head: ManageHead }) {
  return <><Cover pictures={head.pictures} painted={head.painted} /><span><b>{head.title}</b><small className={styles.status} data-status={head.status}>{STATUS_NAMES[head.status]}</small></span></>;
}
