'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut, MessageCircle, MoreHorizontal, Pause, Play, SlidersHorizontal, UserPlus } from 'lucide-react';
import { Frame } from '@/src/client/components/ui/Frame/Frame';
import { PaperMenu } from '@/src/client/components/ui/PaperMenu';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { useToast } from '@/src/client/hooks/useToast';
import { cohortChatPath } from '@/src/modules/messaging/shared/chat';
import { managePath } from '@/src/modules/cohort/shared/manage';
import { type CohortPage, type CohortViewer } from '@/src/modules/cohort/shared/page';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { InviteButton } from './components/InviteButton';
import { JoinCohortButton } from './components/JoinCohortButton';
import { useCohortViewer } from './useCohortViewer';
import styles from './CohortFrame.module.css';

/** What stands above every tab. */
export type CohortHead = Pick<CohortPage, 'id' | 'title' | 'by' | 'pictures' | 'painted' | 'learners'>;

/** The cohort around its tabs: what it is, how far you are, and the four places in it. */
export function CohortFrame({ cohort, children }: { cohort: CohortHead; children: React.ReactNode }) {
  const { isLoggedIn, viewer, isLoading, isError } = useCohortViewer(cohort.id);
  const open = usePathname().split('/').pop();
  const { inside } = viewer ?? {};
  const visitor = !isLoading && !isError && !viewer?.enrolled;
  const lessons = Object.values(inside?.standing.lessons ?? {});
  const done = lessons.filter((lesson) => lesson.done >= lesson.total).length;
  const base = `/cohort/${encodeURIComponent(cohort.id)}`;
  const tabs = [
    { path: 'overview', name: 'Questline' },
    { path: 'events', name: 'Events', count: inside?.events },
    { path: 'archives', name: 'Archives', count: inside?.notes },
    { path: 'hall-of-fame', name: 'Hall of Fame' },
  ];

  return (
    <main className={styles.page} data-tab={open}>
      <header className={styles.top}>
        <Cover pictures={cohort.pictures} painted={cohort.painted} />
        <div className={styles.info}>
          <h1>{cohort.title}</h1>
          <p>
            {cohort.by && <>By {cohort.by.username ? <Link href={`/u/${encodeURIComponent(cohort.by.username)}`}>{cohort.by.name}</Link> : <b>{cohort.by.name}</b>}</>}
            {cohort.learners > 1 && <span>{cohort.learners.toLocaleString('en')} people</span>}
          </p>
        </div>
        {lessons.length > 0 && <div className={styles.progress}><span aria-hidden="true"><i style={{ width: `${(done / lessons.length) * 100}%` }} /></span>{done} of {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'}</div>}
        <div className={styles.acts}>
          {visitor && <JoinCohortButton cohortId={cohort.id} isLoggedIn={isLoggedIn} className={styles.join} label="Join" />}
          {inside?.chat && <Link className={styles.button} href={cohortChatPath(cohort.id)}><MessageCircle aria-hidden="true" />Chat</Link>}
          {inside && <InviteButton cohortId={cohort.id} title={cohort.title} isLoggedIn={!inside.guest} className={styles.button}><UserPlus aria-hidden="true" />Invite</InviteButton>}
          {inside && !inside.guest && (viewer!.isCreator || viewer!.role === 'CREATOR' || viewer!.role === 'MODERATOR') && <Link className={styles.button} href={managePath(cohort.id)}><SlidersHorizontal aria-hidden="true" />Manage</Link>}
          {viewer?.enrolled && inside && !inside.guest && <More cohortId={cohort.id} viewer={viewer} />}
        </div>
      </header>
      {/* Everything but the questline belongs to the people in it. */}
      {viewer?.enrolled && (
        <nav className={styles.tabs} aria-label="Cohort">
          {tabs.map(({ path, name, count }) => <Link key={path} href={`${base}/${path}`} replace scroll={false} aria-current={open === path ? 'page' : undefined}>{name}{count ? <span>{count}</span> : null}</Link>)}
        </nav>
      )}
      {children}
    </main>
  );
}

/** What the creator or a video brought, whole, in the wide frame. When none of it is good enough, one of our own tall paintings. */
function Cover({ pictures, painted }: { pictures: string[]; painted: string }) {
  const [empty, setEmpty] = useState(pictures.length === 0);
  // eslint-disable-next-line @next/next/no-img-element -- our own painted picture, already small
  if (empty) return <img className={styles.painted} src={painted} alt="" width={96} height={120} />;
  return <div className={styles.cover}><Frame sources={pictures} onEmpty={() => setEmpty(true)} eager /></div>;
}

function More({ cohortId, viewer }: { cohortId: string; viewer: CohortViewer }) {
  const [at, setAt] = useState<HTMLElement | null>(null);
  const [leaving, setLeaving] = useState(false);
  const client = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const refresh = () => client.invalidateQueries({ queryKey: ['cohort-viewer', cohortId] });
  const failed = () => toast.error('That didn’t work. Try again.');
  const send = async (path: string, init: RequestInit) => {
    const response = await fetch(apiUrl(path), { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...init });
    if (!response.ok) throw new Error();
  };
  const pause = useMutation({
    mutationFn: (operation: 'pause' | 'resume') => send('/api/user/cohort-config', { method: 'PUT', body: JSON.stringify({ operation, cohortId }) }),
    onSuccess: async (_, operation) => { await refresh(); toast.success(operation === 'pause' ? 'Out of your feed until you bring it back.' : 'Back in your feed.'); },
    onError: failed,
  });
  const leave = useMutation({
    mutationFn: () => send(`/api/cohort/${encodeURIComponent(cohortId)}/join`, { method: 'DELETE' }),
    onSuccess: async () => { setLeaving(false); await refresh(); router.replace(`/cohort/${encodeURIComponent(cohortId)}/overview`); router.refresh(); },
    onError: failed,
  });
  const paused = viewer.inside!.paused;
  const items = [
    { label: paused ? 'Bring back to my feed' : 'Pause in my feed', icon: paused ? Play : Pause, disabled: pause.isPending, onPick: () => pause.mutate(paused ? 'resume' : 'pause') },
    !viewer.isCreator && { label: 'Leave', icon: LogOut, danger: true, onPick: () => setLeaving(true) },
  ];
  return (
    <>
      <button type="button" className={styles.more} aria-label="More" aria-haspopup="menu" onClick={(event) => setAt(event.currentTarget)}><MoreHorizontal aria-hidden="true" /></button>
      {at && <PaperMenu at={at} label="Cohort" items={items} onClose={() => setAt(null)} />}
      {leaving && (
        <PaperSheet title="Leave this cohort?" size="medium" onClose={() => setLeaving(false)}
          footer={<><button type="button" className={paper.soft} onClick={() => setLeaving(false)}>Stay</button><button type="button" className={paper.danger} disabled={leave.isPending} onClick={() => leave.mutate()}>Leave</button></>}>
          <p className={paper.lead}>What you finished is still there if you come back.</p>
        </PaperSheet>
      )}
    </>
  );
}
