'use client';
import { useFailureToast } from '@/src/client/hooks/useFailureToast';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ArrowUp, BookOpen, Check, LoaderCircle, Paperclip, RotateCcw, Square, X } from 'lucide-react';
import { useWorkspaceMessages, useSendMessage, useInteractionState, useDispatchAction } from '@/src/client/interaction/hooks';
import type { CohortAction, CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { useComposerAttachments, AttachmentTray } from '@/src/client/components/global/Composer';
import { useAssistantActivity, type AssistantTurnView } from './useAssistantActivity';
import { sourceAttachmentAction } from './source-attachment-action';
import { stageSuggestions } from './chat-suggestions';
import { buildVariedSearchSummary } from './chat-progress-variations';
import type { EntityRef } from 'interaction-builder/core';
import styles from './CohortBuilder.module.css';
import { usePhone } from './mobile/phone';
import { SearchingHero } from './components/SearchingHero';
import { ProcessingChecklist } from './stages/ProcessingChecklist';
import dynamic from 'next/dynamic';
import { ChatMarkdown as StaticChatMarkdown } from './components/ChatMarkdown';

const DynamicChatMarkdown = dynamic(
  () => import('./components/ChatMarkdown').then((m) => m.ChatMarkdown),
  {
    loading: () => <span className="opacity-60 text-sm">...</span>,
  }
);

const ChatMarkdown = typeof process !== 'undefined' && process.env.NODE_ENV === 'test' ? StaticChatMarkdown : DynamicChatMarkdown;

interface AttachedEntity {
  entity: EntityRef;
  label: string;
}

interface ChatPaneProps {
  attachedEntity: AttachedEntity | null;
  onClearAttachedEntity: () => void;
  connection?: string;
  /** Parent page layout. When omitted it is inferred the same way CohortInteractionScreen sets `data-layout`. */
  layout?: 'centered' | 'split';
}

export interface ChatProgressStep {
  id: string;
  label: string;
  state: 'pending' | 'running' | 'complete';
}

type EntityRefInput = { entity: EntityRef; label: string };

/**
 * Attachment-only sends still give the model a useful text line, but the transcript renders
 * these notes as attachment chips rather than as prose the user typed.
 */
export const ATTACHMENT_NOTE_PREFIX = 'Attached reference materials: ';
const LEGACY_ATTACHMENT_NOTE = /^I attached (?:.+ as reference material|\d+ reference materials for our study plan)\.$/;

export function isAttachmentNote(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith(ATTACHMENT_NOTE_PREFIX) || LEGACY_ATTACHMENT_NOTE.test(trimmed);
}

export function buildAttachmentNote(labels: string[]): string {
  return `${ATTACHMENT_NOTE_PREFIX}${labels.join(', ')}`;
}

const SEND_FAILED_MESSAGE = 'Couldn’t send your message.';

/**
 * `sendMessage` has reported failure as `false`; newer stores may return `{ ok, error }` or throw.
 * Returns a user-facing reason when the result is a failure, otherwise null.
 */
export function sendFailureReason(result: unknown): string | null {
  if (result === true) return null;
  if (result && typeof result === 'object') {
    const record = result as { ok?: unknown; error?: unknown };
    if (record.ok === true) return null;
    if (record.ok === undefined && !record.error) return null;
    const error = record.error;
    if (error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string') {
      const message = (error as { message: string }).message;
      if (/\s/.test(message)) return message;
    }
    return SEND_FAILED_MESSAGE;
  }
  return SEND_FAILED_MESSAGE;
}

/** Detects when a user message in chat explicitly or implicitly asks to start/create a cohort or pick a starting branch. */
export function detectImplicitCohortStartAction(
  text: string,
  step: CohortWorkspace['journey'] extends { step: infer S } | undefined ? S | undefined : string | undefined
): CohortAction | null {
  if (step !== 'chat' && step !== 'recommendations') return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.endsWith('?')) return null;

  if (/\b(?:i\s+(?:already\s+)?have\s+(?:my\s+own\s+)?materials?|use\s+my\s+(?:own\s+)?(?:materials?|sources?|links?|files?))\b/i.test(trimmed)) {
    return { type: 'choose_starting_point', choice: 'have_material' };
  }

  if (/\b(?:find\s+materials?\s+for\s+me|start\s+with\s+a\s+goal)\b/i.test(trimmed)) {
    return { type: 'choose_starting_point', choice: 'find_material' };
  }

  if (
    /\b(?:create|start|build|make|launch|open)\s+(?:a\s+|an\s+|my\s+|our\s+|the\s+|own\s+)*(?:new\s+|custom\s+|own\s+)*(?:cohort|course|curriculum|studio)\b/i.test(trimmed) ||
    /\bcreate\s+my\s+own\b/i.test(trimmed) ||
    /\blet'?s\s+(?:start|build|create|make)\s+(?:it|this|one|a\s+cohort)\b/i.test(trimmed)
  ) {
    return { type: 'create_own_cohort' };
  }

  return null;
}

