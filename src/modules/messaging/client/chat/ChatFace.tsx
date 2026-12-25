'use client';

import { NotebookPen } from 'lucide-react';
import { Face } from '@/src/modules/social/shared/face/Face';
import type { ChatPerson, ChatRow } from '../../shared/chat';
import styles from './ChatFace.module.css';

/** Two photos, one over the other: a group without a picture. */
export function Pair({ people }: { people: ChatPerson[] }) {
  return <span className={styles.pair}>{people.slice(0, 2).map((person) => <Face key={person.id} person={person} />)}</span>;
}

/** The picture of a chat, with a green dot when that person is here. `--face` sets the size, `--behind` the colour it lies on. */
export function ChatFace({ chat }: { chat: Pick<ChatRow, 'kind' | 'person' | 'image' | 'faces' | 'id'> }) {
  if (chat.person) return <span className={styles.one}><Face person={chat.person} />{chat.person.here && <i className={styles.here} />}</span>;
  if (chat.kind === 'SAVED') return <span className={styles.notes}><NotebookPen aria-hidden="true" /></span>;
  if (chat.image || chat.faces.length < 2) return <span className={styles.one}><Face person={{ id: chat.id, image: chat.image ?? chat.faces[0]?.image ?? null }} /></span>;
  return <Pair people={chat.faces} />;
}
