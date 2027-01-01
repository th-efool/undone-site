'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown, Globe, Link2, Lock, Mail, Plus, Search, Users } from 'lucide-react';
import { Dialog } from '@/src/client/components/ui/Dialog';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { Face } from '@/src/modules/social/shared/face/Face';
import { sharedPath, type Audience, type SentInvite, type SharedOwner } from '@/src/modules/notes/shared/sharing';
import { sharingOf, useNoteSharing } from '../../../sharing/noteSharing';
import type { NoteDocument } from '../../models/notes.models';
import { pageLook } from '../../pageLook';
import { copyNoteText, sendNoteCopy } from '../../noteCopy';
import styles from './ShareDialog.module.css';

/** As many faces as fit in one row. */
const FACES = 5;

interface ShareDialogProps {
  note: NoteDocument;
  userId: string | null;
  /** When false (e.g. open note/board where Export is right next to Share), omits duplicate text export items. */
  showTextExports?: boolean;
  /** Shows the result of a choice, after the dialog has closed. */
  onMessage: (message: string) => void;
  onClose: () => void;
}

/** A page that says TXT, and two of them with lines of writing: what comes out is seen before it is read. */
function TextIcon({ copies }: { copies?: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {copies ? (
        <><path d="M16 4.5V4a1.8 1.8 0 0 0-1.8-1.8H5A1.8 1.8 0 0 0 3.2 4v11A1.8 1.8 0 0 0 5 16.8h.5" /><rect x="8.2" y="7.2" width="12.6" height="14.6" rx="2" /><path d="M11.5 11.5h6M11.5 14.5h6M11.5 17.5h3.5" /></>
      ) : (
        <><path d="M5 9.5V4a1.8 1.8 0 0 1 1.8-1.8h7.4L19 7v2.5M14 2.4V7h4.8" /><path d="M2.6 13.5h4.6M4.9 13.5v7M9.6 13.5l4.4 7M14 13.5l-4.4 7M16.6 13.5h4.6M18.9 13.5v7" strokeWidth="2" /></>
      )}
    </svg>
  );
}

