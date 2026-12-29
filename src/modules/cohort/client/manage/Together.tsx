'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import { cohortChatPath } from '@/src/modules/messaging/shared/chat';
import { Archives } from '@/src/modules/notes/shared/archives/Archives';
import { Events } from '@/src/modules/studyroom/shared/events';
import { HallOfFame } from '../cohort/HallOfFame';
import type { SettingsPage } from '@/src/modules/cohort/shared/manage';
import { Pick, Top } from './parts';
import { useArea, useChange, useHead } from './useManage';
import styles from './Manage.module.css';

type Tab = 'events' | 'notes' | 'hall' | 'chat';
const TABS: { key: Tab; name: string }[] = [{ key: 'events', name: 'Events' }, { key: 'chat', name: 'Group chat' }, { key: 'notes', name: 'Shared notes' }, { key: 'hall', name: 'Hall of Fame' }];
/** What people do with each other here: the same places members see, with what a helper may do in them. */
export function Together() {
  const { id } = useHead();
  const [tab, setTab] = useState<Tab>('events');
  return (
    <>
      <Top title="Together" />
      <Pick label="Show" on={tab} onPick={setTab} all={TABS} />
      {tab === 'events' && <Events cohortId={id} guest={false} />}
      {tab === 'notes' && <Archives cohortId={id} guest={false} runs />}
      {tab === 'hall' && <HallOfFame cohortId={id} guest={false} />}
      {tab === 'chat' && <Chat />}
    </>
  );
}

function Chat() {
  const { id, may } = useHead();
  const chat = useArea<SettingsPage>('settings').data?.chat;
  const change = useChange();
  return (
    <section className={styles.box}>
      {may('edit') ? <PaperToggle label="Group chat" line={chat ? 'Everybody in the cohort can read and write' : 'Off. Older messages are kept until you turn it on again'} on={!!chat} disabled={chat === undefined || chat === null || change.isPending} onChange={(on) => change.mutate({ area: 'settings', body: { do: 'chat', on }, said: on ? 'The chat is on.' : 'The chat is off.' })} /> : <p>{chat ? 'The group chat is on.' : 'The group chat is off.'}</p>}
      {chat && <Link className={styles.button} data-quiet href={cohortChatPath(id)}><MessageCircle aria-hidden="true" />Open the chat</Link>}
    </section>
  );
}
