'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Cpu, ShieldCheck } from 'lucide-react';
import { BuilderDialog } from '../BuilderDialog';
import styles from './CohortMcpDialog.module.css';

interface CohortMcpDialogProps {
  open: boolean;
  workspaceId: string;
  revision?: number;
  onClose: () => void;
}

export function CohortMcpDialog({ open, workspaceId, revision, onClose }: CohortMcpDialogProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const starterPrompt = [
    `Inspect Undone cohort workspace ${workspaceId} using get_cohort_workspace and inspect_cohort_chunks_and_metrics.`,
    'Calibrate 12D pedagogical dimensions (0..1), quality ratings (0..5), and key concepts using score_cohort_chunks.',
    'Fill missing descriptions, outcomes, SEO, and sharpen lesson titles/objectives within workspace constraints, then run validate_cohort_readiness.',
  ].join(' ');

  const copyText = async (value: string, which: 'id' | 'prompt') => {
    try {
      await navigator.clipboard.writeText(value);
      if (which === 'id') {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 1800);
      } else {
        setCopiedPrompt(true);
        setTimeout(() => setCopiedPrompt(false), 1800);
      }
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  if (!open) return null;

  return (
    <BuilderDialog
      label="Edit Cohort with Your Local AI (MCP)"
      backdrop
      onClose={onClose}
      className={styles.dialog}
    >
      <div className={styles.header}>
        <h3 id="cohort-mcp-title" className={styles.title}>
          <Cpu size={18} aria-hidden="true" /> Edit Cohort with Your Local AI (MCP)
        </h3>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close MCP dialog">
          Done
        </button>
      </div>

      <p className={styles.lead}>
        Connect Claude, Codex, Antigravity, Cursor or any other MCP tool using your <code>@undone/notes-mcp</code> key to score chunks across all 12 pedagogical dimensions, rate quality, edit lesson titles/objectives, and fill cohort settings live.
      </p>

      <div className={styles.box}>
        <span className={styles.label}>Active Workspace ID {revision !== undefined ? `(rev ${revision})` : ''}</span>
        <div className={styles.row}>
          <code className={styles.code}>{workspaceId || 'Pending workspace ID'}</code>
          <button
            type="button"
            className={styles.copyBtn}
            onClick={() => void copyText(workspaceId, 'id')}
            disabled={!workspaceId}
          >
            {copiedId ? <Check size={14} /> : <Copy size={14} />}
            {copiedId ? 'Copied' : 'Copy ID'}
          </button>
        </div>
      </div>

      <div className={styles.box}>
        <span className={styles.label}>Ready-to-paste Prompt for Your Agent</span>
        <p className={styles.prompt}>{starterPrompt}</p>
        <button
          type="button"
          className={styles.copyBtn}
          onClick={() => void copyText(starterPrompt, 'prompt')}
          disabled={!workspaceId}
        >
          {copiedPrompt ? <Check size={14} /> : <Copy size={14} />}
          {copiedPrompt ? 'Copied Prompt' : 'Copy Agent Prompt'}
        </button>
      </div>

      <div className={styles.rules}>
        <ShieldCheck size={15} aria-hidden="true" />
        <span>
          <strong>Guardrails enforced:</strong> 12D metrics stay in 0–1, ratings in 0–5, raw source evidence &amp; pinned lessons stay protected, and final Go live confirmation stays with you in the UI.
        </span>
      </div>

      <div className={styles.footer}>
        <Link href="/settings/plans?tab=mcp" className={styles.settingsLink}>
          Get or manage MCP keys in Settings →
        </Link>
      </div>
    </BuilderDialog>
  );
}
