import { useSyncExternalStore } from 'react';
import type { ChatDetails, ChatHome, ChatMessage, ChatPerson, ChatRequest, ChatRow, ChatSync, FreshFriend, GroupAction, MessageAction, MyChatPatch, OpenWho, RequestAnswer, SendBody } from '../../shared/chat';
import { ChatError, chatApi, upload } from './api';

/** A message the page shows; `state` until the server has it. */
export type Shown = ChatMessage & { state?: 'sending' | 'failed'; why?: string; /** 0 to 1 while files go up. */ progress?: number };
export interface Draft {
  text: string;
  replyTo?: ChatMessage | null;
  files?: { file: File; width?: number; height?: number }[];
  voice?: { file: File; seconds: number; wave: number[] };
  poll?: SendBody['poll'];
  silent?: boolean;
  sendAt?: string;
}
export interface Room {
  messages: Shown[];
  older: boolean;
  newer: boolean;
  /** Where the "New" line goes: I had read up to here when I came in. */
  readSeq: number;
  loading: boolean;
  /** Nothing came; the page offers to try again. */
  failed: boolean;
  /** Scroll to this one and light it up; `n` tells two jumps to the same place apart. */
  jump: { seq: number; n: number } | null;
}
export interface ChatState {
  status: 'loading' | 'ready' | 'failed';
  me: ChatPerson | null;
  guest: boolean;
  chats: Record<string, ChatRow>;
  fresh: FreshFriend[];
  requests: ChatRequest[];
  openId: string | null;
  rooms: Record<string, Room>;
  details: Record<string, ChatDetails>;
  offline: boolean;
}

const EMPTY: ChatState = { status: 'loading', me: null, guest: false, chats: {}, fresh: [], requests: [], openId: null, rooms: {}, details: {}, offline: false };
const NEW_ROOM: Room = { messages: [], older: false, newer: false, readSeq: 0, loading: true, failed: false, jump: null };
const last = (messages: Shown[]) => messages.findLast((message) => !message.state)?.seq ?? 0;

/** Puts what the server says over what is shown. Messages on their way stay at the end until the server has them. */
export function mergeMessages(shown: Shown[], news: ChatMessage[], hidden: string[] = []): Shown[] {
  const known = new Map<string, Shown>();
  const waiting = new Map<string, Shown>();
  for (const message of shown) (message.state ? waiting : known).set(message.state ? message.clientId! : message.id, message);
  for (const message of news) {
    if (message.clientId) waiting.delete(message.clientId);
    known.set(message.id, message);
  }
  for (const id of hidden) known.delete(id);
  return [...[...known.values()].sort((a, b) => a.seq - b.seq), ...waiting.values()];
}

/** Pinned first, then whatever moved last. */
export const byTime = (a: ChatRow, b: ChatRow) => Number(b.pinned) - Number(a.pinned) || b.movedAt.localeCompare(a.movedAt);

class ChatStore {
  private state = EMPTY;
  private listeners = new Set<() => void>();
  private cursor = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private asking: AbortController | null = null;
  /** The last time anything happened: here (typing, clicking) and in the chats. */
  private touched = Date.now();
  private stirred = 0;
  private typingSent = 0;
  private running = 0;
  private jumps = 0;
  /** Drafts the server has not heard of yet. What it says about them until then is old. */
  private drafts = new Map<string, ReturnType<typeof setTimeout>>();
  private quiet = new Map<string, ReturnType<typeof setTimeout>>();

  get = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(change: Partial<ChatState>) { this.state = { ...this.state, ...change }; this.listeners.forEach((listener) => listener()); }
  private room(id: string, change: (room: Room) => Partial<Room>) {
    const room = this.state.rooms[id] ?? NEW_ROOM;
    this.set({ rooms: { ...this.state.rooms, [id]: { ...room, ...change(room) } } });
  }
  private mineFirst = (row: ChatRow): ChatRow => (this.drafts.has(row.id) ? { ...row, draft: this.state.chats[row.id]?.draft ?? null } : row);
  private chat(row: ChatRow) {
    this.set({ chats: { ...this.state.chats, [row.id]: this.mineFirst(row) }, fresh: row.person && row.last ? this.state.fresh.filter(({ person }) => person.id !== row.person!.id) : this.state.fresh });
  }

