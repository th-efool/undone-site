'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Globe, HandHelping, Lock, Power, Ticket, Trash2, type LucideIcon } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { useToast } from '@/src/client/hooks/useToast';
import { Face } from '@/src/modules/social/shared/face/Face';
import { DOORS, type Door, type SettingsPage } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { Sure, Top, Waiting } from './parts';
import { areaPath, ask, useArea, useChange, useHead } from './useManage';
import styles from './Manage.module.css';

const DOOR: Record<Door, { Icon: LucideIcon; line: string }> = {
  everybody: { Icon: Globe, line: 'Listed in Explore and in search engines' }, invited: { Icon: Ticket, line: 'By link or email. Nobody else can see it' }, nobody: { Icon: Lock, line: 'Every link and invite stops working. Whoever is in stays in' },
};
type Asking = 'offline' | 'archive' | 'delete' | 'give' | null;

export function Settings() {
  const { id, may } = useHead();
  const router = useRouter();
  const client = useQueryClient();
  const toast = useToast();
  const page = useArea<SettingsPage>('settings');
  const change = useChange();
  const [asking, setAsking] = useState<Asking>(null);
  const [leaving, setLeaving] = useState(false);
  if (!page.data) return <><Top title="Settings" /><Waiting of={page} tall /></>;
  const { door, status, counts, heirs, offer, title } = page.data;
  const send = (body: Record<string, unknown>, said: string) => change.mutate({ area: 'settings', body, said }, { onSuccess: () => setAsking(null) });
  const remove = async (typed: string) => {
    setLeaving(true);
    try { await ask(areaPath(id, 'settings'), { do: 'delete', title: typed }); toast.success(`“${title}” is deleted.`); router.replace('/cohort/manage'); client.removeQueries({ queryKey: ['manage', id] }); void client.invalidateQueries({ queryKey: ['manage', 'mine'] }); } catch (error) { toast.error((error as Error).message, 8000); setLeaving(false); }
  };
  const archived = status === 'archived';
  const crowd = counts.learners === 1 ? 'The one person in it' : `All ${counts.learners.toLocaleString('en')} people in it`;
  if (!may('run')) return <><Top title="Settings" line="Only the owner and co-managers decide these." /><section className={styles.box}><Line Icon={DOOR[door].Icon} name="Who can join" line={DOORS[door]} /></section></>;
  return (
    <>
      <Top title="Settings" />
      {!archived && (
        <section className={styles.box}>
          <h2 id="door">Who can join</h2>
          <div className={styles.doors} role="radiogroup" aria-labelledby="door">
            {(Object.keys(DOORS) as Door[]).map((one) => { const { Icon, line } = DOOR[one]; return <label key={one}><Icon aria-hidden="true" /><span><b>{DOORS[one]}</b><small>{line}</small></span><input type="radio" name="door" checked={door === one} disabled={change.isPending} onChange={() => send({ do: 'door', door: one }, one === 'everybody' ? 'Open to everybody.' : one === 'invited' ? 'By invite only.' : 'Nobody new can come in.')} /></label>; })}
          </div>
        </section>
      )}
      <section className={styles.box}>
        {!archived && (status === 'offline'
          ? <Line Icon={Power} name="Offline" line="Nobody can open it. Everybody’s progress waits for them."><button type="button" className={paper.main} disabled={change.isPending} onClick={() => send({ do: 'online', on: true }, 'Back online.')}>Put online</button></Line>
          : <Line Icon={Power} name="Take it offline" line="Nobody can open it until you put it back. Progress is kept."><button type="button" className={paper.soft} onClick={() => setAsking('offline')}>Take offline</button></Line>)}
        {may('own') && <Line Icon={HandHelping} name="Hand it over" line={offer ? `Waiting for ${offer.to} to say yes.` : heirs.length ? 'To a co-manager, who has to say yes. You stay as a co-manager.' : 'Only to a co-manager. Make somebody one under People first.'}>
          {offer ? <button type="button" className={paper.soft} disabled={change.isPending} onClick={() => change.mutate({ area: 'requests', body: { request: offer.id, yes: false }, said: 'The offer is taken back.' })}>Take back</button> : heirs.length > 0 && <button type="button" className={paper.soft} onClick={() => setAsking('give')}>Hand over</button>}
        </Line>}
        {may('own') && (archived
          ? <Line Icon={ArchiveRestore} name="Archived" line="Offline, and out of your way."><button type="button" className={paper.main} disabled={change.isPending} onClick={() => send({ do: 'archive', on: false }, 'Taken out of the archive.')}>Bring it back</button></Line>
          : <Line Icon={Archive} name="Archive" line="Offline, and out of your way. You can bring it back."><button type="button" className={paper.soft} onClick={() => setAsking('archive')}>Archive</button></Line>)}
        {may('own') && archived && <Line Icon={Trash2} danger name="Delete for good" line="Lessons, progress, the group chat and its messages. This can’t be taken back."><button type="button" className={paper.danger} onClick={() => setAsking('delete')}>Delete</button></Line>}
      </section>
      {asking === 'offline' && <Sure title="Take it offline?" yes="Take offline" busy={change.isPending} onClose={() => setAsking(null)} onYes={() => send({ do: 'online', on: false }, 'Offline. Only your team sees it.')}><p className={paper.lead}>{crowd} can’t open it until you put it back online. Nobody loses their progress.</p></Sure>}
      {asking === 'archive' && <Sure title="Archive this cohort?" yes="Archive" busy={change.isPending} onClose={() => setAsking(null)} onYes={() => send({ do: 'archive', on: true }, 'Archived.')}><p className={paper.lead}>It goes offline and moves to the bottom of your list. {crowd} can’t open it. You can bring it back any time.</p></Sure>}
      {asking === 'delete' && <Sure title="Delete for good?" yes="Delete for good" danger typed={title} busy={leaving} onClose={() => setAsking(null)} onYes={(typed) => void remove(typed)}><p className={paper.lead}>{plural(counts.lessons, 'lesson')}, the group chat{counts.events > 0 && `, ${plural(counts.events, 'event')}`} and everybody’s place in it are gone. Nobody can bring them back, not even us.</p></Sure>}
      {asking === 'give' && (
        <PaperSheet title="Hand it over to" size="medium" onClose={() => setAsking(null)}>
          <ul className={styles.options}>{heirs.map((heir) => <li key={heir.id}><button type="button" disabled={change.isPending} onClick={() => send({ do: 'offer', person: heir.id }, `${heir.name} is asked. Nothing changes until they say yes.`)}><Face person={heir} /><span><b>{heir.name}</b><small>Would run everything. You stay as a co-manager</small></span></button></li>)}</ul>
        </PaperSheet>
      )}
    </>
  );
}

const Line = ({ Icon, name, line, danger, children }: { Icon: LucideIcon; name: string; line: string; danger?: boolean; children?: React.ReactNode }) => <div className={styles.line} data-danger={danger || undefined}><Icon aria-hidden="true" /><span><b>{name}</b><small>{line}</small></span>{children}</div>;
