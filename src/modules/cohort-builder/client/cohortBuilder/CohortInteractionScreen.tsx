'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, MessageCircle, Play, Sparkles, X } from 'lucide-react';
import { InteractionProvider } from '@/src/client/interaction/provider';
import { createInteractionStore, type InteractionTransport } from 'interaction-builder/client';
import { devLogger } from '@/src/shared/lib/dev-logger';
import {
  useWorkspaceConnection,
  useInteractionState,
  useDispatchAction,
  useWorkspaceMessages,
} from '@/src/client/interaction/hooks';
import { type CohortWorkspace, type CohortAction, planCohortAction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { isBuildComplete } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import type { EntityRef } from 'interaction-builder/core';
import { ThemeToggle } from '@/src/modules/landing/client/landing/Hero/components/ThemeToggle';
import { useTheme } from '@/src/client/hooks/useTheme';
import { ChatPane } from './ChatPane';
import { CohortWorkspacePane } from './CohortWorkspacePane';
import { playUrlFor } from './components/ReleasePanel';
import styles from './CohortBuilder.module.css';
import { REF_ART_BANDS } from './components/collagePieces';
import { createCohortTransport } from './transport';
import { PhoneProvider, sheetDrag, useKeyboardInset, usePhone } from './mobile/phone';
import { QuestSteps, QuestTopBar } from './mobile/QuestHeader';

interface AttachedEntity {
  entity: EntityRef;
  label: string;
}

interface CohortInteractionScreenProps {
  workspaceId: string;
  ownerId?: string;
  initialView: CohortWorkspace;
  initialRevision?: number;
  /** The request came from a phone, so the first paint can already use the phone layout. */
  phoneHint?: boolean;
}

interface InnerBuilderScreenProps {
  workspaceId: string;
  ownerId?: string;
  onRefreshWorkspace?: () => void;
}

/**
 * Wraps a transport so the screen can ask the store for a fresh server snapshot.
 * Closing the live event stream makes the store resnapshot (getWorkspace) and reopen it,
 * which is the store's own recovery path, so nothing is applied locally.
 * Commit events at or below the revision the view already holds lose their snapshot, so replaying
 * history (older events carried whole snapshots, newer ones may not) can never roll the view back.
 */
export function withSnapshotRefresh<View>(base: InteractionTransport<View>, initialRevision = 0): {
  transport: InteractionTransport<View>;
  refresh: () => void;
} {
  let restart: (() => void) | null = null;
  let heldRevision = initialRevision;
  const transport: InteractionTransport<View> = {
    ...base,
    openEvents(cursor, onEvent, onClose) {
      let closed = false;
      const guarded: typeof onEvent = (event) => {
        const e = event as { type?: string; revision?: number; payload?: { snapshot?: unknown } & Record<string, unknown> };
        if (e.type === 'workspace.committed' && e.revision !== undefined && e.payload?.snapshot !== undefined) {
          if (e.revision <= heldRevision) {
            const { snapshot: _stale, ...payload } = e.payload;
            return onEvent({ ...e, payload } as unknown as typeof event);
          }
          heldRevision = e.revision;
        }
        onEvent(event);
      };
      const closeBase = base.openEvents(cursor, guarded, () => {
        if (closed) return;
        closed = true;
        onClose();
      });
      restart = () => {
        if (closed) return;
        closed = true;
        closeBase();
        onClose();
      };
      return () => {
        closed = true;
        closeBase();
      };
    },
  };
  return { transport, refresh: () => restart?.() };
}

type ResumeTarget =
  | { kind: 'play'; label: string; url: string }
  | { kind: 'panel'; label: string }
  | { kind: 'open_review'; label: string };

function InnerBuilderScreen({ workspaceId, ownerId, onRefreshWorkspace }: InnerBuilderScreenProps) {
  const connection = useWorkspaceConnection();
  const state = useInteractionState<CohortWorkspace>();
  const messages = useWorkspaceMessages();
  const dispatchAction = useDispatchAction<CohortAction>();
  const [attachedEntity, setAttachedEntity] = useState<AttachedEntity | null>(null);
  const [pane, setPane] = useState<'chat' | 'workspace'>('workspace');
  // Layout-only: show the centered chat without touching the cohort's journey.
  const [chatFocus, setChatFocus] = useState(false);
  const [unreadChat, setUnreadChat] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const { theme, isDark } = useTheme();
  const phone = usePhone();

  useEffect(() => {
    const handleHighlight = () => {
      setChatFocus(false);
      setPane('workspace');
    };
    window.addEventListener('cohort:highlight-entity', handleHighlight);
    return () => {
      window.removeEventListener('cohort:highlight-entity', handleHighlight);
    };
  }, []);

  // Mobile shows one pane at a time: flag replies that land while the cohort pane is showing.
  const assistantCount = (messages ?? []).filter(message => (message as { role?: string }).role === 'assistant').length;
  const seenAssistantCount = useRef(assistantCount);
  useEffect(() => {
    if (assistantCount > seenAssistantCount.current && pane === 'workspace') setUnreadChat(true);
    seenAssistantCount.current = assistantCount;
  }, [assistantCount, pane]);

  const showPane = useCallback((next: 'chat' | 'workspace') => {
    setPane(next);
    if (next === 'chat') setUnreadChat(false);
  }, []);

  const view = state.view;
  const journeyStep = view?.journey?.step;
  // Each screen keeps its own scrapbook edges, cut from its reference art.
  // Only travel/language topics have edge art so far; other topics keep the general collage.
  const isTravel = /travel|trip|spain|spanish|language|abroad/i.test(view?.intent ?? '');
  // Every topic gets reference-style edges: travel keeps its per-screen sets, others share one topic set.
  const topicSet = /paint|draw|\bart\b|design|sketch|music|guitar|photo|craft|watercolou?r/i.test(view?.intent ?? '') ? 'topic-studio' : 'topic-learn';
  const edgeSet =
    pane === 'chat'
      ? 'ask'
      : journeyStep === 'processing'
        ? 'build'
        : journeyStep === 'ready'
          ? 'ready'
          : journeyStep === 'review'
          ? 'review'
          : journeyStep === 'published'
            ? 'live'
            : journeyStep === 'material_input' || journeyStep === 'discovery' || journeyStep === 'goal_setup'
              ? 'sources'
              : 'rec';
  const artSet = isTravel ? edgeSet : topicSet;
  const isRecommendationsSearching =
    journeyStep === 'recommendations' &&
    (!view?.recommendations ||
      view.recommendations.status === 'queued' ||
      view.recommendations.status === 'running');

  const isChatStep = journeyStep === 'chat' || isRecommendationsSearching;
  const isCenteredChat = isChatStep || chatFocus;
  const sheetOpen = phone && !isCenteredChat && pane === 'chat';
  useKeyboardInset(phone && (isCenteredChat || pane === 'chat'));

  useEffect(() => {
    if (!sheetOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPane('workspace');
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [sheetOpen]);

  const [layoutAnnouncement, setLayoutAnnouncement] = useState('');
  const prevCenteredRef = useRef(isCenteredChat);

  useEffect(() => {
    if (prevCenteredRef.current !== isCenteredChat) {
      setLayoutAnnouncement(isCenteredChat ? 'Showing the chat' : 'Cohort panel opened');
      prevCenteredRef.current = isCenteredChat;
    }
  }, [isCenteredChat]);

  const releasedCohortId =
    view?.release?.status === 'released' ? (view.release.receipt?.cohortId ?? view.release.cohortId) : undefined;
  const buildComplete = Boolean(view && view.lessons.length > 0 && isBuildComplete(view));

  // One obvious way back whenever the chat covers the cohort.
  let resumeTarget: ResumeTarget | null = null;
  if (isCenteredChat && view) {
    if (releasedCohortId) resumeTarget = { kind: 'play', label: 'Start learning', url: playUrlFor(releasedCohortId) };
    else if (chatFocus && (journeyStep === 'ready' || journeyStep === 'review')) {
      resumeTarget = { kind: 'panel', label: journeyStep === 'ready' ? 'Launch' : 'Resume review' };
    } else if (journeyStep === 'chat' && buildComplete) resumeTarget = { kind: 'open_review', label: 'Resume review' };
    else if (chatFocus && !isChatStep) resumeTarget = { kind: 'panel', label: 'Back to your cohort' };
  }

  const resume = async () => {
    if (!resumeTarget) return;
    setResumeError(null);
    if (resumeTarget.kind === 'play') {
      window.location.assign(resumeTarget.url);
      return;
    }
    if (resumeTarget.kind === 'open_review') {
      const opened = await dispatchAction({ type: 'open_review' });
      if (!opened) {
        setResumeError('Couldn’t open the review just now. Please try again.');
        return;
      }
    }
    setChatFocus(false);
    showPane('workspace');
  };

  const stage = view
    ? view.processing.status === 'processing' ||
      view.processing.status === 'queued' ||
      (view.processing.status as string) === 'running'
      ? 'processing'
      : isCenteredChat
      ? 'chat'
      : view.lessons.length > 0 || (view.release && view.release.status !== 'draft')
      ? 'review'
      : 'material'
    : 'material';

  return (
    <div
      id="main-content"
      className={styles.page}
      data-theme={theme}
      data-layout={isCenteredChat ? 'centered' : 'split'}
      data-variant={stage}
      data-pane={pane}
    >
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {layoutAnnouncement}
      </div>
      {isRecommendationsSearching && (
        // The search wait runs in the chat layout, which has no canvas; give it its own reference edges.
        <div className={styles.searchArt} aria-hidden="true">
          {(['l', 'r'] as const).map(side => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={side}
              className={side === 'l' ? styles.refArtLeft : styles.refArtRight}
              src={`/images/creation/ref-art/${isTravel ? 'search' : topicSet}-${side}.webp`}
              alt=""
              style={{ width: `calc(${REF_ART_BANDS[isTravel ? 'search' : topicSet][side]} / 1536 * 100vw)` }}
            />
          ))}
        </div>
      )}
      {/* One way into the assistant; the chat closes itself, so no separate "Cohort" button. */}
      {!isCenteredChat && pane !== 'chat' && (
        <nav className={styles.paneNavigation} aria-label="Builder views">
          <button
            type="button"
            onClick={() => showPane('chat')}
            aria-label={unreadChat ? 'Ask Undone, new reply' : 'Ask Undone'}
          >
            {phone ? <Sparkles size={19} strokeWidth={2} aria-hidden="true" /> : <MessageCircle size={17} strokeWidth={2.2} aria-hidden="true" />}
            Ask Undone
            {unreadChat && <span className={styles.unreadDot} aria-hidden="true" />}
          </button>
        </nav>
      )}

      {sheetOpen && <div className={styles.sheetBackdrop} aria-hidden="true" onClick={() => showPane('workspace')} />}

      <aside
        className={styles.rail}
        aria-label={isCenteredChat ? 'Conversational cohort planning' : 'Creation conversation'}
        data-sheet={isCenteredChat ? undefined : ''}
        {...(sheetOpen ? { role: 'dialog', 'aria-modal': true } : {})}
      >
        {phone && isCenteredChat && <QuestTopBar />}
        {phone && isRecommendationsSearching && <QuestSteps current={0} />}
        <header
          className={styles.brandHeader}
          aria-label={isCenteredChat ? 'Plan chat header' : undefined}
          {...(sheetOpen ? sheetDrag(() => showPane('workspace')) : {})}
        >
          <Link className={styles.brand} href="/" aria-label="Undone home">
            <Image
              src={isDark ? '/undone-logo-dark.svg' : '/undone-logo-transparent.svg'}
              width={42}
              height={42}
              alt=""
              priority
            />
            <span>
              <strong>UNDONE</strong>
              <em>For a more curious you.</em>
            </span>
          </Link>
          {isCenteredChat ? (
            <div className={styles.tools}>
              <ThemeToggle />
              <Link href="/home" className={styles.account} aria-label="Open your account">
                Y
              </Link>
            </div>
          ) : (
            <>
            <span className={styles.sheetTitle}>Ask Undone</span>
            <button
              type="button"
              className={styles.railToggle}
              onClick={() => showPane('workspace')}
              aria-label="Close Ask Undone"
            >
              <X size={19} />
            </button>
            </>
          )}
        </header>

        {resumeTarget && (
          <div className={styles.resumeBar} role="region" aria-label="Your cohort">
            <p>
              {resumeTarget.kind === 'play'
                ? 'Your cohort is live.'
                : buildComplete
                  ? 'Your cohort is built and waiting for you.'
                  : 'Your cohort is still here, just as you left it.'}
            </p>
            <button type="button" className={styles.resumeBtn} onClick={() => void resume()}>
              {resumeTarget.label}
              {resumeTarget.kind === 'play' ? <Play size={15} aria-hidden="true" /> : <ArrowRight size={15} aria-hidden="true" />}
            </button>
            {resumeError && (
              <p className={styles.disabledReason} role="alert">
                {resumeError}
              </p>
            )}
          </div>
        )}

        <ChatPane
          attachedEntity={attachedEntity}
          onClearAttachedEntity={() => setAttachedEntity(null)}
          connection={connection}
        />
      </aside>

      {!isCenteredChat && (
        <div className={styles.canvas}>
          <div className={styles.collage} aria-hidden="true" data-screen={edgeSet} data-art="reference">
            {(['l', 'r'] as const).map(side => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`${edgeSet}-${side}`}
                className={side === 'l' ? styles.refArtLeft : styles.refArtRight}
                src={`/images/creation/ref-art/${artSet}-${side}.webp`}
                alt=""
                style={{ width: `calc(${REF_ART_BANDS[artSet][side]} / 1536 * 100vw)` }}
              />
            ))}
          </div>
          {phone ? <QuestTopBar /> : (
          <header className={styles.canvasHeader} aria-label="Cohort toolbar">
            <Link className={styles.canvasBrand} href="/" aria-label="Undone home">
              <Image
                src={isDark ? '/undone-logo-dark.svg' : '/undone-logo-transparent.svg'}
                width={40}
                height={40}
                alt=""
              />
              <span>
                <strong>UNDONE</strong>
                <em>For a more curious you.</em>
              </span>
            </Link>
            <div className={styles.tools}>
              <button
                type="button"
                className={styles.closePanelButton}
                onClick={() => {
                  setChatFocus(true);
                  showPane('chat');
                }}
                aria-label="Hide cohort panel and show chat"
                title="Hide this panel and show the chat. Nothing is lost."
              >
                <X size={16} />
              </button>
              <ThemeToggle />
              <Link href="/home" className={styles.account} aria-label="Open your account">
                Y
              </Link>
            </div>
          </header>
          )}

          <div className={styles.canvasContent}>
            <CohortWorkspacePane
              workspaceId={workspaceId}
              ownerId={ownerId}
              onNavigateToDestination={url => window.location.assign(url)}
              onReturnToChat={() => {
                setChatFocus(true);
                showPane('chat');
              }}
              onAskUndone={() => showPane('chat')}
              onReleased={() => onRefreshWorkspace?.()}
              onSelectLessonForChat={attached => {
                setAttachedEntity(attached);
                showPane('chat');
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function CohortInteractionScreen({
  workspaceId,
  initialView,
  initialRevision,
  ownerId,
  phoneHint,
}: CohortInteractionScreenProps) {
  const logger = useMemo(() => devLogger.scoped('CohortInteractionScreen'), []);
  const { data: session, status } = useSession();
  const refreshable = useMemo(() => withSnapshotRefresh(createCohortTransport(workspaceId), initialRevision), [workspaceId, initialRevision]);

  const store = useMemo(() => {
    logger.info(`Initializing interaction store for workspace ${workspaceId} at Rev #${initialRevision ?? 0}`);
    return createInteractionStore({
      workspaceId,
      initialView,
      initialRevision,
      transport: refreshable.transport,
      conflictResolution: 'rebase',
      plan: planCohortAction as unknown as Parameters<typeof createInteractionStore>[0]['plan'],
    });
  }, [workspaceId, initialView, initialRevision, refreshable, logger]);

  const identityLost =
    status === 'unauthenticated' ||
    (status === 'authenticated' && !!ownerId && session?.user?.id !== ownerId);

  useEffect(() => {
    if (identityLost) {
      logger.warn(`Identity lost or changed for workspace ${workspaceId}`);
      sessionStorage.removeItem('undone:cohort-intake');
    }
  }, [identityLost, workspaceId, logger]);

  if (identityLost) {
    const returnTo = typeof window !== 'undefined' ? window.location.pathname : '/';
    return (
      <main id="main-content" className={`${styles.page} ${styles.sessionPage}`}>
        <div className={styles.statePanel} role="alert">
          <h1>Your session changed. Sign in again to pick up your cohort.</h1>
          <p>Your cohort is saved. Sign in with the account that created it to pick up where you left off.</p>
          <a className={styles.resumeBtn} href={`/auth?returnTo=${encodeURIComponent(returnTo)}`}>
            Sign in <ArrowRight size={15} aria-hidden="true" />
          </a>
        </div>
      </main>
    );
  }

  return (
    <InteractionProvider
      key={`${ownerId}:${workspaceId}`}
      store={store}
    >
      <PhoneProvider hint={phoneHint}>
        <InnerBuilderScreen workspaceId={workspaceId} ownerId={ownerId} onRefreshWorkspace={refreshable.refresh} />
      </PhoneProvider>
    </InteractionProvider>
  );
}