  /** Starts asking for news; returns how to stop. Two parts of the page may start it. */
  start = () => {
    this.running += 1;
    if (this.running === 1) {
      document.addEventListener('visibilitychange', this.woke);
      window.addEventListener('focus', this.woke);
      window.addEventListener('online', this.woke);
      for (const kind of ['pointerdown', 'keydown'] as const) window.addEventListener(kind, this.touch, { passive: true });
      if (this.state.status === 'ready') this.soon(0); else void this.load();
    }
    return () => {
      this.running -= 1;
      if (this.running) return;
      document.removeEventListener('visibilitychange', this.woke);
      window.removeEventListener('focus', this.woke);
      window.removeEventListener('online', this.woke);
      for (const kind of ['pointerdown', 'keydown'] as const) window.removeEventListener(kind, this.touch);
      if (this.timer) clearTimeout(this.timer);
      this.asking?.abort();
    };
  };
  load = async () => {
    this.set({ status: this.state.status === 'ready' ? 'ready' : 'loading' });
    try {
      const home: ChatHome = await chatApi.home();
      this.cursor = home.cursor;
      const open = this.state.openId ? this.state.chats[this.state.openId] : null;
      const chats = Object.fromEntries(home.chats.map((chat) => [chat.id, this.mineFirst(chat)]));
      this.set({ status: 'ready', me: home.me, guest: home.guest, chats: open && !chats[open.id] ? { ...chats, [open.id]: open } : chats, fresh: home.fresh, requests: home.requests, offline: false });
      this.soon();
    } catch (error) {
      this.set({ status: this.state.status === 'ready' ? 'ready' : 'failed', offline: error instanceof ChatError && error.status === 0 });
    }
  };
  private touch = () => {
    const idle = Date.now() - this.touched > 120_000;
    this.touched = Date.now();
    if (idle) this.soon(0);
  };
  private woke = () => { if (document.visibilityState === 'visible' && this.state.status === 'ready') { this.touched = Date.now(); this.soon(0); } };
  /** Often while people talk, rarely when nobody does, never when hidden: every question wakes the database. */
  private soon(wait?: number) {
    if (this.timer) clearTimeout(this.timer);
    if (!this.running || document.visibilityState === 'hidden') return;
    const idle = Date.now() - this.touched;
    this.timer = setTimeout(this.ask, wait ?? (idle > 600_000 ? 30_000 : idle > 120_000 ? 10_000 : Date.now() - this.stirred < 30_000 ? 1500 : 3000));
  }
  private ask = async () => {
    this.asking?.abort();
    const asking = new AbortController();
    this.asking = asking;
    const openId = this.state.openId;
    try {
      const news = await chatApi.sync(this.cursor, openId, asking.signal);
      if (asking.signal.aborted) return;
      this.take(news, openId);
    } catch (error) {
      if (asking.signal.aborted) return;
      if (error instanceof ChatError && error.status === 0) this.set({ offline: true });
      if (error instanceof ChatError && error.status === 401) return;
      this.soon(8000);
      return;
    }
    this.soon();
  };
  private take(news: ChatSync, openId: string | null) {
    this.cursor = news.cursor;
    if (this.state.offline) { this.set({ offline: false }); if (openId) void this.refill(openId); }
    if (news.messages?.length || news.chats?.some(({ unread }) => unread) || news.typing?.some(({ people }) => people.length)) this.stirred = Date.now();
    if (news.chats || news.goneChats || news.typing || news.here) {
      const chats = { ...this.state.chats };
      for (const chat of news.chats ?? []) chats[chat.id] = this.mineFirst(chat);
      // Somebody who still asks me is not in the list, but I may be looking at what they wrote.
      const asks = (id: string) => (news.requests ?? this.state.requests).some((one) => one.kind === 'CHAT' && one.id === id);
      const gone = (news.goneChats ?? []).filter((id) => id !== openId || !asks(id));
      for (const id of gone) delete chats[id];
      for (const { chatId, people } of news.typing ?? []) if (chats[chatId]) chats[chatId] = { ...chats[chatId], typing: people };
      for (const chat of Object.values(chats)) if (chat.typing.length) this.forgetTyping(chat.id);
      if (news.here) for (const chat of Object.values(chats)) {
        const now = chat.person && news.here.find(({ id }) => id === chat.person!.id);
        if (now) chats[chat.id] = { ...chat, person: { ...chat.person!, here: now.here, lastHere: now.lastHere } };
      }
      const details = news.here ? Object.fromEntries(Object.entries(this.state.details).map(([id, one]) => [id, {
        ...one, members: one.members.map((member) => { const now = news.here!.find((person) => person.id === member.person.id); return now ? { ...member, here: now.here, lastHere: now.lastHere } : member; }),
      }])) : this.state.details;
      this.set({ chats, details, ...(openId && gone.includes(openId) && { openId: null }) });
      for (const chat of news.chats ?? []) if (this.state.details[chat.id]) void this.loadDetails(chat.id);
    }
    if (news.fresh) this.set({ fresh: news.fresh });
    if (news.requests) this.set({ requests: news.requests });
    if (openId && (news.messages || news.hidden)) this.room(openId, (room) => {
      // Reading old messages: new ones wait below, only known ones change.
      const known = new Set(room.messages.map(({ id }) => id));
      return { messages: mergeMessages(room.messages, room.newer ? (news.messages ?? []).filter(({ id }) => known.has(id)) : news.messages ?? [], news.hidden) };
    });
  }

