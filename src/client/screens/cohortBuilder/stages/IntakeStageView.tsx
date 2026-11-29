'use client';

import React, { useId, useState } from 'react';
import Image from 'next/image';
import { Edit3, FileText, CircleCheck, Globe } from 'lucide-react';
import type { CohortWorkspace, CohortAction } from '@/src/shared/cohort-builder/contracts';
import type { EntityRef } from 'interaction-builder/core';
import { InkUnderline } from '@/src/client/screens/cohortCreation/components/InkUnderline';
import styles from '../CohortBuilder.module.css';
import sv from './SourcesView.module.css';
import { BuilderDialog } from '../BuilderDialog';
import { useCohortDrafts } from '../draft-context';
import { getSourceTypeBadge } from './SourceList';
import {
  FileUploadButton,
  SourceMessages,
  SourcesFooter,
  addFilesSequentially,
  useSourceRunner,
} from './SourcesView';
import { addLinkSource, parsePastedInput, MAX_SOURCES } from './sourceIntake';

interface IntakeStageViewProps {
  workspace: CohortWorkspace;
  needsRebuild?: boolean;
  dispatchAction: (action: CohortAction, expected?: EntityRef[]) => Promise<boolean>;
}

const BEGIN_STEPS = ['goal_setup', 'material_input', 'chat', 'review', 'discovery'];

function sourceStatus(source: CohortWorkspace['sources'][number]): string {
  if (source.state === 'failed') return "Couldn't be read";
  if (source.state === 'ready') return 'Ready';
  return 'Waiting to be read';
}

