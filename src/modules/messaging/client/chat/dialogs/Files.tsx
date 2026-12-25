'use client';

import { useEffect, useRef, useState } from 'react';
import { File as FileIcon, Play, Plus, X } from 'lucide-react';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import { CHAT_LIMITS, type ChatMessage, type ChatRow } from '../../../shared/chat';
import { chatStore, type Draft } from '../store';
import { useChatUi } from '../ui';
import { size } from '../words';
import { asPlainFile, lookOf, move, sortOut, type Item } from './sorting';
import { Lines, Popup, useTask } from './parts';
import parts from './parts.module.css';
import { filmFacts, shrink } from './shrink';
import styles from './popups.module.css';

const LONGEST = 2560;
const toItems = (files: File[]): Item[] => files.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), look: lookOf(file) }));

/** Photos and files before they go: their order, a line under them, and whether photos keep every pixel. */
export function Files({ chat, files, text: written, replyTo, onClose }: { chat: ChatRow; files: File[]; text: string; replyTo: ChatMessage | null; onClose: () => void }) {
  const ui = useChatUi();
  const task = useTask();
  const input = useRef<HTMLInputElement>(null);
  const [first] = useState(() => sortOut(files, 0));
  const [items, setItems] = useState<Item[]>([]);
  const [problem, setProblem] = useState(first.problem);
  const [text, setText] = useState(written);
  const [plain, setPlain] = useState(false);
  const [held, setHeld] = useState<string | null>(null);

  // Addresses of files live as long as this popup; they are made here so that leaving takes every one of them away.
  const made = useRef<string[]>([]);
  useEffect(() => {
    const start = toItems(first.fit);
    made.current = start.map(({ url }) => url);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an address is something outside React that has to be given back
    setItems(start);
    return () => { made.current.forEach((url) => URL.revokeObjectURL(url)); };
  }, [first]);
  const add = (more: File[]) => {
    const { fit, problem: wrong } = sortOut(more, items.length);
    const next = toItems(fit);
    made.current.push(...next.map(({ url }) => url));
    setProblem(wrong);
    setItems([...items, ...next]);
  };

  const seen = items.filter(({ look }) => look !== 'file').length;
  const photos = items.some(({ look }) => look === 'photo');
  const what = seen < items.length || plain ? (items.length === 1 ? 'file' : `${items.length} files`) : items.every(({ look }) => look === 'photo') ? (items.length === 1 ? 'photo' : `${items.length} photos`) : items.length === 1 ? 'video' : `${items.length} of them`;
  const send = async () => {
    const ready = await Promise.all(items.map(async ({ file, url, look }): Promise<NonNullable<Draft['files']>[number]> => {
      if (plain && look !== 'file') return { file: asPlainFile(file) };
      return look === 'photo' ? shrink(file, LONGEST) : look === 'film' ? { file, ...(await filmFacts(url)) } : { file };
    }));
    void chatStore.send(chat.id, { text: text.trim(), replyTo, files: ready });
    ui.reply(null);
    onClose();
  };
  const drag = (event: React.PointerEvent) => {
    if (!held) return;
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-item]')?.dataset.item;
    if (over && over !== held) setItems((list) => move(list, list.findIndex(({ id }) => id === held), list.findIndex(({ id }) => id === over)));
  };

  return (
    <Popup title={items.length ? `Send ${what === 'file' || what === 'photo' || what === 'video' ? `a ${what}` : what}` : 'Send files'} main="Send" ready={items.length > 0} task={task} note={problem ? <span role="alert">{problem}</span> : undefined} cancel="Cancel" keep onMain={send} onClose={onClose}>
      <ul className={styles.files} data-one={(items.length === 1 && seen === 1 && !plain) || undefined} onPointerMove={drag} onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)}>
        {items.map(({ id, file, url, look }, index) => (
          <li
            key={id} data-item={id} data-look={plain ? 'file' : look} data-held={held === id || undefined} tabIndex={items.length > 1 ? 0 : undefined} aria-label={`${file.name}, ${index + 1} of ${items.length}${items.length > 1 ? '. The arrow keys move it' : ''}`}
            onPointerDown={(event) => { if (items.length > 1 && !(event.target as HTMLElement).closest('button')) { event.currentTarget.setPointerCapture(event.pointerId); setHeld(id); } }}
            onKeyDown={(event) => { const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]; if (step && event.target === event.currentTarget) { event.preventDefault(); setItems(move(items, index, index + step)); } }}
          >
            {plain || look === 'file' ? <><i>{plain && look === 'photo'
              // eslint-disable-next-line @next/next/no-img-element -- a file that is still on this computer
              ? <img src={url} alt="" draggable={false} /> : <FileIcon aria-hidden="true" />}</i><span className={parts.words}><b>{file.name}</b><small>{size(file.size)}</small></span></>
              // eslint-disable-next-line @next/next/no-img-element -- a file that is still on this computer
              : look === 'photo' ? <img src={url} alt="" draggable={false} /> : <><video src={`${url}#t=0.1`} muted playsInline preload="metadata" /><em><Play aria-hidden="true" /></em></>}
            <button type="button" aria-label={`Take out ${file.name}`} onClick={() => { setItems(items.filter((item) => item.id !== id)); setProblem(null); }}><X aria-hidden="true" /></button>
          </li>
        ))}
        {items.length < CHAT_LIMITS.files && <li className={styles.more}><button type="button" onClick={() => input.current?.click()}><Plus aria-hidden="true" />{items.length ? 'Add more' : 'Pick files'}</button></li>}
      </ul>
      <input ref={input} type="file" multiple hidden onChange={(event) => { add([...event.target.files ?? []]); event.target.value = ''; }} />
      <Lines
        aria-label="Write something under it" placeholder={`Write something to ${chat.person?.name ?? chat.title} (optional)`} value={text} maxLength={CHAT_LIMITS.text} autoFocus onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
        onPaste={(event) => { const pasted = [...event.clipboardData.files]; if (pasted.length) { event.preventDefault(); add(pasted); } }}
      />
      {photos && <PaperToggle label={seen === 1 ? 'Send it as a file' : 'Send them as files'} line="Every pixel stays, and it takes longer" on={plain} onChange={setPlain} />}
    </Popup>
  );
}