  /** Somebody who closed their page while typing never says that they stopped. */
  private forgetTyping(id: string) {
    clearTimeout(this.quiet.get(id));
    this.quiet.set(id, setTimeout(() => { const chat = this.state.chats[id]; if (chat?.typing.length) this.set({ chats: { ...this.state.chats, [id]: { ...chat, typing: [] } } }); }, 8000));
  }

  /** Opens a chat; the address follows, so Back closes it again. */
  open = (id: string | null, seq?: number) => {
    if (this.state.openId === id && !seq) return;
    this.set({ openId: id });
    if (!id) return;
    this.stirred = Date.now();
    if (seq) void this.jumpTo(seq);
    else if (!this.state.rooms[id] || this.state.rooms[id].newer) void this.enter(id);
    else {
      this.room(id, ({ messages }) => ({ readSeq: last(messages), jump: null, loading: true }));
      void this.refill(id).finally(() => this.room(id, () => ({ loading: false })));
    }
    this.soon(400);
  };
  /** A chat with somebody, whether or not we ever talked. */
  openWith = async (who: OpenWho) => {
    const { chat } = await chatApi.open(who);
    this.chat(chat);
    this.open(chat.id);
    return chat;
  };
  private enter = async (id: string) => {
    this.room(id, () => NEW_ROOM);
    try {
      const page = await chatApi.messages(id);
      this.room(id, (room) => ({ messages: mergeMessages(room.messages, page.messages), older: page.older, newer: page.newer, readSeq: page.readSeq, loading: false }));
    } catch (error) {
      if (error instanceof ChatError && (error.status === 403 || error.status === 404)) { this.set({ openId: null }); return; }
      this.room(id, () => ({ loading: false, failed: true }));
    }
  };
  /** Tries again after a chat did not load. */
  reload = (id: string) => this.enter(id);
  /** Whatever was said while this chat was closed or the line was down. */
  private refill = async (id: string) => {
    const from = last(this.state.rooms[id]?.messages ?? []);
    const page = await chatApi.messages(id, { after: Math.max(0, from - 20) }).catch(() => null);
    if (page?.newer) await this.enter(id);
    else if (page) this.room(id, (room) => ({ messages: mergeMessages(room.messages, page.messages) }));
  };
  loadOlder = async (id: string) => {
    const room = this.state.rooms[id];
    if (!room?.older || room.loading) return;
    this.room(id, () => ({ loading: true }));
    const page = await chatApi.messages(id, { before: room.messages[0]?.seq ?? 0 }).catch(() => null);
    this.room(id, (now) => ({ loading: false, ...(page && { messages: mergeMessages(now.messages, page.messages), older: page.older }) }));
  };
  loadNewer = async (id: string) => {
    const room = this.state.rooms[id];
    if (!room?.newer || room.loading) return;
    this.room(id, () => ({ loading: true }));
    const page = await chatApi.messages(id, { after: last(room.messages) }).catch(() => null);
    this.room(id, (now) => ({ loading: false, ...(page && { messages: mergeMessages(now.messages, page.messages), newer: page.newer }) }));
  };
  /** Shows one message, loading what is around it when it is not here yet. */
  jumpTo = async (seq: number) => {
    const id = this.state.openId;
    if (!id) return;
    const jump = { seq, n: ++this.jumps };
    if (this.state.rooms[id]?.messages.some((message) => message.seq === seq)) { this.room(id, () => ({ jump })); return; }
    this.room(id, () => ({ loading: true }));
    const page = await chatApi.messages(id, { around: seq }).catch(() => null);
    this.room(id, (room) => page ? { messages: mergeMessages(room.messages.filter(({ state }) => state), page.messages), older: page.older, newer: page.newer, readSeq: page.readSeq, loading: false, failed: false, jump } : { loading: false, failed: !room.messages.length });
  };
  toEnd = async (id: string) => { if (this.state.rooms[id]?.newer) await this.enter(id); };

