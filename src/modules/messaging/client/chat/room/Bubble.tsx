'use client';

import { memo, useContext, useState } from 'react';
import Link from 'next/link';
import { Check, CheckCheck, CircleAlert, Clock, Ellipsis, FileText, Forward, Link2, Reply } from 'lucide-react';
import { SocialCardView } from '@/src/modules/social/shared/cards-ui/SocialCardView';
import { pageOf } from '@/src/modules/social/shared/people-ui/api';
import { useChats, type Shown } from '../store';
import { onlyEmoji, parse } from '../text/format';
import { Text } from '../text/Text';
import { clock, colourOf, dayAndClock, isPicture, messageInShort, size } from '../words';
import { PickedContext, useRoomActs } from './acts';
import { Album } from './Album';
import { Poll } from './Poll';
import { keyOf } from './runs';
import { Voice } from './Voice';
import styles from './Bubble.module.css';

function PickMark({ id }: { id: string }) {
  const picked = useContext(PickedContext);
  return picked && <i className={styles.pick} data-on={picked.has(id) || undefined}><Check aria-hidden="true" /></i>;
}

function Time({ message, alone }: { message: Shown; alone: boolean }) {
  return (
    <time className={styles.time} dateTime={message.at} title={dayAndClock(message.at)}>
      {message.editedAt && !message.gone && 'edited '}{clock(message.at)}
      {message.mine && !alone && !message.gone && (message.state === 'failed' ? <CircleAlert aria-label="Not sent" /> : message.state ? <Clock aria-label="Sending" /> : message.read ? <CheckCheck aria-label="Read" /> : <Check aria-label="Sent" />)}
    </time>
  );
}

function Reactions({ message, me }: { message: Shown; me?: string }) {
  const acts = useRoomActs();
  // Only what comes while I look pops up.
  const [old] = useState(() => new Set(message.reactions.map(({ emoji }) => emoji)));
  return (
    <div className={styles.reactions}>
      {message.reactions.map(({ emoji, count, mine, who }) => (
        <button key={emoji} type="button" data-new={!old.has(emoji) || undefined} aria-pressed={mine} title={who.map(({ id, name }) => (id === me ? 'You' : name)).join(', ')} aria-label={`${emoji}, ${count}`} onClick={() => acts.react(message, emoji, !mine)} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); acts.who(message); }}>{emoji}{count > 1 && <b>{count}</b>}</button>
      ))}
    </div>
  );
}

function Card({ message, meId }: { message: Shown; meId: string }) {
  const friend = useChats(({ chats }) => chats[message.chatId]?.person?.name);
  return <SocialCardView card={message.card} mine={message.mine} author={message.author} friend={friend} meId={meId} chatId={message.chatId} messageId={message.id} />;
}

function parseLink(href: string): { host: string; path: string } | null {
  try {
    const parsed = new URL(href);
    return { host: parsed.hostname.replace(/^www\./, ''), path: `${parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}` };
  } catch {
    return null;
  }
}

function LinkCard({ text }: { text: string }) {
  const first = parse(text).find((part) => typeof part === 'object' && part.type === 'link');
  const info = first && typeof first === 'object' && first.type === 'link' ? parseLink(first.href) : null;
  if (!first || typeof first !== 'object' || first.type !== 'link' || !info) return null;
  return (
    <a className={styles.linkCard} href={first.href} target="_blank" rel="noopener noreferrer nofollow">
      <i><Link2 aria-hidden="true" /></i>
      <span><b>{info.host}</b>{info.path && <small>{info.path}</small>}</span>
    </a>
  );
}

export interface BubbleProps { message: Shown; first: boolean; last: boolean; /** Groups show who says it. */ named: boolean; /** My notes: nobody else reads them. */ alone: boolean; me: { id: string; username: string | null } | null }

