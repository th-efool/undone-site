'use client';

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ArrowUp, BellOff, Bold, ChartColumn, Check, Clock, Code, EyeOff, File as FileIcon, Image as ImageIcon, Italic, Mic, Paperclip, Pencil, Reply, Smile, Strikethrough, X } from 'lucide-react';
import { buzz } from '@/src/client/feel/still';
import { pullOff } from '@/src/client/feel/pullOff';
import { PaperMenu, type MenuItem, type MenuSpot } from '@/src/client/components/ui/PaperMenu';
import { useToast } from '@/src/client/hooks/useToast';
import { socialAttachItems } from '@/src/modules/social/shared/cards-ui/SocialAttach';
import { peopleApi } from '@/src/modules/social/shared/people-ui/api';
import { CHAT_LIMITS, type ChatPerson, type ChatRow } from '../../../shared/chat';
import { signInToWrite } from '../does';
import { EmojiPicker } from '../emoji/EmojiPicker';
import { mayIn } from '../menus/items';
import { chatStore, useChats } from '../store';
import { useChatUi } from '../ui';
import { useLongPress } from '../useLongPress';
import { useTell } from '../useTell';
import { isGroup, mayStillChange, messageInShort } from '../words';
import { mark, split, unfinished, type Change } from './marks';
import { suggest, Suggestions, type Suggestion } from './Suggestions';
import { player } from '../room/player';
import { useRecorder } from '@/src/client/hooks/useRecorder';
import { VoiceLine } from './VoiceLine';
import styles from './WriteLine.module.css';

const MARKS = [['Bold', '**', Bold], ['Italic', '_', Italic], ['Struck through', '~~', Strikethrough], ['Code', '`', Code], ['Hidden until tapped', '||', EyeOff]] as const;
const NOBODY: ChatPerson[] = [];
/** A finger pulled this far to the left throws the recording away. */
const AWAY = -110;
/** Pulled this far up, it goes on by itself. */
const LOCK = -64;
/** Let go sooner than this and it was a tap: recording goes on by itself. */
const TAP_MS = 350;
const touch = () => matchMedia('(pointer: coarse)').matches;

/** What stands there when I cannot write. */
function Closed({ chat, guest }: { chat: ChatRow; guest: boolean }) {
  const tell = useTell();
  return (
    <footer className={styles.write}>
      <p className={styles.closed}>
        {guest ? 'You’re looking around as a guest.' : chat.closed ?? 'You can’t write here.'}
        {guest ? <button type="button" onClick={() => void tell(signInToWrite(chat.person?.id))}>Sign in to write</button> : chat.person?.blocked && <button type="button" onClick={() => void tell(peopleApi.act({ action: 'unblock', userId: chat.person!.id }).then(chatStore.load))}>Unblock</button>}
      </p>
    </footer>
  );
}

/** The line everything is written in. Its words live in the store, as the draft of this chat. */
const RECORDING = { maxSeconds: CHAT_LIMITS.voiceSeconds, before: () => player.stop() };

export function WriteLine({ chat, insert }: { chat: ChatRow; insert: RefObject<((text: string) => void) | null> }) {
  const guest = useChats((state) => state.guest);
  return guest || !chat.canWrite ? <Closed chat={chat} guest={guest} /> : <Open chat={chat} insert={insert} />;
}

