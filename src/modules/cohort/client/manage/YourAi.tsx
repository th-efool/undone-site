'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, Plus } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import { useToast } from '@/src/client/hooks/useToast';
import { ago } from '@/src/modules/social/shared/ago';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { AI_TOOLS, isConfig, type AiToolId, type AiToolSetup } from '@/src/shared/lib/aiTools';
import { KEY_CAN_LINES, managePath, type HistoryPage, type KeyAccess, type KeyCan, type RequestLine } from '@/src/modules/cohort/shared/manage';
import { Changes, Requests, Sure, Top, Waiting } from './parts';
import { useArea, useHead } from './useManage';
import styles from './Manage.module.css';

interface Keys { allowed: boolean; maxKeys: number; keys: { id: string; name: string; keyPrefix: string; lastUsedAt: string | null; live: KeyAccess | null }[] }
const PROMPTS: { key: string; title: string; line: string; needs: KeyCan; text: (title: string, id: string) => string }[] = [
  { key: 'feed', needs: 'edit', title: 'Make the feed smarter', line: 'Reads every piece and scores it again', text: (title, id) => `Work on my live Undone cohort “${title}” (id ${id}). Read every piece with read_teaching_scores. Judge each one against its own text: the twelve teaching scores, a rating from 1 to 5, whether it is a key idea, and a summary of one or two sentences. Change only what you would clearly judge differently, with score_cohort_pieces and dryRun first. Show me the biggest differences and your reasons, then save.` },
  { key: 'titles', needs: 'edit', title: 'Sharpen the lesson titles', line: 'Puts them into a draft for you', text: (title, id) => `Look at the lessons of my live Undone cohort “${title}” (id ${id}) with get_live_cohort. Rewrite the titles and descriptions that are vague, too long or alike, so that each says plainly what somebody learns. Put them into the draft with edit_cohort_lessons, then ask me to publish with ask_owner_to_confirm.` },
  { key: 'stop', needs: 'look', title: 'Where do people stop, and why?', line: 'Only looks, changes nothing', text: (title, id) => `Use get_cohort_stats and read_teaching_scores for my live Undone cohort “${title}” (id ${id}). Find the lessons where people go quiet, read what is in them, and tell me the likely reasons and what you would change first. Don’t change anything yet.` },
  { key: 'details', needs: 'edit', title: 'Write a better first impression', line: 'Title, short line, description', text: (title, id) => `Read my live Undone cohort “${title}” (id ${id}) with get_live_cohort. Suggest a better title, one short line, a description, what people will learn and good search words, true to what the lessons really hold. Show me your version next to mine. When I say yes, save it with edit_cohort_details.` },
];
const TELL: KeyCan[][] = [['look'], ['look', 'edit'], ['look', 'edit', 'people']];
const tellName = (can: KeyCan[]) => (can.includes('people') ? 'Looks, edits and looks after people' : can.includes('edit') ? 'Looks and edits' : 'Only looks');
const send = async <T,>(method: 'GET' | 'POST' | 'DELETE', body?: unknown): Promise<T> => {
  const response = await fetch(apiUrl('/api/notes/mcp/keys'), { method, credentials: 'include', ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? 'That didn’t work. Try again.');
  return data as T;
};

export function YourAi() {
  const { id, title } = useHead();
  const keys = useQuery({ queryKey: ['mcp-keys'], queryFn: () => send<Keys>('GET'), retry: 1 });
  const asked = useArea<{ requests: RequestLine[] }>('requests').data?.requests.filter((one) => one.key) ?? [];
  const done = useArea<HistoryPage>('history', { query: { via: 'claude' } }).data?.lines ?? [];
  const [connecting, setConnecting] = useState(false);
  const [ending, setEnding] = useState<Keys['keys'][number] | null>(null);
  const client = useQueryClient();
  const toast = useToast();
  const end = useMutation({ mutationFn: (keyId: string) => send('DELETE', { keyId }), onSuccess: async () => { setEnding(null); await client.invalidateQueries({ queryKey: ['mcp-keys'] }); toast.success('It has no way in any more.'); }, onError: (error) => toast.error(error.message) });
  const mine = keys.data?.keys.filter((key) => key.live && (!key.live.cohorts || key.live.cohorts.includes(id))) ?? [];
  const can = new Set(mine.flatMap((key) => key.live!.can));
  return (
    <>
      <Top title="Your AI" line="Let Claude, Codex, Antigravity, Cursor or any other AI tool do the long work. You see every change here and can take it back. It never publishes, archives, deletes or hands over by itself: it asks you." />
      <Requests all={asked} />
      {!keys.data ? <Waiting of={keys} /> : !keys.data.allowed ? (
        <section className={styles.box}><h2>Comes with a paid plan</h2><p className={styles.quiet}>Your AI connects with a key, and keys are part of Pro and above. Everything it can do, you can also do by hand on these pages.</p><Link className={styles.button} href="/settings/plans">See the plans</Link></section>
      ) : (
        <section className={styles.box}>
          <header><h2>{mine.length ? 'Connected' : 'Connect in two steps'}</h2>{mine.length > 0 && <button type="button" className={styles.small} onClick={() => setConnecting(true)}><Plus aria-hidden="true" />Another one</button>}</header>
          {mine.length ? (
            <ul className={styles.people}>{mine.map((key) => <li key={key.id}><div className={styles.person}><i className={styles.round} aria-hidden="true"><KeyRound /></i><span className={styles.who}><b>{key.name}</b><small>{tellName(key.live!.can)}{!key.live!.cohorts && ', in every cohort you run'}. {key.lastUsedAt ? `Used ${ago(key.lastUsedAt)}` : 'Not used yet'}</small></span><button type="button" className={styles.small} onClick={() => setEnding(key)}>Disconnect</button></div></li>)}</ul>
          ) : (
            <><ol className={styles.steps}><li>Pick your tool and what it may do.</li><li>Copy a few lines into it.</li></ol><button type="button" className={paper.main} onClick={() => setConnecting(true)}>Connect your AI</button></>
          )}
        </section>
      )}
      {keys.data?.allowed && (
        <section>
          <h2 className={styles.h2}>Ask it for something</h2>
          <ul className={styles.prompts}>{PROMPTS.map((prompt) => <li key={prompt.key} data-kind={prompt.key}><Copying text={prompt.text(title, id)}><b>{prompt.title}</b><small>{mine.length && !can.has(prompt.needs) ? 'Needs a key that may edit' : prompt.line}</small></Copying></li>)}</ul>
        </section>
      )}
      {done.length > 0 && <section className={styles.box}><header><h2>What it did</h2><Link href={managePath(id, 'history')}>All changes</Link></header><Changes lines={done.slice(0, 6)} /></section>}
      {connecting && keys.data && <ConnectSheet full={keys.data.keys.length >= keys.data.maxKeys} max={keys.data.maxKeys} onClose={() => setConnecting(false)} />}
      {ending && <Sure title={`Disconnect “${ending.name}”?`} yes="Disconnect" danger busy={end.isPending} onYes={() => end.mutate(ending.id)} onClose={() => setEnding(null)}><p className={paper.lead}>It loses its way in at once{!ending.live!.cohorts && ', in every cohort'}. What it changed stays.</p></Sure>}
    </>
  );
}

/** A button that copies, and says so for a moment. */
function Copying({ text, className, children }: { text: string; className?: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { toast.error('This browser doesn’t let us copy. Select the text yourself.'); } };
  return <button type="button" className={className} onClick={() => void copy()}><span>{children}</span>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}<span className={styles.unseen} role="status">{copied && 'Copied'}</span></button>;
}

