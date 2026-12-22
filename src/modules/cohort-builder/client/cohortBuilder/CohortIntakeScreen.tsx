'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowRight, Pencil } from 'lucide-react';
import { LearningPromptBar } from '@/src/client/components/global/LearningPromptBar/LearningPromptBar';
import type { CohortIntake } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import { useTheme } from '@/src/client/hooks/useTheme';
import { ThemeToggle } from '@/src/modules/landing/client/landing/Hero/components/ThemeToggle';
import { RecommendationPending } from './components/RecommendationPending';
import { clearIntakeDraft, readIntakeDraftRecord, saveIntakeDraft, submitIntake } from './intake-draft';
import { usePhone } from './mobile/phone';
import { QuestSteps, QuestTopBar } from './mobile/QuestHeader';
import styles from './CohortIntakeScreen.module.css';

function useSafeRouter() {
  try {
    return useRouter();
  } catch {
    return null;
  }
}

interface IntakeFailure {
  message: string;
  retryable: boolean;
}

/** Everything the learner attached, by name, so nothing feels lost. */
function RetainedSources({ draft }: { draft: CohortIntake }) {
  const items = [
    ...(draft.sources ?? []).map(source => ({ key: source.id, label: source.label })),
    ...(draft.source
      ? [{ key: 'legacy-source', label: `Retained text: ${draft.source.label} (${draft.source.text.length.toLocaleString('en-US')} characters)` }]
      : []),
  ];
  if (!items.length) return null;
  return (
    <div className={styles.sourceCard}>
      <span className={styles.sourceBadge}>Attached</span>
      <ul className={styles.sourceList}>
        {items.map(item => (
          <li key={item.key} className={styles.sourceLabel}>{item.label}</li>
        ))}
      </ul>
    </div>
  );
}