function Open({ chat, insert }: Parameters<typeof WriteLine>[0]) {
  const { id } = chat;
  const ui = useChatUi();
  const { replyTo, editing } = ui;
  const me = useChats((state) => state.me);
  const details = useChats((state) => state.details[id]);
  const tell = useTell();
  const { error } = useToast();
  const field = useRef<HTMLTextAreaElement>(null);
  const pictures = useRef<HTMLInputElement>(null);
  const papers = useRef<HTMLInputElement>(null);
  const [change, setChange] = useState<{ id: string; text: string } | null>(null);
  const [menu, setMenu] = useState<{ kind: 'attach' | 'send'; at: MenuSpot } | null>(null);
  const [smiling, setSmiling] = useState<HTMLElement | null>(null);
  const [caret, setCaret] = useState<{ from: number; to: number } | null>(null);
  const [picked, setPicked] = useState(0);
  const [dismissed, setDismissed] = useState('');
  const recorder = useRecorder(useCallback((message: string) => error(message, 6000), [error]), RECORDING);
  const [held, setHeld] = useState(false);
  const [slide, setSlide] = useState(0);
  const hold = useRef<{ x: number; y: number; at: number } | null>(null);

  const text = editing ? (change?.id === editing.id ? change.text : editing.text) : chat.draft ?? '';
  const ready = text.trim().length > 0;
  const media = chat.kind !== 'GROUP' || mayIn(details, 'media');
  const members = isGroup(chat) ? details?.members.map(({ person }) => person).filter((person) => person.id !== me?.id) ?? NOBODY : NOBODY;
  const open = caret && caret.from === caret.to ? unfinished(text, caret.from) : null;
  const list = open && dismissed !== `${open.from}${open.sign}` ? suggest(open, members) : [];
  const chosen = Math.min(picked, list.length - 1);

  const write = (next: string) => {
    if (editing) setChange({ id: editing.id, text: next });
    else { chatStore.draft(id, next); if (next) chatStore.typing(id); }
    setPicked(0);
  };
  /** Typed through the browser, so Ctrl+Z takes it back like anything else. */
  const put = useCallback(({ from, to, text: words, start, end }: Change) => {
    const box = field.current!;
    box.focus();
    box.setSelectionRange(from, to);
    document.execCommand('insertText', false, words);
    box.setSelectionRange(start, end);
  }, []);
  const add = (words: string) => {
    const box = field.current;
    if (!box) return;
    const { selectionStart: from, selectionEnd: to } = box;
    const at = from + words.length;
    if (!touch()) { put({ from, to, text: words, start: at, end: at }); return; }
    // Focus would bring the keyboard up over the emoji.
    write(text.slice(0, from) + words + text.slice(to));
    requestAnimationFrame(() => box.setSelectionRange(at, at));
  };
  useImperativeHandle(insert, () => add);
  const look = () => { const box = field.current!; setCaret(document.activeElement === box ? { from: box.selectionStart, to: box.selectionEnd } : null); };

  useLayoutEffect(() => {
    const box = field.current;
    if (!box || CSS.supports('field-sizing', 'content')) return;
    box.style.height = '0';
    box.style.height = `${box.scrollHeight}px`;
  }, [text]);
  // On a phone the keyboard stays down until I ask for it.
  useEffect(() => { if (!touch() || replyTo || editing) { const box = field.current; box?.focus({ preventScroll: true }); box?.setSelectionRange(box.value.length, box.value.length); } }, [id, replyTo, editing]);

  const send = (silent = false) => {
    const words = text.trim();
    if (editing) {
      if (words && words !== editing.text) void tell(chatStore.act({ action: 'edit', messageId: editing.id, text: words }));
      else if (!words) ui.show({ kind: 'delete', chat, messages: [editing] });
      ui.edit(null);
      return;
    }
    if (!words) return;
    split(words).forEach((part, index) => void chatStore.send(id, { text: part, replyTo: index ? null : replyTo, silent }));
    ui.reply(null);
    field.current?.focus({ preventScroll: true });
  };
  const files = (chosenFiles: FileList | null) => {
    const all = [...(chosenFiles ?? [])];
    if (!all.length) return;
    if (!media) { error('Photos and files are off in this group.', 5000); return; }
    ui.show({ kind: 'files', chat, files: all, text, replyTo });
  };
  const complete = (one: Suggestion) => {
    const words = `${one.put} `;
    put({ from: open!.from, to: caret!.from, text: words, start: open!.from + words.length, end: open!.from + words.length });
    look();
  };
  const format = (sign: string) => { const made = mark(text, field.current!.selectionStart, field.current!.selectionEnd, sign); if (made) put(made); };

  const keys = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    const strong = (event.ctrlKey || event.metaKey) && !event.altKey;
    if (list.length) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setPicked((chosen + (event.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length); return; }
      if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); complete(list[chosen]); return; }
      if (event.key === 'Escape') { event.preventDefault(); setDismissed(`${open!.from}${open!.sign}`); return; }
    }
    if (event.key === 'Enter' && !event.shiftKey && (strong || !touch())) { event.preventDefault(); send(); }
    else if (strong && event.key.toLowerCase() === 'b') { event.preventDefault(); format('**'); }
    else if (strong && event.key.toLowerCase() === 'i') { event.preventDefault(); format('_'); }
    else if (event.key === 'ArrowUp' && !text && !editing) {
      const last = chatStore.get().rooms[id]?.messages.findLast(({ mine, state, gone, kind, forwardedFrom }) => mine && !state && !gone && kind === 'TEXT' && !forwardedFrom);
      if (last && mayStillChange(last)) { event.preventDefault(); ui.edit(last); }
    }
  };

  const speak = async (recorded = recorder.recorded) => {
    const voice = recorded ?? await recorder.stop();
    if (!voice) return;
    void chatStore.send(id, { text: '', voice, replyTo });
    ui.reply(null);
    recorder.cancel();
  };
  const press = {
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.button) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      hold.current = { x: event.clientX, y: event.clientY, at: Date.now() };
      setHeld(true);
      setSlide(0);
      void recorder.start();
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (!hold.current) return;
      const pulled = event.clientX - hold.current.x;
      setSlide(pulled);
      if (pulled < AWAY) { hold.current = null; setHeld(false); buzz(12); recorder.cancel(); }
      else if (event.clientY - hold.current.y < LOCK && pulled > -40) { hold.current = null; setHeld(false); buzz(8); }
    },
    onPointerUp: () => {
      const long = hold.current && Date.now() - hold.current.at > TAP_MS;
      hold.current = null;
      setHeld(false);
      // Asking for the microphone takes a moment: then it goes on by itself, as after a tap.
      if (long && recorder.state === 'on') void speak();
    },
    onPointerCancel: () => { hold.current = null; setHeld(false); },
    onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); void recorder.start(); } },
  };
  const sendMenu = useLongPress((at) => { if (!editing) setMenu({ kind: 'send', at }); });
  const social = socialAttachItems({ chat });
  const attach: MenuItem[] = [
    ...(social.length ? [...social, 'line' as const] : []),
    ...(media ? [{ label: 'Photo or video', icon: ImageIcon, onPick: () => pictures.current!.click() }, { label: 'File', icon: FileIcon, onPick: () => papers.current!.click() }] : []),
    { label: 'Poll', icon: ChartColumn, onPick: () => ui.show({ kind: 'poll', chat }) },
  ];
  const speaking = recorder.state !== 'off';
  const strip = editing ?? replyTo;

  return (
    <footer className={styles.write} data-write onKeyDown={(event) => { if (event.key === 'Escape' && speaking) { event.preventDefault(); recorder.cancel(); } }}>
      {list.length > 0 && <Suggestions list={list} index={chosen} onPick={complete} onPoint={setPicked} />}
      {caret && caret.from < caret.to && !list.length && (
        <div className={styles.marks} role="toolbar" aria-label="How it looks" onPointerDown={(event) => event.preventDefault()}>
          {MARKS.map(([label, sign, Icon]) => <button key={sign} type="button" aria-label={label} title={label} onClick={() => format(sign)}><Icon aria-hidden="true" /></button>)}
        </div>
      )}
      {strip && (
        <div className={styles.strip} onPointerDown={(event) => pullOff(event, () => { ui.edit(null); ui.reply(null); })}>
          {editing ? <Pencil aria-hidden="true" /> : <Reply aria-hidden="true" />}
          <button type="button" className={styles.about} onClick={() => void chatStore.jumpTo(strip.seq)}><b>{editing ? 'Change your message' : strip.mine ? 'You' : strip.author.name}</b><span>{messageInShort(strip, me?.id)}</span></button>
          <button type="button" aria-label={editing ? 'Leave it as it was' : 'Don’t reply'} onClick={() => { ui.edit(null); ui.reply(null); }}><X aria-hidden="true" /></button>
        </div>
      )}
      <div className={styles.line} data-line-in data-tall={text.includes('\n') || undefined}>
        {speaking ? <VoiceLine recorder={recorder} held={held} away={slide / AWAY} slide={slide} onSend={() => void speak()} /> : (
          <>
            {!editing && <button type="button" className={styles.icon} aria-label="Add something" title="Add something" aria-haspopup="menu" onClick={(event) => setMenu({ kind: 'attach', at: event.currentTarget })}><Paperclip aria-hidden="true" /></button>}
            <textarea
              ref={field} data-bare-input rows={1} maxLength={editing ? CHAT_LIMITS.text : undefined} dir="auto" enterKeyHint={touch() ? 'enter' : 'send'} aria-label={`Write to ${chat.title}`} placeholder={chat.kind === 'SAVED' ? 'Write a note' : `Write to ${chat.title}`}
              role="combobox" aria-expanded={list.length > 0} aria-controls="write-suggestions" aria-activedescendant={list.length ? `write-suggestion-${chosen}` : undefined} aria-autocomplete="list"
              value={text} onChange={(event) => { write(event.target.value); look(); }} onSelect={look} onBlur={() => setCaret(null)} onKeyDown={keys}
              onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); files(event.clipboardData.files); } }}
            />
            <button type="button" className={styles.icon} aria-label="Emoji" title="Emoji" aria-expanded={!!smiling} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => setSmiling(smiling ? null : event.currentTarget)}><Smile aria-hidden="true" /></button>
          </>
        )}
        {ready || editing
          ? <button type="button" className={styles.send} aria-label={editing ? 'Save' : 'Send'} title={editing ? undefined : 'Right-click for more'} {...sendMenu} onClick={() => send()}>{editing ? <Check aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}</button>
          : (!speaking || held) && <button type="button" className={styles.send} data-held={held || undefined} aria-label="Record your voice" title="Tap to record, or hold and let go to send" hidden={!media} {...press}><Mic aria-hidden="true" /></button>}
      </div>
      <input ref={pictures} type="file" accept="image/*,video/*" multiple hidden onChange={(event) => { files(event.target.files); event.target.value = ''; }} />
      <input ref={papers} type="file" multiple hidden onChange={(event) => { files(event.target.files); event.target.value = ''; }} />
      {menu?.kind === 'attach' && <PaperMenu at={menu.at} label="Add something" items={attach} onClose={() => setMenu(null)} />}
      {menu?.kind === 'send' && <PaperMenu at={menu.at} label="Send" items={[{ label: 'Without a sound', icon: BellOff, onPick: () => send(true) }, { label: 'Later…', icon: Clock, onPick: () => ui.show({ kind: 'later', chat, text: text.trim() }) }]} onClose={() => setMenu(null)} />}
      {smiling && <EmojiPicker at={smiling} onPick={add} onClose={() => setSmiling(null)} />}
    </footer>
  );
}