export function IntakeStageView({ workspace, needsRebuild = false, dispatchAction }: IntakeStageViewProps) {
  const {
    sourceDraft,
    updateSourceDraft,
    openEditSource,
    clearSourceDraft,
    clearSourceDraftIfUnchanged,
    overviewDraft,
    openOverview,
    updateOverviewDraft,
    closeOverview,
    closeOverviewIfUnchanged,
  } = useCohortDrafts();
  const runner = useSourceRunner();
  const [link, setLink] = useState('');
  const linkId = useId();
  const sources = workspace.sources ?? [];
  const atCapacity = sources.length >= MAX_SOURCES;

  const handleSaveOverview = async () => {
    if (
      overviewDraft.baseIntent !== workspace.intent ||
      overviewDraft.baseAudience !== workspace.audience ||
      overviewDraft.baseDailyMinutes !== workspace.dailyMinutes
    ) {
      return;
    }
    const submittedIntent = overviewDraft.intent;
    const submittedAudience = overviewDraft.audience;
    const submittedDailyMinutes = overviewDraft.dailyMinutes;

    if (submittedIntent !== workspace.intent) {
      if (!(await dispatchAction({ type: 'set_intent', intent: submittedIntent }))) return;
    }
    if (submittedAudience !== workspace.audience) {
      if (!(await dispatchAction({ type: 'set_audience', audience: submittedAudience }))) return;
    }
    if (submittedDailyMinutes !== workspace.dailyMinutes) {
      if (!(await dispatchAction({ type: 'set_daily_minutes', dailyMinutes: submittedDailyMinutes }))) return;
    }
    closeOverviewIfUnchanged({
      intent: submittedIntent,
      audience: submittedAudience,
      dailyMinutes: submittedDailyMinutes,
    });
  };

  const handleAddSource = () =>
    runner.run(async () => {
      const submittedLabel = sourceDraft.label.trim();
      const submittedText = sourceDraft.text;
      if (!submittedText.trim()) return { ok: false, error: 'Paste some text first.' };
      if (!submittedLabel) return { ok: false, error: 'Give this text a short title so you can recognise it later.' };

      const action: CohortAction = sourceDraft.editingSourceId
        ? { type: 'edit_text_source', sourceId: sourceDraft.editingSourceId, label: submittedLabel, text: submittedText }
        : { type: 'add_text_source', label: submittedLabel, text: submittedText };
      if (await dispatchAction(action)) {
        clearSourceDraftIfUnchanged({ label: submittedLabel, text: submittedText });
        return { ok: true };
      }
      return { ok: false, error: "We couldn't save that text. Your writing is still here — please try again." };
    });

  const handleAddLink = () =>
    runner.run(async () => {
      const parsed = parsePastedInput(link);
      if (parsed.kind !== 'links' || parsed.links.length === 0) {
        return { ok: false, error: 'Paste a public web link that starts with https://' };
      }
      const notices: string[] = [];
      let count = sources.length;
      for (const url of parsed.links) {
        const outcome = await addLinkSource(action => dispatchAction(action), url, count);
        if (!outcome.ok) return outcome;
        count += 1;
        if (outcome.notice) notices.push(outcome.notice);
      }
      setLink('');
      return { ok: true, notice: notices.join(' ') || undefined };
    });

  const addFiles = (files: File[]) => runner.run(() => addFilesSequentially(dispatchAction, files, sources.length));

  const remove = (sourceId: string) =>
    runner.run(async () =>
      (await dispatchAction({ type: 'remove_source', sourceId }))
        ? { ok: true }
        : { ok: false, error: "We couldn't remove that. Please try again." }
    );

  const isBuilding = workspace.processing.status === 'queued' || workspace.processing.status === 'processing';
  const journeyStep = workspace.journey?.step;
  const buildAction: CohortAction =
    journeyStep && BEGIN_STEPS.includes(journeyStep) ? { type: 'begin_material_processing' } : { type: 'retry_processing' };
  const disabledReason = runner.busy
    ? 'Just a moment — we’re finishing your last step.'
    : sources.length === 0
      ? 'Add at least one link, file, or piece of text to build your cohort.'
      : isBuilding
        ? 'Your cohort is being built from these sources right now.'
        : null;

  const hasOverviewConflict =
    overviewDraft.isOpen &&
    (overviewDraft.baseIntent !== workspace.intent ||
      overviewDraft.baseAudience !== workspace.audience ||
      overviewDraft.baseDailyMinutes !== workspace.dailyMinutes);

  return (
    <div className={sv.view} style={{ minHeight: '100%' }}>
      <header className={styles.materialHeading}>
        <p className={styles.materialEyebrow}>Your material</p>
        <h1>
          Paste a link, upload a file, <br />
          or drop <span>your notes<InkUnderline className={styles.materialUnderline} /></span> here.
        </h1>
        <p className={styles.materialSubtitle}>
          Add videos, PDFs, articles or your own notes. We’ll turn them into short lessons you can review.
        </p>
      </header>

      <div className={styles.blueprintBar}>
        <span>
          Goal: <strong>{workspace.intent || 'Not set yet'}</strong>
        </span>
        <button type="button" className={styles.editActionBtn} onClick={() => openOverview(workspace, 'intake')}>
          <Edit3 size={14} aria-hidden="true" /> Edit details
        </button>
      </div>

      <section
        className={sv.pastePanel}
        aria-label="Add material"
        onDragOver={event => event.preventDefault()}
        onDrop={event => {
          event.preventDefault();
          const files = Array.from(event.dataTransfer.files ?? []);
          if (files.length) void addFiles(files);
        }}
      >
        <form
          className={styles.materialForm}
          onSubmit={event => {
            event.preventDefault();
            void handleAddSource();
          }}
        >
          <div className={styles.formField}>
            <label htmlFor="cohort-source-title">Title</label>
            <input
              id="cohort-source-title"
              value={sourceDraft.label}
              maxLength={300}
              placeholder="e.g. Distributed systems notes"
              onChange={event => updateSourceDraft({ label: event.target.value }, 'intake')}
            />
          </div>

          <div className={styles.formField}>
            <label htmlFor="cohort-source-text">Paste your notes or text</label>
            <textarea
              id="cohort-source-text"
              rows={6}
              maxLength={200_000}
              value={sourceDraft.text}
              onChange={event => updateSourceDraft({ text: event.target.value }, 'intake')}
            />
          </div>

          <div className={sv.pasteActions}>
            <button type="submit" className={sv.addSourceBtn} disabled={runner.busy || (!sourceDraft.editingSourceId && atCapacity)}>
              {sourceDraft.editingSourceId ? 'Save source changes' : 'Add text source'}
            </button>
            {sourceDraft.editingSourceId && (
              <button type="button" className={sv.secondaryBtn} onClick={clearSourceDraft}>
                Cancel edit
              </button>
            )}
          </div>
        </form>

        <form
          className={sv.searchRow}
          onSubmit={event => {
            event.preventDefault();
            void handleAddLink();
          }}
        >
          <label htmlFor={linkId} className={sv.srOnly}>
            Paste a link
          </label>
          <input
            id={linkId}
            type="text"
            inputMode="url"
            value={link}
            disabled={runner.busy || atCapacity}
            placeholder="Or paste a link: YouTube video, playlist, or article"
            onChange={event => setLink(event.target.value)}
          />
          <button type="submit" className={sv.secondaryBtn} disabled={runner.busy || atCapacity || !link.trim()}>
            <Globe size={16} aria-hidden="true" />
            Add link
          </button>
        </form>

        <div className={sv.pasteActions}>
          <FileUploadButton disabled={runner.busy || atCapacity} onFiles={files => void addFiles(files)} />
        </div>
        <p className={sv.hint}>PDFs and plain-text files work best. Scanned PDFs without selectable text can’t be read yet.</p>
        <SourceMessages runner={runner} />
      </section>

      <section className={styles.addedMaterialSection} aria-label="Added material">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <h2 className={styles.sourceHeading}>Your sources</h2>
          {needsRebuild && <span className={styles.statusPill}>Changes not built yet</span>}
        </div>
        {sources.length === 0 ? (
          <p className={sv.empty}>Nothing added yet. Anything you add shows up here.</p>
        ) : (
          <ul className={styles.materialSourcesList}>
            {sources.map(source => (
              <li key={source.id} className={styles.materialSourceItem}>
                <div className={styles.sourceIconCol}>
                  {source.state === 'ready' ? (
                    <CircleCheck size={24} className={styles.sourceReadyIcon} aria-hidden="true" />
                  ) : (
                    <FileText size={24} className={styles.sourcePendingIcon} aria-hidden="true" />
                  )}
                </div>
                <div className={styles.sourceDetailsCol}>
                  <h3 className={styles.materialSourceTitle}>{source.label}</h3>
                  <div className={styles.sourceProvenance}>
                    <span>
                      {getSourceTypeBadge(source)} · {sourceStatus(source)}
                    </span>
                  </div>
                </div>
                <div className={styles.sourceActionsCol}>
                  {!source.input && (
                    <button
                      type="button"
                      className={styles.editActionBtn}
                      onClick={() => openEditSource(source, 'intake')}
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.editActionBtn}
                    disabled={runner.busy}
                    onClick={() => void remove(source.id)}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className={styles.materialDecorations} aria-hidden="true">
        <span className={styles.materialPhoto}>
          <Image src="/images/hero-collage/real-cathedral.jpg" alt="" fill sizes="220px" />
        </span>
        <span className={styles.materialNote}>Same content.<br />More progress.</span>
        <span className={styles.materialBooks}>
          <Image src="/images/hero-collage/real-mug-books.jpg" alt="" fill sizes="270px" />
        </span>
      </div>

      <SourcesFooter
        label={needsRebuild && workspace.lessons.length > 0 ? 'Rebuild my cohort' : 'Build my cohort'}
        busy={runner.busy}
        disabledReason={disabledReason}
        onPrimary={() =>
          void runner.run(async () =>
            (await dispatchAction(buildAction))
              ? { ok: true }
              : { ok: false, error: "We couldn't start building. Please try again." }
          )
        }
      />

      {overviewDraft.isOpen && (
        <div className={styles.modalBackdrop}>
          <BuilderDialog label="Edit cohort details" onClose={closeOverview}>
            <h3>Edit cohort details</h3>
            {hasOverviewConflict && (
              <div role="alert">
                <p>
                  These details changed while you were editing. Now: {workspace.intent} · {workspace.audience} ·{' '}
                  {workspace.dailyMinutes} minutes a day.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    updateOverviewDraft({
                      intent: overviewDraft.intent === overviewDraft.baseIntent ? workspace.intent : overviewDraft.intent,
                      audience: overviewDraft.audience === overviewDraft.baseAudience ? workspace.audience : overviewDraft.audience,
                      dailyMinutes:
                        overviewDraft.dailyMinutes === overviewDraft.baseDailyMinutes
                          ? workspace.dailyMinutes
                          : overviewDraft.dailyMinutes,
                      baseIntent: workspace.intent,
                      baseAudience: workspace.audience,
                      baseDailyMinutes: workspace.dailyMinutes,
                    });
                  }}
                >
                  Keep my overview edits against current values
                </button>
              </div>
            )}

            <div className={styles.formField}>
              <label htmlFor="intake-overview-goal">What do you want to learn?</label>
              <textarea
                id="intake-overview-goal"
                aria-label="Learning intent"
                rows={3}
                value={overviewDraft.intent}
                onChange={e => updateOverviewDraft({ intent: e.target.value })}
              />
            </div>

            <div className={styles.formField}>
              <label htmlFor="intake-overview-audience">Who is it for?</label>
              <input
                id="intake-overview-audience"
                aria-label="Target audience"
                type="text"
                value={overviewDraft.audience}
                onChange={e => updateOverviewDraft({ audience: e.target.value })}
              />
            </div>

            <div className={styles.formField}>
              <label htmlFor="intake-overview-minutes">Minutes a day</label>
              <input
                id="intake-overview-minutes"
                aria-label="Daily minutes"
                type="number"
                min={1}
                max={1440}
                value={overviewDraft.dailyMinutes}
                onChange={e => updateOverviewDraft({ dailyMinutes: Number(e.target.value) || 20 })}
              />
            </div>

            <div className={styles.modalActions}>
              <button type="button" className={styles.cancelBtn} onClick={closeOverview}>
                Cancel
              </button>
              <button type="button" className={styles.saveBtn} onClick={() => void handleSaveOverview()}>
                Save changes
              </button>
            </div>
          </BuilderDialog>
        </div>
      )}
    </div>
  );
}