function IntakeShell({ children }: { children: React.ReactNode }) {
  const { theme, isDark } = useTheme();
  const phone = usePhone();
  if (phone) {
    return (
      <div id="main-content" className={styles.container} data-theme={theme}>
        <QuestTopBar />
        <main className={styles.main}>
          <QuestSteps current={0} />
          {children}
        </main>
      </div>
    );
  }
  const logoSrc = isDark ? '/undone-logo-dark.svg' : '/undone-logo-transparent.svg';
  return (
    <div id="main-content" className={styles.container} data-theme={theme}>
      <header className={styles.nav}>
        <Link className={styles.brand} href="/" aria-label="Undone home">
          <Image src={logoSrc} width={42} height={42} alt="" priority />
          <span className={styles.brandText}>
            <strong>UNDONE</strong>
            <em>For a more curious you.</em>
          </span>
        </Link>
        <div className={styles.navActions}>
          <ThemeToggle />
        </div>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

/** Signed in, but we couldn't confirm the account just now (database hiccup). */
export function CohortStartUnavailable() {
  return (
    <IntakeShell>
      <div className={styles.card} role="status">
        <div className={styles.cardHeader}>
          <span className={styles.eyebrow}>One moment</span>
          <h1 className={styles.title}>We can’t create cohorts right this second</h1>
        </div>
        <p className={styles.subtitle}>
          Undone is having a brief hiccup. Anything you typed is saved in this tab. Try again in a moment.
        </p>
        <div className={styles.actions}>
          <a className={styles.primaryBtn} href="/quest/start">
            Try again
            <ArrowRight size={17} aria-hidden="true" />
          </a>
          <a className={styles.linkButton} href="/explore">Browse cohorts</a>
        </div>
      </div>
    </IntakeShell>
  );
}

export function CohortIntakeScreen({ ownerId, enabled }: { ownerId: string; enabled: boolean }) {
  const router = useSafeRouter();
  const [draft, setDraft] = useState<CohortIntake | null>(null);
  const [failure, setFailure] = useState<IntakeFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const submitDraft = async (intake: CohortIntake) => {
    setBusy(true);
    setFailure(null);
    const result = await submitIntake(intake, ownerId);
    if (result.ok) {
      // submitIntake already cleared every stored copy of the intent.
      const targetUrl = `/quest/build/${result.workspaceId}`;
      if (router) router.push(targetUrl);
      else window.location.assign(targetUrl);
      return;
    }
    setFailure({ message: result.message, retryable: result.retryable });
    setBusy(false);
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const record = readIntakeDraftRecord(ownerId);
    setDraft(record?.draft ?? null);
    // Only a draft the learner actually submitted (e.g. before signing in) resumes on its own;
    // a half-typed draft just pre-fills the prompt bar.
    if (record?.submitted && enabled) void submitDraft(record.draft);
    // Nothing to resume: the home hero is where a goal is typed, not a second form here.
    else if (enabled) {
      if (router) router.replace('/');
      else window.location.replace('/');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per owner (page is keyed by owner)
  }, [ownerId, enabled]);

  const discard = () => {
    clearIntakeDraft();
    setDraft(null);
    setFailure(null);
  };

  /** Non-retryable failures go back to the editable prompt with the draft pre-filled. */
  const edit = () => {
    if (draft) {
      try {
        saveIntakeDraft(draft, ownerId);
      } catch {}
    }
    setDraft(null);
    setFailure(null);
  };

  if (!enabled) {
    return (
      <IntakeShell>
        <div className={styles.card}>
          <div className={styles.noticeAlert} role="status">
            <div className={styles.cardHeader}>
              <span className={styles.eyebrow}>Taking a short break</span>
              <h1 className={styles.title}>Creating new cohorts is paused</h1>
            </div>
            <p>You can still open your cohorts and browse everyone else’s while we get things ready.</p>
            {draft ? (
              <>
                <div className={styles.promptCard}>
                  <blockquote className={styles.promptQuote}>{draft.prompt}</blockquote>
                </div>
                <RetainedSources draft={draft} />
                <p>We’ve kept your words and attachments in this tab, so you can pick up where you left off.</p>
              </>
            ) : null}
            <div className={styles.actions}>
              <a className={styles.primaryBtn} href="/explore">
                Browse cohorts
                <ArrowRight size={17} aria-hidden="true" />
              </a>
              {draft ? (
                <button type="button" className={styles.secondaryBtn} onClick={discard}>
                  Discard
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </IntakeShell>
    );
  }

  if (draft && busy) {
    return (
      <IntakeShell>
        <div className={styles.handoff} role="status" aria-live="polite">
          {draft.mode === 'plan' ? (
            <div className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.eyebrow}>Getting ready</span>
                <h1 className={styles.title}>Setting up your cohort…</h1>
              </div>
              <div className={styles.promptCard}>
                <blockquote className={styles.promptQuote}>{draft.prompt}</blockquote>
              </div>
            </div>
          ) : (
            <RecommendationPending query={draft.prompt} />
          )}
        </div>
      </IntakeShell>
    );
  }

  if (draft && failure) {
    return (
      <IntakeShell>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.eyebrow}>Almost there</span>
            <h1 className={styles.title}>We couldn’t start your cohort</h1>
          </div>
          <div className={styles.noticeError} role="alert">
            <p>{failure.message}</p>
          </div>
          <div className={styles.promptCard}>
            <blockquote className={styles.promptQuote}>{draft.prompt}</blockquote>
          </div>
          <RetainedSources draft={draft} />
          <div className={styles.actions}>
            {failure.retryable ? (
              <button type="button" className={styles.primaryBtn} onClick={() => void submitDraft(draft)}>
                Try again
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className={styles.primaryBtn} onClick={edit}>
                <Pencil size={16} aria-hidden="true" />
                Edit
              </button>
            )}
            {failure.retryable ? (
              <button type="button" className={styles.secondaryBtn} onClick={edit}>
                Edit
              </button>
            ) : null}
            <button type="button" className={styles.secondaryBtn} onClick={discard}>
              Discard
            </button>
          </div>
        </div>
      </IntakeShell>
    );
  }

  return (
    <IntakeShell>
      <section className={styles.startStage} aria-labelledby="cohort-start-title">
        <header className={styles.startHeader}>
          <span className={styles.eyebrow}>A little curiosity goes a long way</span>
          <h1 id="cohort-start-title" className={styles.title}>What do you want to learn?</h1>
          <p className={styles.subtitle}>
            Describe a goal in your own words, or add links, files, or notes. We’ll build a cohort around it.
          </p>
        </header>
        <LearningPromptBar autoFocus />
      </section>
    </IntakeShell>
  );
}