/** Every way to get a note to somebody else. Under the Share button like the other menus, a bottom sheet on phones. */
export function ShareDialog({ note, userId, showTextExports = true, onMessage, onClose }: ShareDialogProps) {
  const sharing = useNoteSharing(userId);
  const [look] = useState(() => pageLook(!showTextExports));
  const choose = (action: typeof sendNoteCopy) => () => {
    // Started before closing: the share sheet and the clipboard only open from inside the tap.
    void action(note, userId).then(onMessage);
    onClose();
  };

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog} style={look} data-under={'--under-top' in look || undefined} aria-describedby={undefined}
          onOpenAutoFocus={(event) => { if (window.matchMedia?.('(pointer: coarse)').matches) event.preventDefault(); /* No keyboard over the sheet before it is read. */ }}>
          <Dialog.Title className={styles.title}>Share <span>“{note.title.trim() || 'Untitled Note'}”</span></Dialog.Title>
          {userId && !sharing.guest
            ? <Who noteId={note.id} userId={userId} onMessage={onMessage} />
            : <Link className={styles.login} href={creationSignInUrl('/notes')}>Log in to share with others</Link>}
          {showTextExports && (
            <div className={styles.choices}>
              <button type="button" onClick={choose(sendNoteCopy)}>
                <i><TextIcon /></i>
                <span>
                  Send as a text file
                  {note.contentType === 'canvas' && <small>Drawings and pictures are left out.</small>}
                </span>
              </button>
              <button type="button" onClick={choose(copyNoteText)}>
                <i><TextIcon copies /></i>
                <span>Copy the text<small>To paste anywhere</small></span>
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
  const invites = state?.invites ?? [];
  /** The last one that no email went out to: its link is handed over. */
  const [byHand, setByHand] = useState<SentInvite | null>(null);
  const people = state?.people ?? [];
  const editors = [...people, ...invites].filter(({ canEdit }) => canEdit).length;
  const problem = failed ?? problems.get(noteId);

  const share = async (who: Audience) => {
    setAsked(who);
    setFailed(null);
    try {
      const invite = await sharingOf(userId).setAudience(noteId, who);
      if (who.email) setByHand(invite && !invite.sent ? invite : null);
      if (invite?.sent) onMessage(`Invitation sent to ${invite.email}.`);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : 'That didn’t work. Try again.');
    }
    setAsked(null);
  };
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onMessage('Link copied.');
    } catch {
      onMessage(url);
    }
  };

  return (
    <div className={styles.who} aria-busy={!ready || Boolean(asked)}>
      {/* Anybody can be asked in, friend or not. */}
        <section className={styles.people} aria-label="People">
          <AddPeople friends={friends.filter(({ id }) => !people.some((person) => person.id === id))} disabled={!ready || Boolean(asked)}
            onAdd={(id) => void share({ person: { id, canEdit: editors < plan.editors } })} onInvite={(address) => void share({ email: { address, canEdit: editors < plan.editors } })} />
          {people.length + invites.length > 0 && (
            <ul aria-label="Who is in">
              {people.map((person) => (
                <li key={person.id}>
                  <Face person={person} />
                  <span>{person.name}</span>
                  <Can label={`What ${person.name} can do`} disabled={Boolean(asked)} value={person.canEdit ? 'edit' : 'view'}
                    onPick={(value) => void share({ person: { id: person.id, canEdit: value === 'remove' ? null : value === 'edit' } })}>
                    <option value="view">Can view</option>
                    <option value="edit">Can edit</option>
                    <option value="remove">Remove</option>
                  </Can>
                </li>
              ))}
              {invites.map(({ email, canEdit }) => (
                <li key={email}>
                  <i><Mail size={17} aria-hidden="true" /></i>
                  <span>{email}<small>Not opened yet</small></span>
                  <Can label={`What ${email} can do`} disabled={Boolean(asked)} value={canEdit ? 'edit' : 'view'}
                    onPick={(value) => void share({ email: { address: email, canEdit: value === 'remove' ? null : value === 'edit' } })}>
                    <option value="view">Can view</option>
                    <option value="edit">Can edit</option>
                    <option value="remove">Remove</option>
                  </Can>
                </li>
              ))}
            </ul>
          )}
          {byHand && invites.some(({ email }) => email === byHand.email) && (
            <div className={styles.hand}>
              <p>We couldn’t email {byHand.email}. Send them this link yourself, it works once.</p>
              <button type="button" className={styles.copy} onClick={() => void copy(byHand.link)}><Link2 size={17} aria-hidden="true" />Copy their link</button>
            </div>
          )}
          {editors > 0 && editors >= plan.editors && <p className={styles.quiet}>That’s everyone who can edit on your plan. More people can view.</p>}
        </section>
      {cohorts.length > 0 && (
        <section>
          <h3 id="share-cohorts">Cohorts</h3>
          <ul aria-labelledby="share-cohorts">
            {cohorts.map(({ id, title, public: anybody }) => {
              const down = state?.hidden.includes(id);
              const on = shared.includes(id);
              return (
                <li key={id}>
                  <label>
                    <i data-on={on || undefined}><Users size={17} aria-hidden="true" /></i>
                    <span>{title}{down ? <small>Taken down</small> : anybody && <small>Anyone can join and read</small>}</span>
                    <input type="checkbox" checked={on} disabled={down || Boolean(asked)}
                      onChange={(event) => void share({ cohorts: event.target.checked ? [...shared, id] : shared.filter((one) => one !== id) })} />
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section>
        <label>
          <i data-on={open || undefined}>{open ? <Globe size={17} aria-hidden="true" /> : <Lock size={17} aria-hidden="true" />}</i>
          <span>Anyone with the link<small>{open ? 'Can view, without an account' : 'Off'}</small></span>
          <input type="checkbox" role="switch" checked={open} disabled={!ready || Boolean(asked)} onChange={(event) => void share({ open: event.target.checked })} />
        </label>
        {open && state?.open && !asked && (
          <div className={styles.link}>
            <button type="button" className={styles.copy} onClick={() => void copy(`${window.location.origin}${sharedPath(state.id)}`)}><Link2 size={17} aria-hidden="true" />Copy link</button>
          </div>
        )}
      </section>
      {ready && <p className={styles.quiet}>They also see what you change later.</p>}
      {left.has(noteId) && <p className={styles.quiet}>Video and sound are left out.</p>}
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
    </div>
  );
}

/** A small chip that opens a list, as the browser or phone shows lists. */
function Can({ label, value, disabled, onPick, children }: { label: string; value: string; disabled: boolean; onPick: (value: string) => void; children: ReactNode }) {
  return (
    <span className={styles.can}>
      <select aria-label={label} disabled={disabled} value={value} onChange={(event) => onPick(event.target.value)}>{children}</select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Friends by face or name, where one press lets somebody in, and anybody else by email. */
function AddPeople({ friends, disabled, onAdd, onInvite }: { friends: readonly SharedOwner[]; disabled: boolean; onAdd: (id: string) => void; onInvite: (email: string) => void }) {
  const [words, setWords] = useState('');
  const wanted = words.trim().toLowerCase();
  const found = friends.filter(({ name, username }) => `${name} ${username ?? ''}`.toLowerCase().includes(wanted)).slice(0, FACES);
  const email = EMAIL.test(wanted);
  const add = (id: string) => { onAdd(id); setWords(''); };
  const invite = () => { onInvite(wanted); setWords(''); };
  return (
    <div className={styles.add}>
      <div className={styles.find}>
        <Search size={17} aria-hidden="true" />
        <input type="text" inputMode="email" autoCapitalize="none" spellCheck={false} aria-label="Add by name or email" placeholder={friends.length ? 'Name or email' : 'Email address'} autoComplete="off" disabled={disabled} value={words} onChange={(event) => setWords(event.target.value)}
          onKeyDown={(event) => { if (event.key !== 'Enter' || !wanted) return; if (email) invite(); else if (found[0]) add(found[0].id); }} />
      </div>
      {email ? (
        <button type="button" className={styles.invite} disabled={disabled} onClick={invite}><Mail size={17} aria-hidden="true" /><span>Invite {wanted}</span></button>
      ) : found.length ? (
        <ul aria-label="Friends" className={styles.faces}>
          {found.map((friend) => (
            <li key={friend.id}>
              <button type="button" disabled={disabled} title={friend.name} aria-label={`${friend.name}, Add`} onClick={() => add(friend.id)}>
                <span><Face person={friend} /><Plus size={12} strokeWidth={3} aria-hidden="true" /></span>
                {friend.name.split(' ')[0]}
              </button>
            </li>
          ))}
        </ul>
      ) : wanted && <p className={styles.quiet}>{friends.length ? 'No friend by that name. ' : ''}Type their whole email address to invite them.</p>}
    </div>
  );
}
