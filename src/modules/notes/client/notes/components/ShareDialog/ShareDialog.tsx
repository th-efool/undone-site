'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ClipboardCopy, FileText } from 'lucide-react';
import { Dialog } from '@/src/client/components/ui/Dialog';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { Face } from '@/src/modules/social/shared/face/Face';
import { sharedPath, type Audience, type SharedOwner } from '@/src/modules/notes/shared/sharing';
import { sharingOf, useNoteSharing } from '../../../sharing/noteSharing';
import type { NoteDocument } from '../../models/notes.models';
import { copyNoteText, sendNoteCopy } from '../../noteCopy';
import styles from './ShareDialog.module.css';

interface ShareDialogProps {
  note: NoteDocument;
  userId: string | null;
  /** When false (e.g. open note/board where Export is right next to Share), omits duplicate text export items. */
  showTextExports?: boolean;
  /** Shows the result of a choice, after the dialog has closed. */
  onMessage: (message: string) => void;
  onClose: () => void;
}

/** Every way to get a note to somebody else. A bottom sheet on phones. */
export function ShareDialog({ note, userId, showTextExports = true, onMessage, onClose }: ShareDialogProps) {
  const sharing = useNoteSharing(userId);
  const choose = (action: typeof sendNoteCopy) => () => {
    // Started before closing: the share sheet and the clipboard only open from inside the tap.
    void action(note, userId).then(onMessage);
    onClose();
  };

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
          <Dialog.Title className={styles.title}>Share “{note.title.trim() || 'Untitled Note'}”</Dialog.Title>
          {userId && !sharing.guest
            ? <Who noteId={note.id} userId={userId} onMessage={onMessage} />
            : <Link className={styles.login} href={creationSignInUrl('/notes')}>Log in to share with others</Link>}
          {showTextExports && (
            <div className={styles.choices}>
              <button type="button" onClick={choose(sendNoteCopy)}>
                <FileText size={20} aria-hidden="true" />
                <span>
                  Send as a text file
                  {note.contentType === 'canvas' && <small>Drawings and pictures are left out.</small>}
                </span>
              </button>
              <button type="button" onClick={choose(copyNoteText)}>
                <ClipboardCopy size={20} aria-hidden="true" />
                <span>Copy as text</span>
              </button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Every switch counts at once. */
function Who({ noteId, userId, onMessage }: { noteId: string; userId: string; onMessage: (message: string) => void }) {
  const { ready, notes, cohorts, friends, plan, problems, left } = useNoteSharing(userId);
  /** What was just asked for, shown until it is so. */
  const [asked, setAsked] = useState<Audience | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const state = notes.get(noteId);
  const shared = asked?.cohorts ?? state?.cohorts ?? [];
  const open = asked?.open ?? state?.open ?? false;
  const linkEdit = asked?.linkEdit ?? state?.linkEdit ?? false;
  const people = state?.people ?? [];
  const editors = people.filter((person) => person.canEdit).length;
  const problem = failed ?? problems.get(noteId);

  const share = async (who: Audience) => {
    setAsked(who);
    setFailed(null);
    try {
      await sharingOf(userId).setAudience(noteId, who);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : 'That didn’t work. Try again.');
    }
    setAsked(null);
  };
  const copy = async (id: string) => {
    const url = `${window.location.origin}${sharedPath(id)}`;
    try {
      await navigator.clipboard.writeText(url);
      onMessage('Link copied.');
    } catch {
      onMessage(url);
    }
  };

  return (
    <div className={styles.who} aria-busy={!ready || Boolean(asked)}>
      {(friends.length > 0 || people.length > 0) && (
        <section className={styles.people}>
          <h3 id="share-people">People</h3>
          {people.length > 0 && (
            <ul aria-labelledby="share-people">
              {people.map((person) => (
                <li key={person.id}>
                  <Face person={person} />
                  <span>{person.name}</span>
                  <select aria-label={`What ${person.name} can do`} disabled={Boolean(asked)} value={person.canEdit ? 'edit' : 'view'}
                    onChange={(event) => void share({ person: { id: person.id, canEdit: event.target.value === 'remove' ? null : event.target.value === 'edit' } })}>
                    <option value="view">Can view</option>
                    <option value="edit">Can edit</option>
                    <option value="remove">Remove</option>
                  </select>
                </li>
              ))}
            </ul>
          )}
          <AddFriend friends={friends.filter(({ id }) => !people.some((person) => person.id === id))} disabled={!ready || Boolean(asked)}
            onAdd={(id) => void share({ person: { id, canEdit: editors < plan.editors } })} />
          {editors > 0 && editors >= plan.editors && <p className={styles.quiet}>That’s everyone who can edit on your plan. More people can view.</p>}
        </section>
      )}
      {cohorts.length > 0 && (
        <>
          <h3 id="share-cohorts">Share with a cohort</h3>
          <ul aria-labelledby="share-cohorts">
            {cohorts.map(({ id, title, public: anybody }) => {
              const down = state?.hidden.includes(id);
              return (
                <li key={id}>
                  <label>
                    <input type="checkbox" checked={shared.includes(id)} disabled={down || Boolean(asked)}
                      onChange={(event) => void share({ cohorts: event.target.checked ? [...shared, id] : shared.filter((one) => one !== id) })} />
                    <span>{title}</span>
                    {down ? <small>Taken down</small> : anybody && <small>Anyone can join and read</small>}
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div className={styles.link}>
        <label>
          <input type="checkbox" role="switch" checked={open} disabled={!ready || Boolean(asked)} onChange={(event) => void share({ open: event.target.checked })} />
          <span>Anyone with the link</span>
        </label>
        {open && (
          <select aria-label="What anyone with the link can do" disabled={!ready || Boolean(asked)} value={linkEdit ? 'edit' : 'view'} onChange={(event) => void share({ linkEdit: event.target.value === 'edit' })}>
            <option value="view">Can view</option>
            <option value="edit">{plan.linkEdit ? 'Can edit' : 'Can edit (Pro)'}</option>
          </select>
        )}
        {state?.open && !asked && <button type="button" className={styles.copy} onClick={() => void copy(state.id)}>Copy link</button>}
      </div>
      {ready && <p className={styles.quiet}>They also see what you change later.</p>}
      {left.has(noteId) && <p className={styles.quiet}>Video and sound are left out.</p>}
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
    </div>
  );
}

/** Friends by name. The first few show as soon as it is pressed. */
function AddFriend({ friends, disabled, onAdd }: { friends: readonly SharedOwner[]; disabled: boolean; onAdd: (id: string) => void }) {
  const [words, setWords] = useState<string | null>(null);
  if (!friends.length) return null;
  const wanted = (words ?? '').trim().toLowerCase();
  const found = words === null ? [] : friends.filter(({ name, username }) => `${name} ${username ?? ''}`.toLowerCase().includes(wanted)).slice(0, 5);
  return (
    <div className={styles.add}>
      <input type="text" aria-label="Add a friend" placeholder="Add a friend" autoComplete="off" disabled={disabled} value={words ?? ''} onFocus={() => setWords((before) => before ?? '')} onChange={(event) => setWords(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter' && wanted && found[0]) { onAdd(found[0].id); setWords(null); } }} />
      {words !== null && (found.length ? (
        <ul aria-label="Friends">
          {found.map((friend) => (
            <li key={friend.id}><button type="button" disabled={disabled} onClick={() => { onAdd(friend.id); setWords(null); }}><Face person={friend} /><span>{friend.name}</span><small>Add</small></button></li>
          ))}
        </ul>
      ) : <p className={styles.quiet}>No friend by that name. Send them the link instead.</p>)}
    </div>
  );
}
