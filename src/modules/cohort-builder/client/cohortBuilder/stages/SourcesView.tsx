'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, ClipboardPaste, Plus, Search, Upload, Link2, ArrowRight } from 'lucide-react';
import type { CohortAction, CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import type { EntityRef } from 'interaction-builder/core';
import type { YouTubeSearchItem } from '@/src/app/api/import/youtube/search/route';
import { extractYoutubeClient } from '@/src/client/lib/sourceExtractors/youtubeClientExtractor';
import { groupSourcesForDisplay, SourceGroupCard } from './SourceList';
import {
  FILE_ACCEPT,
  MAX_SOURCES,
  addFileSource,
  addLinkSource,
  addPlaylistVideos,
  addTextSource,
  parsePastedInput,
  type SourceOutcome,
} from './sourceIntake';
import { usePhone } from '../mobile/phone';
import cards from './MaterialStageView.module.css';
import styles from './SourcesView.module.css';

type Dispatch = (action: CohortAction, expected?: EntityRef[]) => Promise<boolean>;

/* -------------------------------------------------------------------------- */
/* Shared runner: one busy lock, one error line, one notice line per view.     */
/* -------------------------------------------------------------------------- */

export interface SourceRunner {
  busy: boolean;
  error: string | null;
  notice: string | null;
  setError: (message: string | null) => void;
  setNotice: (message: string | null) => void;
  /** Runs one task at a time; a second call while busy is ignored. */
  run: (task: () => Promise<SourceOutcome | void>) => Promise<SourceOutcome | void>;
}

export function useSourceRunner(): SourceRunner {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const lock = useRef(false);

  const run = useCallback(async (task: () => Promise<SourceOutcome | void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const outcome = await task();
      if (outcome) {
        if (outcome.error) setError(outcome.error);
        if (outcome.notice) setNotice(outcome.notice);
      }
      return outcome;
    } catch {
      setError('Something went wrong. Please try again.');
      return { ok: false };
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);

  return { busy, error, notice, setError, setNotice, run };
}

export function SourceMessages({ runner }: { runner: Pick<SourceRunner, 'error' | 'notice'> }) {
  return (
    <>
      <p className={styles.notice} role="status" aria-live="polite" hidden={!runner.notice}>
        {runner.notice}
      </p>
      {runner.error && (
        <p className={styles.error} role="alert">
          {runner.error}
        </p>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Upload button (PDF + plain text), used by Sources and Intake.               */
/* -------------------------------------------------------------------------- */

export interface FileUploadButtonProps {
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  label?: string;
}

export function FileUploadButton({ disabled, onFiles, label = 'Upload a file' }: FileUploadButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  return (
    <>
      <button
        type="button"
        className={styles.secondaryBtn}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        <Upload size={16} aria-hidden="true" />
        {label}
      </button>
      <label htmlFor={inputId} className={styles.srOnly}>
        Choose a PDF or text file
      </label>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        multiple
        className={styles.srOnly}
        tabIndex={-1}
        accept={FILE_ACCEPT}
        disabled={disabled}
        onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

/** Add files one after another, collecting a single summary for the user. */
export async function addFilesSequentially(
  dispatch: Dispatch,
  files: File[],
  currentCount: number
): Promise<SourceOutcome> {
  const errors: string[] = [];
  let added = 0;
  for (const file of files) {
    const outcome = await addFileSource(action => dispatch(action), file, currentCount + added);
    if (outcome.ok) added += 1;
    else if (outcome.error) errors.push(outcome.error);
  }
  if (errors.length) {
    return {
      ok: added > 0,
      error: errors.join(' '),
      notice: added > 0 ? `Added ${added} of ${files.length} files.` : undefined,
    };
  }
  return { ok: true, notice: added === 1 ? `Added “${files[0].name}”.` : `Added ${added} files.` };
}

/* -------------------------------------------------------------------------- */
/* Primary action footer.                                                      */
/* -------------------------------------------------------------------------- */

export interface SourcesFooterProps {
  /** Plain label for the primary button, e.g. "Build my cohort". */
  label: string;
  /** When set, the primary button is disabled and this sentence explains why. */
  disabledReason?: string | null;
  busy?: boolean;
  onPrimary: () => void;
  /** Optional low-emphasis escape hatch shown under the reason. */
  secondary?: { label: string; onClick: () => void } | null;
}

export function SourcesFooter({ label, disabledReason, busy, onPrimary, secondary }: SourcesFooterProps) {
  const reasonId = useId();
  return (
    <footer className={styles.footer} data-solo={!disabledReason && !secondary ? 'true' : undefined}>
      <div className={styles.footerText}>
        {disabledReason ? (
          <p id={reasonId} className={styles.footerReason}>
            {disabledReason}
          </p>
        ) : null}
        {secondary && (
          <button type="button" className={styles.linkBtn} disabled={busy} onClick={secondary.onClick}>
            {secondary.label}
          </button>
        )}
      </div>
      <div data-dock="">
        <button
          type="button"
          className={styles.primaryBtn}
          disabled={Boolean(disabledReason) || busy}
          aria-describedby={disabledReason ? reasonId : undefined}
          onClick={onPrimary}
        >
          {label} <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    </footer>
  );
}

/* -------------------------------------------------------------------------- */
/* Find for me (YouTube discovery).                                            */
/* -------------------------------------------------------------------------- */

interface FindForMeProps {
  workspace: CohortWorkspace;
  dispatchAction: Dispatch;
  runner: SourceRunner;
  autoSearch: boolean;
}

function FindForMe({ workspace, dispatchAction, runner, autoSearch }: FindForMeProps) {
  const intent = (workspace.intent || '').trim();
  // The query stays local: editing it never touches the saved goal.
  const [editedQuery, setEditedQuery] = useState<string | null>(null);
  const query = editedQuery ?? intent;
  const [results, setResults] = useState<YouTubeSearchItem[]>([]);
  const [searchedFor, setSearchedFor] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [playlistVideoUrls, setPlaylistVideoUrls] = useState<Record<string, string[]>>({});
  const autoSearched = useRef<string | null>(null);
  const inputId = useId();
  const sources = workspace.sources ?? [];
  const atCapacity = sources.length >= MAX_SOURCES;

  const search = useCallback(async (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/import/youtube/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) {
        setResults([]);
        setSearchError("We couldn't search right now. Try again in a moment, or paste links above.");
        return;
      }
      const data = await res.json().catch(() => null);
      setResults(Array.isArray(data?.items) ? data.items : []);
    } catch {
      setResults([]);
      setSearchError("We couldn't search right now. Try again in a moment, or paste links above.");
    } finally {
      setSearchedFor(q);
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (!autoSearch || !intent || autoSearched.current === intent) return;
    autoSearched.current = intent;
    // Defer so the search starts after this render commits.
    void Promise.resolve().then(() => search(intent));
  }, [autoSearch, intent, search]);

  const matchingSources = (item: YouTubeSearchItem) => {
    const urls = item.kind === 'playlist' ? new Set(playlistVideoUrls[item.id] ?? [item.url]) : new Set([item.url]);
    return sources.filter(s => s.input?.kind === 'youtube' && urls.has(s.input.url));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (!q) {
      setSearchError('Type what you want to learn, then search.');
      return;
    }
    // Only an explicit search with no saved goal records it as the goal.
    if (!intent) {
      const saved = await dispatchAction({ type: 'set_intent', intent: q });
      if (!saved) {
        setSearchError("We couldn't save your goal. Please try again.");
        return;
      }
    }
    autoSearched.current = q;
    await search(q);
  };

  const add = (item: YouTubeSearchItem) =>
    runner.run(async () => {
      if (atCapacity) return addLinkSource(a => dispatchAction(a), item.url, sources.length);
      if (item.kind === 'playlist') {
        const res = await fetch(`/api/import/youtube/metadata?url=${encodeURIComponent(item.url)}`).catch(() => null);
        if (res && !res.ok) {
          const body = await res.json().catch(() => null);
          if (res.status === 422 || body?.code === 'YOUTUBE_NOT_EMBEDDABLE') {
            return {
              ok: false,
              error:
                "None of the videos in this playlist can be played inside Undone (their owners turned off embedding). Try a different playlist.",
            };
          }
        }
        const meta = res?.ok ? await res.json().catch(() => null) : null;
        if (meta?.isPlaylist && Array.isArray(meta.videos) && meta.videos.length > 0) {
          const result = await addPlaylistVideos(a => dispatchAction(a), {
            title: meta.title || item.title,
            videos: meta.videos,
            skippedUnembeddable: meta.skippedUnembeddableCount ?? 0,
            currentCount: sources.length,
          });
          if (result.ok) setPlaylistVideoUrls(prev => ({ ...prev, [item.id]: result.addedUrls }));
          return result;
        }
      }
      let extraction;
      try {
        extraction = await extractYoutubeClient(item.url, { title: item.title });
      } catch {
        // The server fetches the video itself when the browser cannot.
      }
      const ok = await dispatchAction({
        type: 'add_youtube_source',
        url: item.url,
        label: item.title,
        mode: 'video_observation',
        ...(extraction ? { extraction } : {}),
      });
      return ok ? { ok: true } : { ok: false, error: "We couldn't add that video. Please try again." };
    });

  const remove = (item: YouTubeSearchItem) =>
    runner.run(async () => {
      for (const source of matchingSources(item)) {
        if (!(await dispatchAction({ type: 'remove_source', sourceId: source.id }))) {
          return { ok: false, error: "We couldn't remove that. Please try again." };
        }
      }
      return { ok: true };
    });

  return (
    <section className={styles.find} aria-labelledby={`${inputId}-heading`}>
      <h2 id={`${inputId}-heading`}>Find for me</h2>
      <p className={styles.help}>We’ll look for free videos and playlists that match your goal. Add the ones you like.</p>
      <form className={styles.searchRow} onSubmit={handleSubmit} role="search">
        <label htmlFor={inputId} className={styles.srOnly}>
          What do you want to learn?
        </label>
        <input
          id={inputId}
          type="search"
          value={query}
          placeholder="What do you want to learn?"
          disabled={searching}
          onChange={e => setEditedQuery(e.target.value)}
        />
        <button type="submit" className={styles.secondaryBtn} disabled={searching || !query.trim()}>
          <Search size={16} aria-hidden="true" />
          {searching ? 'Searching…' : 'Search'}
        </button>
      </form>

      {searchError && (
        <p className={styles.error} role="alert">
          {searchError}
        </p>
      )}

      {searching && results.length === 0 && (
        <ul className={styles.skeletonGrid} aria-hidden="true">
          {Array.from({ length: 3 }, (_, i) => (
            <li key={i} className={styles.skeletonCard} />
          ))}
        </ul>
      )}

      {results.length > 0 && (
        <ul className={cards.sources} aria-label={`Videos and playlists for ${searchedFor ?? query}`} aria-busy={searching}>
          {results.map(item => {
            const added = matchingSources(item).length > 0;
            const isPlaylist = item.kind === 'playlist';
            return (
              <li key={item.id} className={`${cards.sourceItem} ${isPlaylist ? cards.playlistCard : ''}`}>
                <div className={cards.thumbWrap}>
                  {item.thumbnailUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img className={cards.thumbnail} src={item.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <span className={cards.fileIcon} aria-hidden="true">
                      ▶
                    </span>
                  )}
                  <span className={`${cards.typeBadge} ${isPlaylist ? cards.playlistBadge : ''}`}>
                    {isPlaylist ? '▶ PLAYLIST' : 'VIDEO'}
                  </span>
                </div>
                <div className={cards.cardBody}>
                  <small>{item.channelTitle}</small>
                  <h3>{item.title}</h3>
                </div>
                <div className={styles.resultFooter}>
                  {added ? (
                    <button
                      type="button"
                      className={styles.addedBtn}
                      disabled={runner.busy}
                      aria-label={`Remove ${item.title}`}
                      onClick={() => void remove(item)}
                    >
                      <Check size={15} aria-hidden="true" /> Added
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.addBtn}
                      disabled={runner.busy || atCapacity}
                      aria-label={`Add ${item.title}`}
                      onClick={() => void add(item)}
                    >
                      <Plus size={15} aria-hidden="true" /> Add
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {searchedFor && !searching && results.length === 0 && !searchError && (
        <p className={styles.empty}>
          Nothing came up for “{searchedFor}”. Try fewer or simpler words, or paste your own links above.
        </p>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Sources view.                                                               */
/* -------------------------------------------------------------------------- */

export interface SourcesViewProps {
  workspace: CohortWorkspace;
  dispatchAction: Dispatch;
  /**
   * `have_material` leads with the paste box; `find` opens "Find for me" and
   * searches the saved goal straight away.
   */
  mode?: 'have_material' | 'find';
}

const BUILD_STEPS = ['goal_setup', 'material_input', 'chat', 'review', 'discovery'];

export function SourcesView({ workspace, dispatchAction, mode = 'have_material' }: SourcesViewProps) {
  const runner = useSourceRunner();
  const phone = usePhone();
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  const [dragging, setDragging] = useState(false);
  const [findRequested, setFindOpen] = useState(false);
  const findOpen = findRequested || mode === 'find';
  const pasteId = useId();
  const hintId = useId();
  const sources = workspace.sources ?? [];
  const groups = groupSourcesForDisplay(sources);
  const atCapacity = sources.length >= MAX_SOURCES;
  const dispatch = (action: CohortAction) => dispatchAction(action);
  const intent = (workspace.intent || '').trim();

  const submitPaste = () =>
    runner.run(async () => {
      const parsed = parsePastedInput(draft);
      if (parsed.kind === 'empty') return { ok: false, error: 'Paste a link or some text first.' };
      if (parsed.kind === 'text') {
        const outcome = await addTextSource(dispatch, parsed.text, sources.length);
        if (outcome.ok) {
          setDraft('');
          return { ok: true, notice: 'Added your text.' };
        }
        return outcome;
      }
      const errors: string[] = parsed.invalid.map(token => `“${token}” doesn't look like a public web link.`);
      const notices: string[] = [];
      const failed: string[] = [...parsed.invalid];
      let count = sources.length;
      for (const link of parsed.links) {
        const outcome = await addLinkSource(dispatch, link, count);
        if (outcome.ok) {
          count += 1;
          if (outcome.notice) notices.push(outcome.notice);
        } else {
          failed.push(link);
          if (outcome.error) errors.push(outcome.error);
        }
      }
      // Keep only what failed so the user can fix it and try again.
      setDraft(failed.join('\n'));
      const addedCount = parsed.links.length - (failed.length - parsed.invalid.length);
      if (!notices.length && addedCount > 0) {
        notices.push(addedCount === 1 ? 'Added your link.' : `Added ${addedCount} links.`);
      }
      return { ok: errors.length === 0, error: errors.join(' ') || undefined, notice: notices.join(' ') || undefined };
    });

  /** One tap on a phone instead of a long press. If the browser says no, the keyboard's own paste still works. */
  const pasteFromClipboard = async () => {
    const text = await navigator.clipboard?.readText().catch(() => '');
    if (text) setDraft(text);
    else pasteRef.current?.focus();
  };

  const addFiles = (files: File[]) => runner.run(() => addFilesSequentially(dispatchAction, files, sources.length));

  const removeSources = (ids: string[]) =>
    runner.run(async () => {
      for (const sourceId of ids) {
        if (!(await dispatchAction({ type: 'remove_source', sourceId }))) {
          return { ok: false, error: "We couldn't remove that. Please try again." };
        }
      }
      return { ok: true };
    });

  const canBuild = BUILD_STEPS.includes(workspace.journey?.step ?? 'material_input');
  const disabledReason = runner.busy
    ? 'Just a moment — we’re finishing your last step.'
    : sources.length === 0
      ? 'Add at least one link, file, or piece of text to build your cohort.'
      : !canBuild
        ? 'Your cohort is already being built from these sources.'
        : null;

  const build = () =>
    runner.run(async () => {
      const ok = await dispatchAction({ type: 'begin_material_processing' });
      return ok ? { ok: true } : { ok: false, error: "We couldn't start building. Please try again." };
    });

  const buildFromGoal =
    sources.length === 0 && intent && canBuild
      ? {
          label: 'No material? Build from my goal alone',
          onClick: () =>
            void runner.run(async () => {
              const ok = await dispatchAction({ type: 'start_goal_generation' });
              return ok ? { ok: true } : { ok: false, error: "We couldn't start building. Please try again." };
            }),
        }
      : null;

  return (
    <section className={styles.view} aria-label="Your sources">
      <header className={styles.header}>
        <p className={styles.eyebrow}>{intent || 'Your cohort'}</p>
        <h1>{mode === 'find' ? <>Find your <em>sources</em></> : <>Your <em>sources</em></>}</h1>
        <p className={styles.help}>
          We cut these into 60–240 s moments
        </p>
      </header>

      <form
        className={styles.pastePanel}
        data-dragging={dragging || undefined}
        onSubmit={event => {
          event.preventDefault();
          void submitPaste();
        }}
        onDragOver={event => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => {
          event.preventDefault();
          setDragging(false);
          const files = Array.from(event.dataTransfer.files ?? []);
          if (files.length) void addFiles(files);
        }}
      >
        <div className={styles.pasteBar}>
          <Link2 size={18} className={styles.pasteIcon} aria-hidden="true" />
          <label htmlFor={pasteId} className={styles.srOnly}>Paste a link or your notes</label>
          <textarea
            id={pasteId}
            ref={pasteRef}
            rows={1}
            value={draft}
            disabled={runner.busy || atCapacity}
            aria-describedby={hintId}
            placeholder="Paste a link or your notes"
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              // On a phone Enter is a new line; the Add button sits right there.
              if (!phone && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submitPaste();
              }
            }}
          />
          {phone && !draft && !runner.busy ? (
            <button
              type="button"
              className={`${styles.addSourceBtn} ${styles.pasteFromClipboard}`}
              disabled={atCapacity}
              onClick={() => void pasteFromClipboard()}
            >
              <ClipboardPaste size={17} aria-hidden="true" /> Paste
            </button>
          ) : (
            <button type="submit" className={styles.addSourceBtn} disabled={runner.busy || atCapacity || !draft.trim()}>
              {runner.busy ? 'Adding…' : 'Add'}
            </button>
          )}
        </div>
        <p id={hintId} className={atCapacity ? styles.hint : styles.srOnly}>
          {atCapacity
            ? `You’ve reached ${MAX_SOURCES} sources, the most a cohort can hold. Remove one to add another.`
            : 'YouTube videos and playlists, web articles, or plain text. Press Enter to add, Shift+Enter for a new line. You can also drop a PDF or text file here.'}
        </p>
        <div className={styles.pasteLinks}>
          <FileUploadButton disabled={runner.busy || atCapacity} onFiles={files => void addFiles(files)} />
          {!findOpen && (
            <button type="button" className={styles.secondaryBtn} onClick={() => setFindOpen(true)}>
              <Search size={16} aria-hidden="true" />
              Find for me
            </button>
          )}
        </div>
        <SourceMessages runner={runner} />
      </form>

      <section className={styles.added} aria-label="Added material">
        <h2>
          Your sources <span className={styles.count}>{sources.length}</span>
        </h2>
        {sources.length === 0 ? (
          <p className={styles.empty}>Nothing added yet. Anything you add shows up here.</p>
        ) : (
          <ul className={cards.sources}>
            {groups.map(group => (
              <SourceGroupCard
                key={group.kind === 'playlist' ? group.batchKey : group.source.id}
                group={group}
                busy={runner.busy}
                onRemoveSingle={id => void removeSources([id])}
                onRemovePlaylist={ids => void removeSources(ids)}
              />
            ))}
          </ul>
        )}
      </section>

      {findOpen && (
        <FindForMe workspace={workspace} dispatchAction={dispatchAction} runner={runner} autoSearch={mode === 'find'} />
      )}

      <SourcesFooter
        label={sources.length && !phone ? `${sources.length} ${sources.length === 1 ? 'source' : 'sources'} · Build my cohort` : 'Build my cohort'}
        busy={runner.busy}
        disabledReason={disabledReason}
        onPrimary={() => void build()}
        secondary={buildFromGoal}
      />
    </section>
  );
}