  /** Shows it at once, then sends it. */
  send = async (id: string, draft: Draft): Promise<void> => {
    const me = this.state.me;
    if (!me || !this.state.chats[id]) return;
    const clientId = crypto.randomUUID();
    if (draft.sendAt) {
      await chatApi.send(id, { clientId, text: draft.text, silent: draft.silent, sendAt: draft.sendAt });
      this.draft(id, '');
      if (this.state.details[id]) void this.loadDetails(id);
      return;
    }
    const at = new Date().toISOString();
    const reply = draft.replyTo;
    const shown: Shown = {
      id: clientId, chatId: id, seq: Number.MAX_SAFE_INTEGER, clientId, kind: draft.voice ? 'VOICE' : draft.poll ? 'POLL' : 'TEXT', author: me, mine: true, text: draft.text, at, editedAt: null, gone: false,
      replyTo: reply ? { id: reply.id, seq: reply.seq, author: reply.author, text: reply.text, kind: reply.kind, image: reply.files.find(({ type }) => type.startsWith('image/'))?.url ?? null, gone: reply.gone } : null,
      forwardedFrom: null,
      files: (draft.files ?? []).map(({ file, width, height }, index) => ({ id: `${clientId}-${index}`, name: file.name, type: file.type, bytes: file.size, url: URL.createObjectURL(file), width: width ?? null, height: height ?? null })),
      voice: draft.voice ? { url: URL.createObjectURL(draft.voice.file), seconds: draft.voice.seconds, wave: draft.voice.wave } : null,
      poll: draft.poll ? { question: draft.poll.question, options: draft.poll.options.map((text) => ({ text, votes: 0, mine: false, who: [] })), hidden: draft.poll.hidden, many: draft.poll.many, quiz: draft.poll.quiz ? { right: null, why: null } : null, closed: false, total: 0 } : null,
      service: null, card: null, reactions: [], pinned: false, silent: Boolean(draft.silent), mentions: [], read: false, state: 'sending',
    };
    this.pending.set(clientId, draft);
    await this.toEnd(id);
    this.room(id, (room) => ({ messages: [...room.messages, shown], readSeq: Math.max(room.readSeq, last(room.messages)) }));
    this.draft(id, '');
    this.chat({ ...this.state.chats[id], movedAt: at, last: { id: clientId, text: draft.text, kind: shown.kind, author: me, mine: true, at, read: false, service: null, files: shown.files.length, image: null } });
    await this.deliver(id, clientId);
  };
  private pending = new Map<string, Draft>();
  private mark = (id: string, clientId: string, change: Partial<Shown>) => this.room(id, (room) => ({ messages: room.messages.map((message) => (message.state && message.clientId === clientId ? { ...message, ...change } : message)) }));
  private queue = new Map<string, Promise<void>>();
  /** One after the other in each chat, so they arrive in the order they were written. */
  private deliver(id: string, clientId: string) {
    const next = (this.queue.get(id) ?? Promise.resolve()).then(() => this.deliverOne(id, clientId));
    this.queue.set(id, next);
    return next;
  }
  private async deliverOne(id: string, clientId: string) {
    const draft = this.pending.get(clientId);
    if (!draft) return;
    try {
      const files: string[] = [];
      const parts = draft.files ?? [];
      for (const [index, { file, width, height }] of parts.entries()) {
        const sent = await upload(id, file, { width, height }, (share) => this.mark(id, clientId, { progress: (index + share) / parts.length }));
        files.push(sent.id);
      }
      const voice = draft.voice && (await upload(id, draft.voice.file, { seconds: draft.voice.seconds, wave: draft.voice.wave })).id;
      const message = await chatApi.send(id, { clientId, text: draft.text || undefined, replyTo: draft.replyTo?.id, files: files.length ? files : undefined, voice, poll: draft.poll, silent: draft.silent });
      this.pending.delete(clientId);
      this.stirred = Date.now();
      if ('id' in message) this.room(id, (room) => ({ messages: mergeMessages(room.messages, [message]) }));
      this.soon(300);
    } catch (error) {
      this.mark(id, clientId, { state: 'failed', progress: undefined, why: error instanceof Error ? error.message : 'It didn’t go through.' });
    }
  }
  retry = (id: string, clientId: string) => { this.mark(id, clientId, { state: 'sending', why: undefined }); return this.deliver(id, clientId); };
  drop = (id: string, clientId: string) => { this.pending.delete(clientId); this.room(id, (room) => ({ messages: room.messages.filter((message) => !(message.state && message.clientId === clientId)) })); };

