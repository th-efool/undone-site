'use client';

import { useEffect, useState } from 'react';
import type { ChatRow, Place } from '../../../shared/chat';
import { chatStore, useChats } from '../store';
import { mayIn } from '../menus/items';
import { Choices, PLACE_NAMES, Popup, Walls, useTask, wallpaper } from './parts';
import styles from './popups.module.css';

const FOR = [{ value: 'me', label: 'Only for me' }, { value: 'all', label: 'For everybody' }] as const;

const ANSWERS: Record<Place, string> = { canal: 'by the canal, apparently', beach: 'the beach! finally', mountains: 'somewhere very high up', night: 'in town. it’s late', meadow: 'in a field. don’t ask' };

/** Where the chat takes place, with a look at it before it changes. */
export function PlaceSheet({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const task = useTask();
  const details = useChats((state) => state.details[chat.id]);
  const [place, setPlace] = useState(chat.place);
  const [who, setWho] = useState<'me' | 'all'>('me');
  useEffect(() => { void chatStore.loadDetails(chat.id); }, [chat.id]);
  const forAll = chat.kind === 'GROUP' && mayIn(details, 'change');
  const save = async () => {
    if (who === 'all') { await chatStore.group(chat.id, { action: 'change', place }); await chatStore.mine(chat.id, { place: null }); } else await chatStore.mine(chat.id, { place });
    onClose();
  };
  return (
    <Popup title="Wallpaper" main="Use this one" cancel="Cancel" task={task} onMain={save} onClose={onClose}>
      <div className={styles.look} data-place={place} style={{ backgroundImage: `url(${wallpaper(place)})` }} role="img" aria-label={PLACE_NAMES[place]}>
        <span>{chat.kind === 'SAVED' ? 'a thought for later' : 'where are we?'}</span>
        <span data-mine>{ANSWERS[place]}</span>
      </div>
      <Walls value={place} onChange={setPlace} />
      {forAll && <Choices label="Who sees it" options={FOR} value={who} onChange={setWho} />}
    </Popup>
  );
}