export function ChatStepChecklist({ steps, ariaLabel = 'Assistant progress steps' }: { steps: ChatProgressStep[]; ariaLabel?: string }) {
  return (
    <ol className={styles.chatStepChecklist} aria-label={ariaLabel}>
      {steps.map(item => (
        <li
          key={item.id}
          className={styles.chatStepItem}
          data-step-state={item.state}
          aria-current={item.state === 'running' ? 'step' : undefined}
        >
          <span className={styles.stepMarker} aria-hidden="true">
            {item.state === 'complete' ? (
              <Check size={10} strokeWidth={3} className={styles.stepCheckIcon} />
            ) : item.state === 'running' ? (
              <LoaderCircle size={12} strokeWidth={2.5} className={styles.stepSpinnerIcon} />
            ) : (
              <span className={styles.stepPendingDot} />
            )}
          </span>
          <span className={styles.stepLabel}>{item.label}</span>
        </li>
      ))}
    </ol>
  );
}

function AssistantAvatar() {
  return (
    <div className={styles.assistantSparkleWrapper} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/undone-logo.svg"
        alt=""
        aria-hidden="true"
        width={20}
        height={20}
        className={styles.assistantMark}
      />
    </div>
  );
}

function ThinkingDots() {
  return (
    <div className={styles.thinkingDots} aria-hidden="true">
      <span className={styles.dot} />
      <span className={styles.dot} />
      <span className={styles.dot} />
    </div>
  );
}

const isRunActive = (turn: AssistantTurnView) => turn.status === 'running' || turn.status === 'queued';

interface OptimisticMessage {
  localId: string;
  text: string;
  attachmentLabels: string[];
  /** User message ids already in the transcript when this send started; any new one replaces this bubble. */
  knownUserIds: Set<string>;
}

interface SendFailure {
  message: string;
  /** What Retry should do: re-run the composer send (optionally for a chip prompt) or re-send the last transcript message. */
  retry: { kind: 'composer'; customText?: string } | { kind: 'last_message' };
}