export const Bubble = memo(function Bubble({ message, first, last, named, alone, me }: BubbleProps) {
  const acts = useRoomActs();
  const [isNew] = useState(() => message.state === 'sending' || Date.now() - Date.parse(message.at) < 4000);
  const { author, mine, files, voice, poll, replyTo, forwardedFrom, gone, state, text } = message;
  const pictures = files.filter(isPicture);
  const papers = files.filter((file) => !isPicture(file));
  const card = message.kind === 'CARD' && !gone;
  const bare = !card && !gone && !files.length && !voice && !poll && !replyTo && !forwardedFrom && onlyEmoji(text) > 0;
  const onlyPicture = !gone && pictures.length > 0 && !papers.length && !text && !replyTo && !forwardedFrom;
  const look = card ? 'card' : bare ? 'bare' : onlyPicture ? 'picture' : pictures.length && !gone ? 'mixed' : voice || poll ? 'wide' : undefined;

  return (
    <div
      className={styles.line} data-key={keyOf(message)} data-seq={message.seq} data-mine={mine || undefined} data-first={first || undefined} data-last={last || undefined} data-new={isNew || undefined}
      role="article" tabIndex={-1} aria-label={`${mine ? 'You' : author.name}, ${clock(message.at)}`}
    >
      <PickMark id={message.id} />
      <span className={styles.arrow} aria-hidden="true"><Reply /></span>
      <div className={styles.hold} data-hold>
        <div className={styles.bubble} data-look={look} data-gone={gone || undefined}>
          {named && first && !mine && !card && <Link href={pageOf(author)} className={styles.from} style={{ color: colourOf(author) }}>{author.name}</Link>}
          {gone ? <em className={styles.gone}>Message deleted</em> : (
            <>
              {forwardedFrom && <span className={styles.forwarded}><Forward aria-hidden="true" />From {forwardedFrom.id === me?.id ? 'you' : forwardedFrom.name}</span>}
              {replyTo && (
                <button type="button" className={styles.quote} onClick={() => acts.jump(replyTo.seq, message.seq)} style={{ '--who': replyTo.author.id === me?.id ? undefined : named ? colourOf(replyTo.author) : undefined } as React.CSSProperties}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- behind a sign-in */}
                  {replyTo.image && !replyTo.gone && <img src={replyTo.image} alt="" loading="lazy" />}
                  <span><b>{replyTo.author.id === me?.id ? 'You' : replyTo.author.name}</b><span>{replyTo.gone ? 'Message deleted' : messageInShort({ ...message, ...replyTo, service: null, files: [], poll: null, text: replyTo.text || (replyTo.image ? 'Photo' : '') })}</span></span>
                </button>
              )}
              {pictures.length > 0 && <Album files={pictures} progress={state === 'sending' ? message.progress : undefined} onView={(fileId) => acts.view(message, fileId)} />}
              {papers.map((file) => (
                <a key={file.id} className={styles.file} href={state ? undefined : file.url} download={file.name}>
                  <i><FileText aria-hidden="true" /></i><span><b>{file.name}</b><small>{state === 'sending' && message.progress !== undefined ? `${Math.round(message.progress * 100)}% of ${size(file.bytes)}` : size(file.bytes)}</small></span>
                </a>
              ))}
              {voice && <Voice {...voice} />}
              {poll && <Poll poll={poll} onVote={state || !me ? undefined : (options) => acts.vote(message, options)} />}
              {card && me && <Card message={message} meId={me.id} />}
              {!card && text && !poll && <Text text={text} mentions={message.mentions} me={me?.username} />}
              {!card && !gone && !poll && text && <LinkCard text={text} />}
            </>
          )}
          <Time message={message} alone={alone} />
        </div>
        {!state && !gone && (
          <span className={styles.tools} data-tools>
            {me && ['❤️', '👍', '🔥'].map((emoji) => (
              <button key={emoji} type="button" tabIndex={-1} aria-label={`React with ${emoji}`} title={`React ${emoji}`} onClick={() => acts.react(message, emoji, !message.reactions.some((r) => r.emoji === emoji && r.mine))}>{emoji}</button>
            ))}
            <button type="button" tabIndex={-1} aria-label="Reply" title="Reply" onClick={() => acts.reply(message)}><Reply aria-hidden="true" /></button>
            <button type="button" tabIndex={-1} aria-label="More" title="More" onClick={(event) => acts.menu(message, event.currentTarget)}><Ellipsis aria-hidden="true" /></button>
          </span>
        )}
      </div>
      <Reactions message={message} me={me?.id} />
      {state === 'failed' && <p className={styles.failed} role="alert">{message.why} <button type="button" onClick={() => acts.retry(message)}>Try again</button><button type="button" onClick={() => acts.drop(message)}>Delete</button></p>}
    </div>
  );
});
