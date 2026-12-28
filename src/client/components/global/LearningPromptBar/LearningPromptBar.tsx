'use client';

import React, { useState, useRef, useEffect, forwardRef, useImperativeHandle, useId, useCallback, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  ClipboardPaste,
  Lightbulb,
  Link as LinkIcon,
  Paperclip,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { TextBar } from '@/src/client/components/ui';
import {
  draftForContent,
  fetchIntakeStatus,
  persistTypingDraft,
  readIntakeDraftRecord,
  readLegacyPrompt,
  saveIntakeDraft,
  submitIntake,
  type IntakeContent,
  type IntakeStatus,
} from '@/src/modules/cohort-builder/client/cohortBuilder/intake-draft';
import { INTAKE_LIMITS, describeIntakeError } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import {
  AttachmentTray,
  LinkRows,
  useComposerAttachments,
} from '@/src/client/components/global/Composer';
import { UpgradePromptModal } from '@/src/client/components/global/UpgradePromptModal/UpgradePromptModal';
import styles from './LearningPromptBar.module.css';

function useSafeRouter() {
  try {
    return useRouter();
  } catch {
    return null;
  }
}

export interface LearningPromptBarHandle {
  setPrompt: (text: string) => void;
  focus: () => void;
}

export interface LearningPromptBarProps {
  value?: string;
  onChange?: (val: string) => void;
  onSubmit?: (val: string) => void;
  placeholder?: string;
  /** What an empty box sends: the example it is showing. */
  suggestion?: string;
  'aria-label'?: string;
  ariaLabel?: string;
  className?: string;
  maxWidth?: string | number;
  autoFocus?: boolean;
  /** One line with the tools beside the text, where there is room for it. */
  slim?: boolean;
}

export interface LearningTemplate {
  id: string;
  title: string;
  category: string;
  tagline: string;
  prompt: string;
}

/** Starting points for anyone: everyday skills first, a couple of technical ones after. */
export const HIGH_VALUE_TEMPLATES: LearningTemplate[] = [
  {
    id: 'guitar',
    title: 'Learn guitar from scratch',
    category: 'Music',
    tagline: 'First chords, strumming, and a few songs you love',
    prompt: 'I want to learn guitar from scratch. I have about 20 minutes a day and would love to play a few simple songs within a month.',
  },
  {
    id: 'cooking',
    title: 'Cooking basics',
    category: 'Everyday',
    tagline: 'Knife skills, simple meals, and cooking without a recipe',
    prompt: 'Teach me the basics of home cooking: knife skills, a few go-to weeknight meals, and how to cook without following a recipe exactly.',
  },
  {
    id: 'teach-class',
    title: 'A class I teach',
    category: 'Teaching',
    tagline: 'Turn your notes or syllabus into a cohort for students',
    prompt: 'I teach a class and want to turn my notes into a cohort for my students. I’ll attach my notes or syllabus.',
  },
  {
    id: 'exam-prep',
    title: 'Prepare for an exam',
    category: 'Study',
    tagline: 'A study plan with practice and review before the date',
    prompt: 'Help me prepare for an upcoming exam with a day-by-day study plan, practice questions, and review sessions before the date.',
  },
  {
    id: 'language',
    title: 'Speak a new language',
    category: 'Language',
    tagline: 'Everyday conversation, listening, and useful vocabulary',
    prompt: 'I want to hold everyday conversations in a new language: useful vocabulary, listening practice, and short speaking exercises.',
  },
  {
    id: 'web-dev',
    title: 'Build websites',
    category: 'Tech',
    tagline: 'HTML, CSS, JavaScript, then a real project',
    prompt: 'I want to learn to build websites: HTML, CSS, and JavaScript, ending with a small project I can share.',
  },
  {
    id: 'ai-basics',
    title: 'Understand AI',
    category: 'Tech',
    tagline: 'How modern AI works, in plain language',
    prompt: 'Explain how modern AI and machine learning work, in plain language, with small hands-on exercises.',
  },
];

interface IntakeAlert {
  message: string;
  retryable: boolean;
}

/** On a touch screen a cursor brings the keyboard up over the page, so only the visitor's own tap on the box may do that. */
const typesByTouch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;

const onResize = (onChange: () => void) => {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
};

export const LearningPromptBar = React.memo(
  forwardRef<LearningPromptBarHandle, LearningPromptBarProps>(
    function LearningPromptBar(
    {
      value: controlledValue,
      onChange: controlledOnChange,
      onSubmit: customOnSubmit,
      placeholder: customPlaceholder,
      suggestion,
      className,
      maxWidth,
      autoFocus = false,
      slim = false,
      'aria-label': ariaLabel,
      ariaLabel: ariaLabelAlt,
    },
    ref,
  ) {
    const [internalQuery, setInternalQuery] = useState('');
    const query = controlledValue !== undefined ? controlledValue : internalQuery;
    const isMobile = useSyncExternalStore(onResize, () => window.innerWidth <= 768, () => false);
    const placeholder = customPlaceholder ?? (isMobile
      ? 'What do you want to learn?'
      : 'What do you want to learn? Try “guitar basics” or “my biology class”…');

    const linksRegionId = useId();
    const pasteRegionId = useId();
    const templateMenuId = useId();
    const alertId = useId();
    const [showSource, setShowSource] = useState(false);
    const [showPaste, setShowPaste] = useState(false);
    const [pasteText, setPasteText] = useState('');
    /** Text from an older draft format (`draft.source`); shown so it is never silently lost. */
    const [sourceText, setSourceText] = useState('');
    const [intakeError, setIntakeError] = useState<IntakeAlert | null>(null);
    const [upgradePrompt, setUpgradePrompt] = useState<{ title?: string; message: string; code?: string } | null>(null);
    const [droppedLabels, setDroppedLabels] = useState<string[]>([]);
    const [submitting, setSubmitting] = useState(false);
    const [showTemplates, setShowTemplates] = useState(false);
    /** Mobile only: the toolbar folds behind the paperclip. Wider screens always show it. */
    const [showTools, setShowTools] = useState(false);
    const [selectedMode, setSelectedMode] = useState<'search' | 'plan'>('search');
    const [draftRestored, setDraftRestored] = useState(false);
    const [intakeStatus, setIntakeStatus] = useState<IntakeStatus | null>(null);
    const restored = useRef(false);

    const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const templateMenuRef = useRef<HTMLDivElement>(null);
    const submitInFlight = useRef(false);
    const statusRequest = useRef<Promise<IntakeStatus | null> | null>(null);
    const router = useSafeRouter();

    // Client-device composer attachments (PDF, YouTube, GitHub, web pages, pasted notes).
    const composerAttachments = useComposerAttachments({ maxFiles: 10, maxLinks: 20 });
    const { restoreSources } = composerAttachments;

    /**
     * Server-confirmed owner + availability. Fetched lazily (first interaction), never on
     * mount, so the landing page costs nothing until someone starts typing.
     */
    const ensureStatus = useCallback(async (): Promise<IntakeStatus | null> => {
      if (!statusRequest.current) {
        statusRequest.current = fetchIntakeStatus().then((status) => {
          if (!status) statusRequest.current = null; // allow a later retry
          setIntakeStatus(status);
          return status;
        });
      }
      return statusRequest.current;
    }, []);
    const warmStatus = () => {
      if (!customOnSubmit) void ensureStatus();
    };

    useEffect(() => {
      if (!showTemplates && !showSource && !showPaste) return;
      const handleClickOutside = (e: MouseEvent | TouchEvent) => {
        if (showTemplates && templateMenuRef.current && !templateMenuRef.current.contains(e.target as Node)) {
          setShowTemplates(false);
        }
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        if (showTemplates) setShowTemplates(false);
        else if (showPaste) setShowPaste(false);
        else if (showSource) setShowSource(false);
      };
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }, [showTemplates, showSource, showPaste]);

    const handleQueryChange = (val: string) => {
      const capped = val.slice(0, INTAKE_LIMITS.promptChars);
      if (controlledOnChange) controlledOnChange(capped);
      else setInternalQuery(capped);
      if (intakeError) setIntakeError(null);
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;
      warmStatus();
      void composerAttachments.addFiles(files);
      e.target.value = '';
    };

    const handleSelectTemplate = (template: LearningTemplate) => {
      handleQueryChange(template.prompt);
      setShowTemplates(false);
      warmStatus();
      if (inputRef.current && !typesByTouch()) {
        inputRef.current.focus();
        if ('setSelectionRange' in inputRef.current) {
          const len = template.prompt.length;
          inputRef.current.setSelectionRange(len, len);
        }
      }
    };

    const handleAddPaste = () => {
      if (composerAttachments.addText(pasteText)) {
        setPasteText('');
        setShowPaste(false);
        warmStatus();
      }
    };

    useImperativeHandle(ref, () => ({
      setPrompt: (text: string) => {
        handleQueryChange(text);
        if (inputRef.current && !typesByTouch()) {
          inputRef.current.focus();
          if ('setSelectionRange' in inputRef.current) {
            const len = Math.min(text.length, INTAKE_LIMITS.promptChars);
            inputRef.current.setSelectionRange(len, len);
          }
        }
      },
      focus: () => {
        inputRef.current?.focus();
      },
    }));

    // Mount-only restore after hydration (server HTML always renders the empty composer).
    useEffect(() => {
      if (restored.current) return;
      restored.current = true;

      let record: ReturnType<typeof readIntakeDraftRecord> = null;
      try {
        record = readIntakeDraftRecord();
      } catch {}
      const draft = record?.draft ?? null;
      let urlPrompt: string | null = null;
      let urlMode: string | null = null;
      try {
        const params = new URLSearchParams(window.location.search);
        urlPrompt = params.get('q');
        urlMode = params.get('mode');
      } catch {}
      const legacyPrompt = readLegacyPrompt();
      const prompt = (urlPrompt || draft?.prompt || legacyPrompt || '').slice(0, INTAKE_LIMITS.promptChars);

      if (controlledValue === undefined) setInternalQuery(prompt);
      setSourceText(draft?.source?.text ?? '');
      setSelectedMode(urlMode === 'plan' || urlMode === 'search' ? urlMode : draft?.mode ?? 'search');
      if (draft?.sources?.length) {
        restoreSources(draft.sources);
        setShowSource(draft.sources.some((s) => s.input?.kind !== 'pdf' && Boolean(s.input || /^https?:\/\//i.test(s.label))));
      }
      if (record?.dropped?.length) setDroppedLabels(record.dropped);
      setDraftRestored(true);
    }, [controlledValue, restoreSources]);

    const readySources = composerAttachments.getReadySources();
    const buildContent = useCallback(
      (prompt: string, mode: 'plan' | 'search'): IntakeContent => ({
        prompt,
        mode,
        ...(readySources.length > 0 ? { sources: readySources } : {}),
        ...(sourceText.trim() ? { source: { label: 'Pasted text', text: sourceText.trim() } } : {}),
      }),
      [readySources, sourceText],
    );

    // Keep typing safe across refreshes (one storage key, sessionStorage only).
    useEffect(() => {
      if (!draftRestored || customOnSubmit) return;
      const timer = window.setTimeout(() => {
        persistTypingDraft(buildContent(query, selectedMode), intakeStatus?.ownerId ?? null);
      }, 300);
      return () => window.clearTimeout(timer);
    }, [query, selectedMode, buildContent, draftRestored, customOnSubmit, intakeStatus?.ownerId]);

    const isBusy = !draftRestored || submitting || composerAttachments.isExtracting;
    const isDisabledByServer = intakeStatus?.enabled === false && !customOnSubmit;
    const effectivePlaceholder = selectedMode === 'plan'
      ? isMobile ? 'Tell us your goal, we plan together' : 'Tell us what you want to learn and a little about you. We’ll plan it together…'
      : placeholder;

    const navigate = (href: string) => {
      if (router) router.push(href);
      else window.location.href = href;
    };

    const handleSubmit = async (mode: 'plan' | 'search' = 'search', valOrEvent?: string | React.FormEvent) => {
      if (typeof valOrEvent === 'object' && valOrEvent && 'preventDefault' in valOrEvent) {
        valOrEvent.preventDefault();
      }
      const rawText = typeof valOrEvent === 'string' ? valOrEvent : query;
      let textToSearch = rawText.trim().slice(0, INTAKE_LIMITS.promptChars);
      const ready = composerAttachments.getReadySources();

      // Attachments without words: name the goal after the first attachment.
      if (!textToSearch && (ready.length > 0 || sourceText.trim())) {
        textToSearch = ready.length > 0 ? `Study plan for ${ready[0].label}` : 'Study plan from my notes';
      }

      if (!textToSearch && suggestion) textToSearch = suggestion;

      if (!textToSearch) {
        inputRef.current?.focus();
        return;
      }
      if (!draftRestored || submitInFlight.current || submitting || composerAttachments.isExtracting) return;

      if (customOnSubmit) {
        customOnSubmit(textToSearch);
        return;
      }

      submitInFlight.current = true;
      setSubmitting(true);
      setIntakeError(null);
      const fail = (alert: IntakeAlert) => {
        submitInFlight.current = false;
        setSubmitting(false);
        setIntakeError(alert);
      };

      try {
        const status = await ensureStatus();
        const content = buildContent(textToSearch, mode);
        if (!status) {
          // Keep the words even when we can't reach the server.
          try {
            saveIntakeDraft(draftForContent(content, null), null);
          } catch {}
          return fail(describeIntakeError('NETWORK'));
        }
        const draft = draftForContent(content, status.ownerId);

        if (!status.ownerId) {
          // Signed out: keep the intent, sign in, and /quest/start finishes the job.
          saveIntakeDraft(draft, null, { submitted: true });
          submitInFlight.current = false;
          setSubmitting(false);
          navigate(`/auth?returnTo=${encodeURIComponent('/quest/start')}`);
          return;
        }
        if (!status.enabled) {
          saveIntakeDraft(draft, status.ownerId);
          return fail(describeIntakeError('INTAKE_DISABLED'));
        }

        const result = await submitIntake(draft, status.ownerId);
        if (result.ok) {
          composerAttachments.clearAll();
          setSourceText('');
          navigate(`/quest/build/${result.workspaceId}`);
          return;
        }
        if (result.code === 'SESSION_CHANGED' || result.code === 'UNAUTHORIZED') statusRequest.current = null;
        if (
          result.code === 'GUEST_RESTRICTED' ||
          result.code === 'UPGRADE_REQUIRED' ||
          result.code === 'TIER_QUOTA_EXCEEDED'
        ) {
          setUpgradePrompt({
            code: result.code,
            message: result.message || describeIntakeError(result.code).message,
          });
        }
        fail({ message: result.message, retryable: result.retryable });
      } catch {
        fail(describeIntakeError('INTAKE_UNAVAILABLE'));
      }
    };

    const failed = composerAttachments.failed;
    const failedLinks = failed.filter((f) => f.kind === 'link').length;
    const failedFiles = failed.length - failedLinks;
    const skippedNote = [
      failedLinks ? `${failedLinks} link${failedLinks === 1 ? '' : 's'}` : '',
      failedFiles ? `${failedFiles} file${failedFiles === 1 ? '' : 's'}` : '',
    ].filter(Boolean).join(' and ');
    const composerErrors = composerAttachments.errorEntries;
    const promptLength = query.length;
    const showCounter = promptLength >= INTAKE_LIMITS.promptCounterThreshold;

    return (
      <div
        className={`${styles.promptBarContainer} ${selectedMode === 'plan' ? styles.planModeActive : ''} ${className || ''}`.trim()}
        style={maxWidth ? { maxWidth } : undefined}
        data-tools={showTools || undefined}
        data-slim={slim || undefined}
      >
        {composerAttachments.files.length > 0 && (
          <div className={styles.attachmentTraySection}>
            <AttachmentTray
              files={composerAttachments.files}
              onRemoveFile={composerAttachments.removeFile}
              disabled={submitting}
            />
          </div>
        )}

        <TextBar
          ref={inputRef}
          variant="prompt"
          multiline
          minRows={1}
          maxRows={{ base: 4, sm: 5, md: 6, lg: 8 }}
          value={query}
          maxLength={INTAKE_LIMITS.promptChars}
          autoFocus={autoFocus}
          onFocus={warmStatus}
          onChange={(e) => {
            handleQueryChange(e.target.value);
            warmStatus();
          }}
          onSubmit={() => void handleSubmit(selectedMode)}
          placeholder={effectivePlaceholder}
          className={styles.inputCard}
          inputClassName={styles.textInput}
          aria-label={ariaLabel || ariaLabelAlt || 'What do you want to learn about?'}
          aria-describedby={intakeError ? alertId : undefined}
          bottomBar={
            <>
              <div className={styles.promptToolbar}>
                <div className={styles.promptPillGroup}>
                  <button
                    type="button"
                    className={`${styles.promptPill} ${showSource ? styles.promptPillActive : ''}`}
                    onClick={() => setShowSource((prev) => !prev)}
                    aria-expanded={showSource}
                    aria-controls={linksRegionId}
                  >
                    <LinkIcon size={15} strokeWidth={1.8} />
                    <span>
                      Add link{composerAttachments.links.length > 0 ? ` (${composerAttachments.links.length})` : ''}
                    </span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".txt,.md,.json,.pdf,text/plain,text/markdown,application/json,application/pdf"
                    style={{ display: 'none' }}
                    onChange={handleFileUpload}
                    aria-hidden="true"
                    tabIndex={-1}
                  />

                  <button
                    type="button"
                    className={styles.promptPill}
                    onClick={() => fileInputRef.current?.click()}
                    title="Add a PDF or text file"
                    aria-label="Upload reference material"
                  >
                    <Paperclip size={15} strokeWidth={1.8} />
                    <span>
                      Upload{composerAttachments.files.length > 0 ? ` (${composerAttachments.files.length})` : ''}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`${styles.promptPill} ${showPaste ? styles.promptPillActive : ''}`}
                    onClick={() => setShowPaste((prev) => !prev)}
                    aria-expanded={showPaste}
                    aria-controls={pasteRegionId}
                    title="Paste notes, a syllabus, or any text"
                  >
                    <ClipboardPaste size={15} strokeWidth={1.8} />
                    <span>Paste text</span>
                  </button>

                  <div className={styles.templateWrapper} ref={templateMenuRef}>
                    <button
                      type="button"
                      className={`${styles.promptPill} ${showTemplates ? styles.promptPillActive : ''}`}
                      onClick={() => setShowTemplates((prev) => !prev)}
                      aria-expanded={showTemplates}
                      aria-controls={templateMenuId}
                      title="Start from an idea"
                    >
                      <Sparkles size={15} strokeWidth={1.8} />
                      <span>Ideas</span>
                    </button>

                    {showTemplates && (
                      <div
                        id={templateMenuId}
                        className={styles.templateMenu}
                        role="group"
                        aria-label="Ideas to start from"
                      >
                        <div className={styles.templateMenuHeader}>
                          <span className={styles.templateMenuTitle}>Need a starting point?</span>
                          <span className={styles.templateMenuSubtitle}>
                            Pick one and make it your own
                          </span>
                        </div>
                        <div className={styles.templateList}>
                          {HIGH_VALUE_TEMPLATES.map((tmpl) => (
                            <button
                              key={tmpl.id}
                              type="button"
                              className={styles.templateItem}
                              onClick={() => handleSelectTemplate(tmpl)}
                            >
                              <div className={styles.templateItemTop}>
                                <span className={styles.templateBadge}>{tmpl.category}</span>
                                <span className={styles.templateItemTitle}>{tmpl.title}</span>
                              </div>
                              <p className={styles.templateItemDesc}>{tmpl.tagline}</p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className={styles.promptRightActions}>
                  <button
                    type="button"
                    className={styles.toolsToggle}
                    onClick={() => setShowTools((open) => !open)}
                    aria-expanded={showTools}
                    aria-label="Attachments and ideas"
                  >
                    <Paperclip size={22} strokeWidth={1.75} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    className={`${styles.promptPlanBtn} ${selectedMode === 'plan' ? styles.promptPlanBtnActive : ''}`}
                    disabled={!draftRestored || submitting}
                    aria-pressed={selectedMode === 'plan'}
                    onClick={() => {
                      setSelectedMode(current => current === 'plan' ? 'search' : 'plan');
                      if (!typesByTouch()) inputRef.current?.focus();
                    }}
                    title="Talk it through with Undone before building"
                  >
                    <Lightbulb size={16} strokeWidth={selectedMode === 'plan' ? 2.2 : 1.8} />
                    <span>Plan</span>
                    {selectedMode === 'plan' && (
                      <span className={styles.activePlanBadge} aria-hidden="true">✓</span>
                    )}
                  </button>

                  <span className={styles.promptDivider} aria-hidden="true" />

                  <button
                    type="button"
                    className={`${styles.promptBeginBtn} ${selectedMode === 'plan' ? styles.promptBeginBtnPlan : ''}`}
                    disabled={isBusy || isDisabledByServer}
                    aria-busy={submitting || composerAttachments.isExtracting}
                    onClick={(e) => void handleSubmit(selectedMode, e)}
                    title={selectedMode === 'plan' ? 'Plan your cohort together' : 'Find or build a cohort for this'}
                  >
                    <span>
                      {composerAttachments.isExtracting
                        ? 'Reading files…'
                        : submitting
                        ? 'Starting…'
                        : selectedMode === 'plan'
                        ? 'Start planning'
                        : 'Begin journey'}
                    </span>
                    <ArrowRight size={16} strokeWidth={2.0} className={styles.beginArrow} />
                    <Send size={20} strokeWidth={1.75} className={styles.beginSend} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {showCounter && (
                <p className={styles.promptCounter} aria-live="polite">
                  {promptLength.toLocaleString('en-US')} / {INTAKE_LIMITS.promptChars.toLocaleString('en-US')} characters
                </p>
              )}

              {showSource && (
                <div
                  id={linksRegionId}
                  className={styles.inlineLinks}
                  role="region"
                  aria-label="Attached links"
                >
                  <div className={styles.inlineLinksHeader}>
                    <span>Links: web pages, YouTube videos, or GitHub projects</span>
                    <button
                      type="button"
                      className={styles.inlineLinksClose}
                      onClick={() => setShowSource(false)}
                      aria-label="Close link input"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.stopPropagation();
                    }}
                  >
                    <LinkRows
                      links={composerAttachments.links}
                      onAddLink={(url) => {
                        warmStatus();
                        void composerAttachments.addLink(url);
                      }}
                      onRemoveLink={composerAttachments.removeLink}
                      disabled={submitting}
                    />
                  </div>
                </div>
              )}

              {showPaste && (
                <div
                  id={pasteRegionId}
                  className={styles.inlineLinks}
                  role="region"
                  aria-label="Paste text"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.stopPropagation();
                  }}
                >
                  <div className={styles.inlineLinksHeader}>
                    <span>Paste notes, a syllabus, or anything you want included</span>
                    <button
                      type="button"
                      className={styles.inlineLinksClose}
                      onClick={() => setShowPaste(false)}
                      aria-label="Close paste text"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <textarea
                    className={styles.pasteTextarea}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="Paste your text here…"
                    aria-label="Text to add"
                    rows={4}
                    maxLength={INTAKE_LIMITS.pastedTextChars}
                  />
                  <div className={styles.pasteActions}>
                    <button
                      type="button"
                      className={styles.promptPill}
                      onClick={handleAddPaste}
                      disabled={!pasteText.trim() || submitting}
                    >
                      Add text
                    </button>
                  </div>
                </div>
              )}

              {sourceText.trim() && (
                <details className={styles.legacySourceDetails}>
                  <summary className={styles.legacySourceSummary}>
                    <span>Previously attached text</span>
                    <button
                      type="button"
                      className={styles.legacySourceRemove}
                      onClick={(e) => {
                        e.preventDefault();
                        setSourceText('');
                      }}
                      aria-label="Remove previously attached text"
                    >
                      Remove
                    </button>
                  </summary>
                  <div className={styles.legacySourcePreview}>{sourceText}</div>
                </details>
              )}
            </>
          }
        />

        {isDisabledByServer && (
          <div className={styles.intakeNotice} role="status">
            <span>
              Creating new cohorts is paused right now. Your words are saved here.{' '}
              <Link href="/explore" className={styles.intakeNoticeLink}>Browse cohorts</Link>
            </span>
          </div>
        )}

        {intakeError && !isDisabledByServer && (
          <div id={alertId} className={styles.intakeErrorBanner} role="alert">
            <AlertCircle size={16} className={styles.intakeErrorIcon} aria-hidden="true" />
            <span className={styles.intakeErrorText}>{intakeError.message}</span>
            <button
              type="button"
              className={styles.intakeErrorDismiss}
              onClick={() => setIntakeError(null)}
              aria-label="Dismiss message"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {composerErrors.length > 0 && (
          <div className={styles.intakeErrorBanner} role="alert">
            <AlertCircle size={16} className={styles.intakeErrorIcon} aria-hidden="true" />
            <ul className={styles.intakeErrorList}>
              {composerErrors.map((entry, index) => (
                <li key={`${entry.id ?? 'general'}-${index}`}>{entry.message}</li>
              ))}
            </ul>
            <button
              type="button"
              className={styles.intakeErrorDismiss}
              onClick={composerAttachments.dismissErrors}
              aria-label="Dismiss attachment messages"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {skippedNote && (
          <p className={styles.skippedNote} role="status">
            {skippedNote} couldn’t be read and will be skipped. You can still begin, or remove {failed.length === 1 ? 'it' : 'them'}.
          </p>
        )}

        {droppedLabels.length > 0 && (
          <p className={styles.skippedNote} role="status">
            Please re-attach: {droppedLabels.join(', ')}. Your browser ran out of space to keep {droppedLabels.length === 1 ? 'it' : 'them'}.
            <button type="button" className={styles.skippedDismiss} onClick={() => setDroppedLabels([])}>
              OK
            </button>
          </p>
        )}

        <UpgradePromptModal
          open={Boolean(upgradePrompt)}
          title={upgradePrompt?.title}
          message={upgradePrompt?.message ?? ''}
          ctaHref={upgradePrompt?.code === 'GUEST_RESTRICTED' ? '/auth' : '/settings/plans?tab=billing'}
          ctaLabel={upgradePrompt?.code === 'GUEST_RESTRICTED' ? 'Sign in / Create account' : 'See Plans'}
          onClose={() => setUpgradePrompt(null)}
        />
      </div>
    );
  },
));