  /** Changes messages here first; the server's answer replaces it, a refusal puts it back. */
  act = async (action: MessageAction) => {
    const id = this.state.openId;
    const before = id ? this.state.rooms[id]?.messages : undefined;
    const ids = 'messageId' in action ? [action.messageId] : 'messageIds' in action ? action.messageIds : [];
    const me = this.state.me!;
    if (id) this.room(id, (room) => ({
      messages: room.messages.flatMap((message): Shown[] => {
        if (message.state || !ids.includes(message.id)) return [message];
        if (action.action === 'edit') return [{ ...message, text: action.text, editedAt: new Date().toISOString() }];
        if (action.action === 'pin') return [{ ...message, pinned: action.on }];
        if (action.action === 'delete') return action.everyone ? [{ ...message, gone: true, text: '', files: [], voice: null, poll: null, reactions: [] }] : [];
        if (action.action === 'react') {
          const others = message.reactions.filter(({ emoji }) => emoji !== action.emoji);
          const now = message.reactions.find(({ emoji }) => emoji === action.emoji) ?? { emoji: action.emoji, count: 0, mine: false, who: [] };
          if (now.mine === action.on) return [message];
          const next = { ...now, count: now.count + (action.on ? 1 : -1), mine: action.on, who: action.on ? [me, ...now.who].slice(0, 3) : now.who.filter((person) => person.id !== me.id) };
          return [{ ...message, reactions: next.count ? (now.count ? message.reactions.map((one) => (one.emoji === next.emoji ? next : one)) : [...others, next]) : others }];
        }
        if (action.action === 'vote' && message.poll) {
          const { poll } = message;
          const first = !poll.options.some(({ mine }) => mine);
          return [{ ...message, poll: { ...poll, total: poll.total + (first && action.options.length ? 1 : !first && !action.options.length ? -1 : 0), options: poll.options.map((option, index) => ({ ...option, mine: action.options.includes(index), votes: option.votes - Number(option.mine) + Number(action.options.includes(index)) })) } }];
        }
        return [message];
      }),
    }));
    this.stirred = Date.now();
    try {
      const answer = await chatApi.act(action);
      if (id && answer.messages) this.room(id, (room) => ({ messages: mergeMessages(room.messages, answer.messages!) }));
      for (const { chatId, message } of answer.sent ?? []) if (this.state.rooms[chatId] && !this.state.rooms[chatId].newer) this.room(chatId, (room) => ({ messages: mergeMessages(room.messages, [message]) }));
      if (id && this.state.details[id] && ['pin', 'send-now', 'unschedule', 'delete'].includes(action.action)) void this.loadDetails(id);
      this.soon(300);
      return answer;
    } catch (error) {
      if (id && before) this.room(id, (room) => ({ messages: mergeMessages(room.messages.filter((message) => message.state || !ids.includes(message.id)), before.filter((message) => ids.includes(message.id))) }));
      throw error;
    }
  };

