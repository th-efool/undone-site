'use client';

import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, Download, Forward, MessageCircle, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { coast, pace, SETTLE, still } from '@undone/notes-board/feel';
import { useGiveBack } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { Face } from '@/src/modules/social/shared/face/Face';
import type { ChatMessage, ChatRow, FilePart } from '../../../shared/chat';
import { capital, moment } from '../does';
import { chatStore, useChats } from '../store';
import { Text } from '../text/Text';
import { useChatUi } from '../ui';
import { isPicture } from '../words';
import { FLAT, hold, zoomTo, type View } from './zoom';
import styles from './Viewer.module.css';

interface Shot { file: FilePart; message: ChatMessage }
const CLOSER = 2.5;
const FAR = 110;
/** Between two photos while they slide. */
const GAP = 28;
const isFilm = ({ type }: FilePart) => type.startsWith('video/');

/** Photos and films of a chat, one at a time over the whole screen. */
export function Viewer({ chat, message, fileId, onClose }: { chat: ChatRow; message: ChatMessage; fileId: string; onClose: () => void }) {
  const giveBack = useGiveBack();
  const ui = useChatUi();
  const guest = useChats((state) => state.guest);
  const room = useChats((state) => state.rooms[chat.id]);
  const [now, setNow] = useState(fileId);
  const [bare, setBare] = useState(false);
  const shots = useMemo(() => {
    const inRoom = room?.messages.filter(({ state, gone }) => !state && !gone) ?? [];
    return (inRoom.some(({ id }) => id === message.id) ? inRoom : [message]).flatMap((one): Shot[] => one.files.filter(isPicture).map((file) => ({ file, message: one })));
  }, [room?.messages, message]);
  const index = Math.max(0, shots.findIndex(({ file }) => file.id === now));
  const shot = shots.at(index);
  const step = (by: number) => { const next = shots[index + by]; if (next) setNow(next.file.id); };

  // Older photos come in before the first one here is reached.
  const older = !!room?.older && !room.loading && index < 2 && shots.length > 1;
  useEffect(() => { if (older) void chatStore.loadOlder(chat.id); }, [older, chat.id]);
  // The ones beside it are there before anybody asks.
  const beside = [shots[index - 1], shots[index + 1]].map((one) => (one && !isFilm(one.file) ? one.file.url : null)) as [string | null, string | null];
  /** Set by the photo: how it goes back to where it came from. */
  const back = useRef<(() => void) | null>(null);
  const near = [shots[index - 1], shots[index + 1]].flatMap((one) => (one && !isFilm(one.file) ? one.file.url : [])).join(' ');
  useEffect(() => { for (const url of near.split(' ').filter(Boolean)) new Image().src = url; }, [near]);
  // Deleted while somebody looked at it.
  useEffect(() => { if (!shot) onClose(); }, [shot, onClose]);
  if (!shot) return null;

  const { file, message: from } = shot;
  const leave = (then: () => void) => () => { onClose(); then(); };
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) (back.current ?? onClose)(); }}>
      <Dialog.Portal>
        <Dialog.Content
          onCloseAutoFocus={giveBack}
          className={styles.viewer} data-bare={bare || undefined} aria-describedby={undefined} data-viewer
          onKeyDown={(event) => { if (event.target instanceof HTMLVideoElement) return; if (event.key === 'ArrowLeft') step(-1); else if (event.key === 'ArrowRight') step(1); }}
        >
          {isFilm(file)
            ? <Film key={file.id} file={file} />
            : <Photo key={file.id} file={file} first={file.id === fileId} beside={beside} ends={[index > 0, index < shots.length - 1]} step={step} back={back} onTap={() => setBare(!bare)} onClose={onClose} />}
          <header className={styles.top}>
            <Face person={from.author} />
            <div>
              <Dialog.Title>{from.mine ? 'You' : from.author.fullName}</Dialog.Title>
              <time dateTime={from.at}>{capital(moment(from.at))}</time>
            </div>
            {shots.length > 1 && <span className={styles.count}>{index + 1} of {shots.length}{room?.older ? '+' : ''}</span>}
            <button type="button" aria-label="Show in chat" title="Show in chat" onClick={leave(() => chatStore.open(chat.id, from.seq))}><MessageCircle aria-hidden="true" /></button>
            {!guest && <button type="button" aria-label="Forward" title="Forward" onClick={() => ui.show({ kind: 'forward', messages: [from] })}><Forward aria-hidden="true" /></button>}
            <a href={file.url} download={file.name} aria-label="Download" title="Download"><Download aria-hidden="true" /></a>
            {!guest && <button type="button" aria-label="Delete" title="Delete" onClick={() => ui.show({ kind: 'delete', chat, messages: [from] })}><Trash2 aria-hidden="true" /></button>}
            <Dialog.Close aria-label="Close" title="Close"><X aria-hidden="true" /></Dialog.Close>
          </header>
          {index > 0 && <button type="button" className={styles.side} data-to="left" aria-label="The one before" onClick={() => step(-1)}><ChevronLeft aria-hidden="true" /></button>}
          {index < shots.length - 1 && <button type="button" className={styles.side} data-to="right" aria-label="The next one" onClick={() => step(1)}><ChevronRight aria-hidden="true" /></button>}
          {from.text && <p className={styles.caption}><Text text={from.text} mentions={from.mentions} /></p>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const Film = ({ file }: { file: FilePart }) => <div className={styles.stage}><video className={styles.shot} src={file.url} controls autoPlay playsInline /></div>;

/** Zooms with the wheel, two fingers or a double-click, moves when it is close, slides on after a throw, and flies back to its message when it is pulled up or down. The ones beside it come along with the finger. */
function Photo({ file, first, beside, ends, step, back, onTap, onClose }: { file: FilePart; first: boolean; beside: [string | null, string | null]; ends: [boolean, boolean]; back: React.RefObject<(() => void) | null>; step: (by: number) => void; onTap: () => void; onClose: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const [view, setView] = useState(FLAT);
  const [pull, setPull] = useState({ x: 0, y: 0 });
  const [moving, setMoving] = useState(false);
  const [state, setState] = useState<'loading' | 'here' | 'gone'>('loading');
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef({ x: 0, y: 0, view: FLAT, gap: 0, moved: false, pinched: false, way: undefined as 'x' | 'y' | undefined });
  const tap = useRef<ReturnType<typeof setTimeout>>(undefined);
  const speed = useRef(pace());
  const glide = useRef(() => {});
  const [leaving, setLeaving] = useState(false);

  /** Counted from the middle, where photos lie. */
  const at = (point: { x: number; y: number }) => ({ x: point.x - innerWidth / 2, y: point.y - innerHeight / 2 });
  const show = (next: View) => setView(hold(next, { width: image.current?.offsetWidth ?? 0, height: image.current?.offsetHeight ?? 0 }, { width: innerWidth, height: innerHeight }));
  const latest = useRef({ view, show });
  useEffect(() => { latest.current = { view, show }; });
  useEffect(() => () => { clearTimeout(tap.current); glide.current(); }, []);
  const bubbleOf = () => [...document.images].find((one) => one !== image.current && one.currentSrc.endsWith(file.url) && one.offsetWidth > 60 && !one.closest('[data-viewer]'));
  /** Back into its message when that is on the screen, else off where it was going. */
  const leave = (way = 1) => {
    const photo = image.current;
    const box = stage.current;
    if (!photo?.offsetWidth || !box || still() || !photo.animate) { onClose(); return; }
    const from = photo.getBoundingClientRect();
    const to = bubbleOf()?.getBoundingClientRect();
    const seen = to && to.bottom > 60 && to.top < innerHeight - 60;
    const middle = { x: innerWidth / 2, y: innerHeight / 2 };
    const now = `translate(${from.x + from.width / 2 - middle.x}px, ${from.y + from.height / 2 - middle.y}px) scale(${from.width / photo.offsetWidth})`;
    const then = seen ? `translate(${to.x + to.width / 2 - middle.x}px, ${to.y + to.height / 2 - middle.y}px) scale(${to.width / photo.offsetWidth})` : `translate(${from.x + from.width / 2 - middle.x}px, ${way * innerHeight}px) scale(0.7)`;
    setLeaving(true);
    const flight = photo.animate([{ transform: now, opacity: 1 }, { transform: then, opacity: seen ? 1 : 0 }], { duration: 240, easing: SETTLE, fill: 'forwards' });
    flight.onfinish = onClose;
  };
  useImperativeHandle(back, () => () => leave());
  const sliding = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(sliding.current), []);
  /** The one beside it slides in, then it is the one that is open. */
  const turn = (by: number) => {
    if (still()) { step(by); return; }
    setPull({ x: -by * (innerWidth + GAP), y: 0 });
    sliding.current = setTimeout(() => step(by), 210);
  };
  /** It grows out of its bubble, so it is clear which one this is. */
  const arrive = () => {
    setState('here');
    const bubble = first && bubbleOf();
    if (!bubble || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = bubble.getBoundingClientRect();
    image.current!.animate([{ transform: `translate(${from.x + from.width / 2 - innerWidth / 2}px, ${from.y + from.height / 2 - innerHeight / 2}px) scale(${from.width / image.current!.offsetWidth})`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
  };
  // React listens to the wheel passively, and this has to stop the page behind from zooming.
  useEffect(() => {
    const box = stage.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const { view: was, show: put } = latest.current;
      put(zoomTo(was, was.scale * Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0022)), at({ x: event.clientX, y: event.clientY })));
    };
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  }, []);

  const spread = () => { const [a, b] = [...fingers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const middle = () => { const [a, b] = [...fingers.current.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const down = (event: React.PointerEvent) => {
    if (leaving) return;
    glide.current();
    speed.current = pace();
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const two = fingers.current.size === 2;
    start.current = { ...(two ? middle() : { x: event.clientX, y: event.clientY }), view, gap: two ? spread() : 0, moved: two, pinched: two, way: undefined };
    if (two) setPull({ x: 0, y: 0 });
    setMoving(true);
  };
  const go = (event: React.PointerEvent) => {
    if (!fingers.current.has(event.pointerId)) return;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const { x, y, view: was, gap } = start.current;
    if (fingers.current.size === 2) { show(zoomTo(was, was.scale * (spread() / gap), at(middle()))); return; }
    speed.current.add(event.clientX, event.clientY, event.timeStamp);
    const by = { x: event.clientX - x, y: event.clientY - y };
    if (Math.hypot(by.x, by.y) < 6 && !start.current.moved) return;
    start.current.moved = true;
    if (was.scale > 1) show({ ...was, x: was.x + by.x, y: was.y + by.y });
    else if (!start.current.pinched) {
      // Once it goes one way it stays on it.
      start.current.way ??= Math.abs(by.x) > Math.abs(by.y) ? 'x' : 'y';
      const end = by.x > 0 ? !ends[0] : !ends[1];
      setPull(start.current.way === 'x' ? { x: end ? by.x * 0.3 : by.x, y: 0 } : { x: 0, y: by.y });
    }
  };
  const up = (event: React.PointerEvent) => {
    if (!fingers.current.delete(event.pointerId)) return;
    const [left] = fingers.current.values();
    if (left) { start.current = { ...start.current, ...left, view, gap: 0 }; return; }
    setMoving(false);
    const [vx, vy] = event.type === 'pointerup' ? speed.current.now(event.timeStamp) : [0, 0];
    const by = pull.x > 0 ? -1 : 1;
    if (Math.abs(pull.y) > FAR || (Math.abs(pull.y) > 20 && Math.abs(vy) > 0.6 && Math.sign(vy) === Math.sign(pull.y))) { leave(Math.sign(pull.y)); return; }
    if (pull.x && ends[by < 0 ? 0 : 1] && (Math.abs(pull.x) > innerWidth * 0.3 || Math.abs(pull.x) > 160 || (Math.abs(pull.x) > 20 && Math.abs(vx) > 0.4 && Math.sign(vx) === Math.sign(pull.x)))) { turn(by); return; }
    setPull({ x: 0, y: 0 });
    if (view.scale > 1 && start.current.moved && !start.current.pinched) {
      setMoving(true);
      glide.current = coast([vx, vy], (dx, dy) => { const { view: was, show: put } = latest.current; put({ ...was, x: was.x + dx, y: was.y + dy }); }, () => setMoving(false));
    }
    if (!start.current.moved && event.type === 'pointerup') {
      // A second tap soon after is a double one.
      if (tap.current) { clearTimeout(tap.current); tap.current = undefined; toggle({ x: event.clientX, y: event.clientY }); } else tap.current = setTimeout(() => { tap.current = undefined; if (event.pointerType === 'touch') onTap(); }, 240);
    }
  };
  const toggle = (point: { x: number; y: number }) => show(view.scale > 1 ? FLAT : zoomTo(FLAT, CLOSER, at(point)));

  const close = view.scale > 1;
  return (
    <>
      <div ref={stage} className={styles.stage} data-close={close || undefined} data-moving={moving || undefined} data-leaving={leaving || undefined} style={{ '--fade': 1 - Math.min(0.75, Math.abs(pull.y) / 420) } as React.CSSProperties} onPointerDown={down} onPointerMove={go} onPointerUp={up} onPointerCancel={up}>
        {state === 'loading' && <span className={styles.wait} />}
        {pull.x !== 0 && beside.map((url, side) => url && (
          // eslint-disable-next-line @next/next/no-img-element -- a private file, checked on each request
          <img key={side} className={styles.shot} src={url} alt="" aria-hidden="true" draggable={false} style={{ transform: `translateX(${pull.x + (side ? 1 : -1) * (innerWidth + GAP)}px)` }} />
        ))}
        {state === 'gone' ? <p>This photo isn’t here any more.</p> : (
          // eslint-disable-next-line @next/next/no-img-element -- a private file, checked on each request
          <img ref={image} className={styles.shot} src={file.url} alt={file.name} width={file.width ?? undefined} height={file.height ?? undefined} draggable={false} decoding="sync" onLoad={arrive} onError={() => setState('gone')} style={{ transform: `translate(${view.x + pull.x}px, ${view.y + pull.y}px) scale(${view.scale})` }} />
        )}
      </div>
      <button type="button" className={styles.zoom} aria-label={close ? 'Zoom out' : 'Zoom in'} title={close ? 'Zoom out' : 'Zoom in'} onClick={() => toggle({ x: innerWidth / 2, y: innerHeight / 2 })}>{close ? <ZoomOut aria-hidden="true" /> : <ZoomIn aria-hidden="true" />}</button>
    </>
  );
}