export function ChatPane({ attachedEntity, onClearAttachedEntity, layout }: ChatPaneProps) {
  const phone = usePhone();
  const messages = useWorkspaceMessages();
  const sendMessage = useSendMessage();
  const dispatchAction = useDispatchAction<CohortAction>();
  const state = useInteractionState<CohortWorkspace>();
  const activity = useAssistantActivity();
  const [cancelError, setCancelError] = useState('');
  const [stoppingRunId, setStoppingRunId] = useState<string | null>(null);
  const [sendFailure, setSendFailure] = useState<SendFailure | null>(null);
  const [optimistic, setOptimistic] = useState<OptimisticMessage | null>(null);
  useFailureToast(cancelError, 'Could not confirm Stop. Check the current run before retrying.', 'ChatStop');
  const committedSourceIds = useRef(new Set<string>());
  const selected = attachedEntity && state.view?.lessons.find(lesson => lesson.id === attachedEntity.entity.id);
  const staleSelection = !!attachedEntity && (!selected || selected.version !== attachedEntity.entity.version);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const nearBottom = useRef(true);
  const isInitialMount = useRef(true);
  const showsProcessing = state.view?.journey?.step === 'processing' || state.view?.journey?.step === 'ready';

  const composerAttachments = useComposerAttachments({ maxFiles: 10, maxLinks: 20 });

  const step = state.view?.journey?.step;
  const recommendations = state.view?.recommendations;
  const isRecommendationsSearching =
    step === 'recommendations' &&
    (!recommendations || recommendations.status === 'queued' || recommendations.status === 'running');
  const effectiveLayout = layout ?? (step === 'chat' || isRecommendationsSearching ? 'centered' : 'split');

  // ---- Assistant turn state (activity is ordered newest first) ----
  const latestUserMessage = useMemo(() => [...messages].reverse().find(m => m.role === 'user'), [messages]);
  const latestTurn: AssistantTurnView | undefined = useMemo(() => {
    if (latestUserMessage) {
      const match = activity.turns.find(turn => turn.messageId === latestUserMessage.id);
      if (match) return match;
    }
    const newest = activity.turns[0];
    // Never attribute an older transcript message's turn to the latest exchange.
    if (newest && messages.some(m => m.id === newest.messageId) && newest.messageId !== latestUserMessage?.id) return undefined;
    return newest;
  }, [activity.turns, latestUserMessage, messages]);
  const activeTurn = latestTurn && isRunActive(latestTurn) ? latestTurn : activity.turns.find(isRunActive);
  const pendingTurn = !activeTurn && latestTurn?.status === 'pending' ? latestTurn : undefined;
  const pendingStalled = !!pendingTurn && activity.stalledMessageId === pendingTurn.messageId;
  const failedTurn = !activeTurn && !pendingTurn && latestTurn?.status === 'failed' ? latestTurn : undefined;
  const stopping = !!activeTurn?.runId && stoppingRunId === activeTurn.runId;

  // The optimistic bubble disappears once the real message arrives from the stream.
  const pendingEcho =
    optimistic && !messages.some(m => m.role === 'user' && !optimistic.knownUserIds.has(m.id)) ? optimistic : null;
  const optimisticSeq = useRef(0);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input, phone]);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      if (scrollRef.current) {
        scrollRef.current.scrollTop = showsProcessing ? scrollRef.current.scrollHeight : 0;
      }
      return;
    }
    if (scrollRef.current && nearBottom.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, showsProcessing, recommendations?.status, pendingEcho, failedTurn?.messageId, pendingStalled]);

  /** Sends one message with an optimistic transcript bubble. Returns a failure reason or null. */
  const deliver = async (text: string, entityRefs: EntityRefInput[], attachmentLabels: string[]): Promise<string | null> => {
    optimisticSeq.current += 1;
    const localId = `local-${optimisticSeq.current}`;
    setOptimistic({
      localId,
      text: isAttachmentNote(text) ? '' : text,
      attachmentLabels,
      knownUserIds: new Set(messages.filter(m => m.role === 'user').map(m => m.id)),
    });
    let reason: string | null;
    try {
      reason = sendFailureReason(await sendMessage(text, entityRefs));
    } catch (error) {
      reason = error instanceof Error && /\s/.test(error.message) ? error.message : SEND_FAILED_MESSAGE;
    }
    if (reason) setOptimistic(current => (current?.localId === localId ? null : current));
    return reason;
  };

  const handleSend = async (customText?: string) => {
    if (sending || staleSelection || composerAttachments.isExtracting || composerAttachments.hasError) return;
    const readySources = composerAttachments.getReadySources();
    const rawText = customText ?? input;
    let textToSend = rawText.trim();

    if (!textToSend && !attachedEntity && readySources.length === 0) return;

    if (!textToSend && readySources.length > 0) {
      textToSend = buildAttachmentNote(readySources.map(source => source.label));
    }

    setSending(true);
    setSendFailure(null);
    // The message now shows in the transcript; the draft comes back if the send fails.
    if (!customText) setInput(current => (current === rawText ? '' : current));
    const restoreDraft = () => {
      if (!customText) setInput(current => (current ? current : rawText));
    };

    try {
      for (const source of readySources) {
        if (committedSourceIds.current.has(source.id) || state.view?.sources.some(item => item.id === source.id)) continue;
        const ok = await dispatchAction(sourceAttachmentAction(source));
        if (!ok) throw new Error('Could not save an attachment. Your message and attachments are kept; retry.');
        committedSourceIds.current.add(source.id);
      }

      // Commit the stage change before the message so the assistant's tool commits see the new revision.
      const implicitStageAction = detectImplicitCohortStartAction(textToSend, step);
      if (implicitStageAction) {
        try {
          await dispatchAction(implicitStageAction);
        } catch {
          // The assistant can still act on the message itself.
        }
      }

      const sourceRefs: EntityRefInput[] = readySources.map(s => ({
        entity: { kind: 'source', id: s.id, version: state.view?.sources.find(source => source.id === s.id)?.version ?? 0 },
        label: s.label,
      }));
      const entityRefs = [
        ...(attachedEntity ? [attachedEntity] : []),
        ...sourceRefs,
      ];
      const failure = await deliver(textToSend, entityRefs, readySources.map(source => source.label));
      if (failure) {
        restoreDraft();
        setSendFailure({ message: failure, retry: { kind: 'composer', customText } });
        return;
      }
      composerAttachments.clearAll();
      onClearAttachedEntity();
      committedSourceIds.current.clear();
    } catch (error) {
      restoreDraft();
      setSendFailure({
        message: error instanceof Error && /\s/.test(error.message) ? error.message : SEND_FAILED_MESSAGE,
        retry: { kind: 'composer', customText },
      });
    } finally {
      setSending(false);
    }
  };

  /** Re-sends the latest user message (failed or never-admitted turn). */
  const retryLastMessage = async () => {
    if (sending || !latestUserMessage) return;
    const text = latestUserMessage.parts
      .filter((p): p is Extract<typeof p, { type: 'text' }> => p.type === 'text')
      .map(p => p.text)
      .join('\n')
      .trim();
    const entityRefs: EntityRefInput[] = latestUserMessage.parts
      .filter((p): p is Extract<typeof p, { type: 'entity_ref' }> => p.type === 'entity_ref' && !!p.entity)
      .map(p => ({ entity: p.entity, label: p.label ?? p.entity.id }));
    if (!text && entityRefs.length === 0) return;
    setSending(true);
    setSendFailure(null);
    try {
      const failure = await deliver(
        text,
        entityRefs,
        entityRefs.filter(ref => ref.entity.kind === 'source').map(ref => ref.label)
      );
      if (failure) setSendFailure({ message: failure, retry: { kind: 'last_message' } });
    } finally {
      setSending(false);
    }
  };

  const retryFailedSend = () => {
    if (!sendFailure) return;
    if (sendFailure.retry.kind === 'last_message') void retryLastMessage();
    else void handleSend(sendFailure.retry.customText);
  };

  async function stopAssistant() {
    if (!activeTurn?.runId || stopping) return;
    const runId = activeTurn.runId;
    setCancelError('');
    setStoppingRunId(runId);
    try {
      const response = await fetch(`/api/interaction/v1/workspaces/${state.workspaceId}/runs/${runId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Stopped by user' }),
      });
      if (!response.ok) throw new Error('Could not stop assistant; retry.');
    } catch (error) {
      setStoppingRunId(null);
      setCancelError(error instanceof Error ? error.message : 'Could not stop assistant');
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSend();
    }
  };

  const goal = state.view?.intent?.trim();
  const lessons = state.view?.lessons ?? [];
  const hasAssistantMessage = messages.some(message => message.role === 'assistant');
  const latestAssistantText = messages.filter(message => message.role === 'assistant').at(-1)?.parts
    .filter(part => part.type === 'text').map(part => part.text).join(' ') ?? '';
  const asksAboutBackground = /\b(background|experience|familiar|prerequisites)\b/i.test(latestAssistantText);

  const latestMessage = messages.at(-1);
  const initialUserText = useMemo(() => {
    const firstUser = messages.find(m => m.role === 'user');
    return firstUser?.parts.filter(p => p.type === 'text').map(p => p.text).join(' ') ?? goal ?? '';
  }, [messages, goal]);

  // When intake enters in search mode, messages[0] is a user message with no persisted assistant reply at messages[1].
  const hasUnansweredInitialUserMessage =
    messages.length > 0 &&
    messages[0]?.role === 'user' &&
    (!messages[1] || messages[1].role === 'user');

  const showSearchActivityBubble =
    step === 'recommendations' ||
    (!!state.view?.journey &&
      step !== 'chat' &&
      step !== 'processing' &&
      step !== 'ready' &&
      (hasUnansweredInitialUserMessage || (!hasAssistantMessage && (messages.length > 0 || !!recommendations))));

  // Anchor the search activity bubble immediately after the user message that triggered the search
  // so subsequent user questions and assistant replies appear below it in true chronological order.
  const searchAnchorMessageId = useMemo(() => {
    if (!showSearchActivityBubble || messages.length === 0) return null;
    if (hasUnansweredInitialUserMessage) {
      return messages[0].id;
    }
    const lastUser = [...messages].reverse().find(m => m.role === 'user');
    return lastUser?.id ?? messages[messages.length - 1].id;
  }, [showSearchActivityBubble, messages, hasUnansweredInitialUserMessage]);

  const intentVersion = state.view?.journey?.intentVersion ?? 0;

  const searchSummaryMarkdown = useMemo(
    () =>
      step !== 'recommendations' && step !== 'chat'
        ? `Your feed for **${goal || initialUserText}** is on the canvas. Tell me what to change: add or trim moments, reorder seasons, or pull in a link.`
        : recommendations?.status === 'ready' && (recommendations?.items?.length ?? 0) === 0
        ? `Nobody has started **${goal || initialUserText}** yet, so we'll build it. The sources are ready: hit **Build my cohort**, or tell me what to cover first.`
        : buildVariedSearchSummary({
        goal: goal || initialUserText,
        step,
        status: recommendations?.status,
        matchCount: recommendations?.items?.length ?? 0,
        intentVersion,
        isSearching: isRecommendationsSearching,
      }),
    [goal, initialUserText, step, recommendations?.status, recommendations?.items?.length, intentVersion, isRecommendationsSearching]
  );

  const isSearchBubbleAtEnd =
    showSearchActivityBubble &&
    (!searchAnchorMessageId || latestMessage?.id === searchAnchorMessageId);
  const isLatestUser = latestMessage?.role === 'user' && !isSearchBubbleAtEnd;
  const hasActiveTurn = !!activeTurn || (!!pendingTurn && !pendingStalled);
  const showSuggestions =
    !sending &&
    !pendingEcho &&
    !hasActiveTurn &&
    !isRecommendationsSearching &&
    !composerAttachments.isExtracting &&
    !isLatestUser;

  const suggestions = stageSuggestions(step, {
    goal,
    firstLessonTitle: lessons[0]?.title,
    asksAboutBackground,
  });

  const renderSearchActivityBubble = () => isRecommendationsSearching ? (
    <div key="cohort-search-activity-bubble" className={styles.searchHeroRow}>
      <SearchingHero goal={goal || initialUserText} />
    </div>
  ) : (
    <div
      key="cohort-search-activity-bubble"
      className={`${styles.messageRow} ${styles.messageAssistant}`}
      role="status"
      aria-live="polite"
    >
      <AssistantAvatar />
      <div className={styles.assistantBubble}>
        {searchSummaryMarkdown && <ChatMarkdown content={searchSummaryMarkdown} />}
      </div>
    </div>
  );

  // Longer hints wrap to three lines on a phone.
  const placeholder = phone
    ? 'Ask, or paste a link'
    : step === 'chat'
    ? 'What do you want to learn? Ask a question, explore topics, or paste links...'
    : step === 'recommendations'
    ? 'Describe what you want to learn...'
    : step === 'starting_point'
    ? 'Describe your starting point or material...'
    : step === 'discovery'
    ? 'Refine your search or ask about sources...'
    : step === 'goal_setup'
    ? 'Describe your goal, pacing, or background...'
    : 'Tell me what to change, or paste a link';

  const renderAttachmentChips = (refs: Array<{ entity: EntityRef; label?: string }>) => (
    <div className={styles.userAttachmentsRow} role="group" aria-label="Attached references">
      {refs.map((p, idx) => {
        const isSource = p.entity.kind === 'source';
        const fullTitle = p.label ?? p.entity.id;
        return (
          <button
            type="button"
            key={idx}
            className={isSource ? styles.sourceAttachmentChip : styles.entityChip}
            data-entity-id={p.entity.id}
            data-entity-version={p.entity.version}
            title={isSource ? `Source: ${fullTitle}` : `Lesson: ${fullTitle}`}
            aria-label={isSource ? `Source: ${fullTitle}` : `Lesson: ${fullTitle}`}
            onClick={() => {
              if (isSource) return;
              const targetId = p.entity.id.startsWith('lesson-') ? p.entity.id : `lesson-${p.entity.id}`;
              document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
            }}
          >
            {isSource ? (
              <Paperclip size={11} className={styles.entityChipIcon} aria-hidden="true" />
            ) : (
              <BookOpen size={11} className={styles.entityChipIcon} aria-hidden="true" />
            )}
            <span className={styles.entityChipText}>{fullTitle}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className={styles.railBody}>
      <div
        className={styles.messages}
        ref={scrollRef}
        onScroll={() => {
          const node = scrollRef.current;
          if (node) nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
        }}
      >
        {messages.map(m => {
            const isUser = m.role === 'user';
            const entityParts = isUser
              ? m.parts.filter(
                  (p): p is Extract<typeof p, { type: 'entity_ref' }> => p.type === 'entity_ref' && !!p.entity
                )
              : [];
            // Hide the generated attachment note when chips already show what was attached.
            const visibleParts = isUser && entityParts.length > 0
              ? m.parts.filter(p => !(p.type === 'text' && isAttachmentNote(p.text)))
              : m.parts;
            const hasVisibleUserText = visibleParts.some(p => p.type === 'text' && p.text.trim());
            return (
              <React.Fragment key={m.id}>
                <div
                  className={`${styles.messageRow} ${isUser ? styles.messageUser : styles.messageAssistant}`}
                >
                  {!isUser && <AssistantAvatar />}
                  {isUser && entityParts.length > 0 && renderAttachmentChips(entityParts)}
                  {(!isUser || hasVisibleUserText) && (
                    <div className={isUser ? styles.userBubble : styles.assistantBubble}>
                      {visibleParts.map((p, idx) => {
                        if (p.type === 'text') {
                          return isUser ? (
                            <p key={idx} className={styles.userText}>{p.text}</p>
                          ) : (
                            <ChatMarkdown key={idx} content={p.text} />
                          );
                        }
                        if (p.type === 'entity_ref' && p.entity && !isUser) {
                          const isSource = p.entity.kind === 'source';
                          const fullTitle = p.label ?? p.entity.id;
                          const entityId = p.entity.id;
                          const entityVersion = p.entity.version;
                          return (
                            <div key={idx} className={styles.chipsContainer}>
                              <button
                                type="button"
                                className={isSource ? styles.sourceAttachmentChip : styles.entityChip}
                                data-entity-id={entityId}
                                data-entity-version={entityVersion}
                                title={isSource ? `Source: ${fullTitle}` : `Lesson: ${fullTitle}`}
                                aria-label={isSource ? `Source: ${fullTitle}` : `Lesson: ${fullTitle}`}
                                onClick={() => {
                                  if (isSource) return;
                                  const targetId = entityId.startsWith('lesson-') ? entityId : `lesson-${entityId}`;
                                  if (typeof window !== 'undefined') {
                                    window.dispatchEvent(
                                      new CustomEvent('cohort:highlight-entity', {
                                        detail: { entityId, targetId, kind: p.entity?.kind ?? 'lesson' },
                                      })
                                    );
                                  }
                                  const target = document.getElementById(targetId) || document.getElementById(entityId);
                                  if (target) {
                                    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                    target.focus?.();
                                  }
                                }}
                              >
                                {isSource ? (
                                  <Paperclip size={12} className={styles.entityChipIcon} aria-hidden="true" />
                                ) : (
                                  <BookOpen size={12} className={styles.entityChipIcon} aria-hidden="true" />
                                )}
                                <span className={styles.entityChipPrefix}>{isSource ? 'Source:' : 'Lesson:'}</span>
                                <span className={styles.entityChipText}>{fullTitle}</span>
                              </button>
                            </div>
                          );
                        }
                        return null;
                      })}
                    </div>
                  )}
                </div>
                {showSearchActivityBubble && searchAnchorMessageId === m.id && renderSearchActivityBubble()}
              </React.Fragment>
            );
          })}

        {showSearchActivityBubble && !searchAnchorMessageId && renderSearchActivityBubble()}

        {pendingEcho && (
          <div
            className={`${styles.messageRow} ${styles.messageUser}`}
            data-message-state="sending"
            aria-busy="true"
            style={{ opacity: 0.6 }}
          >
            {pendingEcho.attachmentLabels.length > 0 &&
              renderAttachmentChips(
                pendingEcho.attachmentLabels.map((label, idx) => ({
                  entity: { kind: 'source', id: `${pendingEcho.localId}-${idx}`, version: 0 },
                  label,
                }))
              )}
            {pendingEcho.text && (
              <div className={styles.userBubble}>
                <p className={styles.userText}>{pendingEcho.text}</p>
              </div>
            )}
          </div>
        )}

        {effectiveLayout === 'centered' && (step === 'processing' || step === 'ready') && state.view && (
          <ProcessingChecklist workspace={state.view} />
        )}

        {(activeTurn || pendingTurn) && !pendingEcho && (
          <div className={`${styles.messageRow} ${styles.messageAssistant}`} role="status" aria-live="polite">
            <AssistantAvatar />
            <div className={styles.assistantBubble}>
              <div className={styles.thinkingContainer}>
                {!pendingStalled && <ThinkingDots />}
                <span className={styles.thinkingLabel}>
                  {pendingStalled ? 'Still waiting…' : stopping ? 'Stopping…' : 'Thinking…'}
                </span>
                {activeTurn?.runId && (
                  <button
                    type="button"
                    className={styles.stopButton}
                    onClick={() => void stopAssistant()}
                    aria-label="Stop assistant turn"
                    title="Stop assistant turn"
                    disabled={stopping}
                    aria-busy={stopping}
                  >
                    {stopping ? (
                      <LoaderCircle size={11} className={styles.stepSpinnerIcon} aria-hidden="true" />
                    ) : (
                      <Square size={11} fill="currentColor" aria-hidden="true" />
                    )}{' '}
                    {stopping ? 'Stopping' : 'Stop'}
                  </button>
                )}
                {pendingStalled && (
                  <button
                    type="button"
                    className={styles.stopButton}
                    onClick={() => void retryLastMessage()}
                    disabled={sending}
                  >
                    <RotateCcw size={11} aria-hidden="true" /> Retry
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {failedTurn && !pendingEcho && (
          <div
            className={`${styles.messageRow} ${styles.messageAssistant}`}
            role="alert"
            data-turn-state="failed"
          >
            <AssistantAvatar />
            <div className={styles.assistantBubble}>
              <div className={styles.thinkingContainer}>
                <span className={styles.thinkingLabel}>I couldn’t finish that.</span>
                <button
                  type="button"
                  className={styles.stopButton}
                  onClick={() => void retryLastMessage()}
                  disabled={sending || !latestUserMessage}
                >
                  <RotateCcw size={11} aria-hidden="true" /> Retry
                </button>
              </div>
            </div>
          </div>
        )}

        {!hasAssistantMessage && !sending && !showSearchActivityBubble && !failedTurn && (
          <div className={`${styles.messageRow} ${styles.messageAssistant}`} data-greeting="true">
            <AssistantAvatar />
            <div className={styles.assistantBubble}>
              <p>Tell me what to change. I can add or trim moments, reorder seasons, or pull in a link.</p>
              <div className={styles.greetingActions}>
                <button type="button" onClick={() => void handleSend('Add more moments on the basics')}>More on the basics</button>
                <button type="button" onClick={() => void handleSend('Make each moment shorter')}>Shorter moments</button>
              </div>
            </div>
          </div>
        )}

        {staleSelection && (
          <div className={styles.chatAlertRow} role="alert">
            <span>Selected lesson changed or was removed. Clear the selection, then select its current version.</span>
          </div>
        )}
      </div>

      <div className={styles.composerArea}>
        {showSuggestions && suggestions.length > 0 && (
          <div className={styles.suggestions} role="group" aria-label="Suggested next steps">
            {suggestions.map(s => (
              <button
                key={s.id}
                type="button"
                onClick={() => void handleSend(s.prompt)}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        <form
          className={styles.composerCard}
          onSubmit={e => {
            e.preventDefault();
            void handleSend();
          }}
        >
          {attachedEntity && (
            <div className={styles.activeRefBar}>
              <span>
                Referencing: <strong>{attachedEntity.label}</strong>
              </span>
              <button type="button" className={styles.clearRefBtn} onClick={onClearAttachedEntity}>
                <X size={14} /> Clear
              </button>
            </div>
          )}

          {composerAttachments.files.length > 0 && (
            <div className={styles.attachmentTraySection}>
              <AttachmentTray
                files={composerAttachments.files}
                onRemoveFile={composerAttachments.removeFile}
                disabled={sending}
              />
            </div>
          )}

          <div className={styles.composerInputRow}>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.txt,.md,.json,application/pdf,text/plain,text/markdown,application/json"
              style={{ display: 'none' }}
              onChange={e => {
                if (e.target.files) void composerAttachments.addFiles(e.target.files);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              className={styles.attachBtn}
              onClick={() => fileInputRef.current?.click()}
              title="Attach reference files (.pdf, .txt, .md, .json)"
              aria-label="Attach reference file"
              disabled={sending || composerAttachments.isExtracting}
            >
              <Paperclip size={18} />
            </button>

            <textarea
              ref={textareaRef}
              aria-label="Message the cohort assistant"
              placeholder={placeholder}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              aria-busy={sending || composerAttachments.isExtracting}
              className={styles.composerTextarea}
            />

            <button
              type="submit"
              aria-label="Send message"
              className={styles.sendBtn}
              disabled={
                sending ||
                staleSelection ||
                composerAttachments.isExtracting ||
                composerAttachments.hasError ||
                (!input.trim() && !attachedEntity && composerAttachments.getReadySources().length === 0)
              }
            >
              <ArrowUp size={18} strokeWidth={2.4} />
            </button>
          </div>
        </form>

        {sendFailure && !sending && (
          <div className={styles.chatAlertRow} role="alert" data-send-state="failed">
            <span>{sendFailure.message}</span>
            <button type="button" className={styles.stopButton} onClick={retryFailedSend}>
              <RotateCcw size={11} aria-hidden="true" /> Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