  /** How I keep a chat: pinned, quiet, read, put away. */
  mine = async (id: string, patch: Omit<MyChatPatch, 'typing'>) => {
    const chat = this.state.chats[id];
    if (chat) {
      const { readSeq, clear, place, ...same } = patch;
      this.set({ chats: { ...this.state.chats, [id]: { ...chat, ...same, ...(place && { place }), ...(readSeq !== undefined && { unread: 0, markedUnread: false, mentioned: false }), ...(clear && { last: null, unread: 0 }) } } });
    }
    if (patch.clear) this.room(id, () => ({ messages: [], older: false, newer: false }));
    try {
      const answer = await chatApi.mine(id, patch);
      if (answer.chat && !('draft' in patch)) this.chat(answer.chat);
    } catch (error) {
      if (chat && this.state.chats[id]) this.chat(chat);
      throw error;
    }
  };
  private readTo = new Map<string, number>();
  /** Called while the end of the chat is on screen. */
  read = (id: string) => {
    const seq = last(this.state.rooms[id]?.messages ?? []);
    const chat = this.state.chats[id];
    if (!seq || !chat || document.visibilityState === 'hidden' || (seq <= (this.readTo.get(id) ?? 0) && !chat.unread && !chat.markedUnread)) return;
    this.readTo.set(id, seq);
    void this.mine(id, { readSeq: seq }).catch(() => this.readTo.delete(id));
  };
  typing = (id: string) => {
    this.stirred = Date.now();
    if (Date.now() - this.typingSent < 4000) return;
    this.typingSent = Date.now();
    void chatApi.mine(id, { typing: true }).catch(() => undefined);
  };
  /** Kept with the chat a moment after the last key, so it is there on the phone too. */
  draft = (id: string, text: string) => {
    const chat = this.state.chats[id];
    if (!chat || (chat.draft ?? '') === text) return;
    this.set({ chats: { ...this.state.chats, [id]: { ...chat, draft: text || null } } });
    clearTimeout(this.drafts.get(id));
    const timer = setTimeout(() => void chatApi.mine(id, { draft: text || null }).catch(() => undefined).finally(() => { if (this.drafts.get(id) === timer) this.drafts.delete(id); }), text ? 1200 : 0);
    this.drafts.set(id, timer);
  };

  loadDetails = async (id: string) => {
    const details = await chatApi.details(id).catch(() => null);
    if (details) this.set({ details: { ...this.state.details, [id]: details }, chats: { ...this.state.chats, [id]: this.mineFirst(details.chat) } });
  };
  group = async (id: string, action: GroupAction) => {
    const { details } = await chatApi.group(id, action);
    if (details) this.set({ details: { ...this.state.details, [id]: details }, chats: { ...this.state.chats, [id]: this.mineFirst(details.chat) } });
    else this.leaveBehind(id);
    this.soon(300);
  };
  /** Takes a chat off the page: left, deleted or gone. */
  leaveBehind = (id: string) => {
    const without = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));
    this.set({ chats: without(this.state.chats), rooms: without(this.state.rooms), openId: this.state.openId === id ? null : this.state.openId });
  };
  newGroup = async (group: Parameters<typeof chatApi.newGroup>[0]) => {
    const answer = await chatApi.newGroup(group);
    this.chat(answer.chat);
    this.open(answer.chat.id);
    return answer;
  };
  join = async (code: string) => {
    const answer = await chatApi.join(code);
    if (answer.chat) { this.chat(answer.chat); this.open(answer.chat.id); }
    return answer;
  };
  answer = async (request: ChatRequest, answer: RequestAnswer['answer']) => {
    const before = this.state.requests;
    this.set({ requests: before.filter((one) => !(one.id === request.id && one.person.id === request.person.id)) });
    try {
      const done = await chatApi.answer(request.id, { kind: request.kind, answer, ...(request.kind === 'JOIN' && { userId: request.person.id }) });
      if (done.chat) this.chat(done.chat);
      return done;
    } catch (error) {
      this.set({ requests: before });
      throw error;
    }
  };
}

export const chatStore = new ChatStore();

/** Reads one part of the chats; the component draws again only when that part changes. */
export function useChats<T>(pick: (state: ChatState) => T): T {
  return useSyncExternalStore(chatStore.subscribe, () => pick(chatStore.get()), () => pick(EMPTY));
}