function ConnectSheet({ full, max, onClose }: { full: boolean; max: number; onClose: () => void }) {
  const { id, title } = useHead();
  const [name, setName] = useState('');
  const [level, setLevel] = useState(1);
  const [only, setOnly] = useState(true);
  const [tool, setTool] = useState<AiToolId>('claude-code');
  const uses = AI_TOOLS.find((one) => one.id === tool)!;
  const called = tool === 'other' ? 'My AI' : uses.name;
  const client = useQueryClient();
  const make = useMutation({ mutationFn: () => send<{ secret: string }>('POST', { name: name.trim() || called, live: { can: TELL[level], cohorts: only ? [id] : null } }), onSuccess: () => client.invalidateQueries({ queryKey: ['mcp-keys'] }) });
  if (full && !make.data) return <PaperSheet title="No key left" size="medium" onClose={onClose}><p className={paper.lead}>Your plan has {max} keys and all are in use. End one you don’t need any more.</p><Link className={paper.main} href="/settings/plans?tab=mcp">See your keys</Link></PaperSheet>;
  if (make.data) {
    const url = `${window.location.origin}/api/cohort-builder/mcp`;
    const { steps, copy }: AiToolSetup = uses.setup(url, make.data.secret);
    return (
      <PaperSheet title={tool === 'other' ? 'Copy this into your tool' : `Copy this into ${uses.name}`} onClose={onClose} keep footer={<button type="button" className={paper.main} onClick={onClose}>Done</button>}>
        <ToolPick on={tool} onPick={setTool} />
        <p>{steps}</p>
        {copy.map(({ label, text }) => <div key={text} className={styles.snippet}>{label && <b>{label}</b>}<pre className={styles.code} tabIndex={0}>{text}</pre><Copying className={paper.soft} text={text}>{label ? `Copy the ${label.toLowerCase()}` : 'Copy'}</Copying></div>)}
        <p className={paper.quiet}>{copy.some(({ text }) => isConfig(text)) && 'If the file has other servers in it, add only the “undone” part beside them. '}The key is shown only now. Whoever has it can do what you allowed, so keep it to yourself.</p>
      </PaperSheet>
    );
  }
  return (
    <PaperSheet title="Connect your AI" onClose={onClose} onSubmit={() => make.mutate()} footer={<><p className={styles.problem} role="alert">{make.error?.message}</p><button type="submit" className={paper.main} disabled={make.isPending}>{make.isPending ? 'One moment…' : 'Make the key'}</button></>}>
      <ToolPick on={tool} onPick={setTool} />
      <div className={styles.doors} role="radiogroup" aria-label="What may it do?">{TELL.map((can, index) => { const last = KEY_CAN_LINES[can[can.length - 1]]; return <label key={last.title}><span><b>{index ? `${index === 1 ? 'Look and edit' : 'Also look after people'}` : last.title}</b><small>{last.line}</small></span><input type="radio" name="can" checked={level === index} onChange={() => setLevel(index)} /></label>; })}</div>
      <PaperToggle label={`Only “${title}”`} line={only ? 'It can’t see your other cohorts or your drafts' : 'Every cohort you run, and your drafts in the studio'} on={only} onChange={setOnly} />
      <label className={styles.field}><span>Name<small>So you know it again in the history</small></span><input value={name} placeholder={called} maxLength={60} onChange={(event) => setName(event.target.value)} /></label>
    </PaperSheet>
  );
}

function ToolPick({ on, onPick }: { on: AiToolId; onPick: (tool: AiToolId) => void }) {
  return (
    <label className={styles.field}><span>Your tool</span><select className={styles.select} value={on} onChange={(event) => onPick(event.target.value as AiToolId)}>{AI_TOOLS.map((tool) => <option key={tool.id} value={tool.id}>{tool.name}</option>)}</select></label>
  );
}
