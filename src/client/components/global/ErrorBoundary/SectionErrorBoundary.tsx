'use client';

import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { buildDiagnostics } from '@/src/client/feedback/SiteFailureBridge';
import { reportRuntimeError } from '@/src/client/feedback/site-failures';

export interface SectionErrorBoundaryProps {
  name: string;
  children: ReactNode;
  compact?: boolean;
}

interface SectionErrorBoundaryState {
  error: Error | null;
  copied: boolean;
}

/**
 * Isolates rendering crashes to a single section so navigation and sibling
 * widgets keep functioning, while surfacing diagnostics to the top-right popup.
 */
export class SectionErrorBoundary extends Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  state: SectionErrorBoundaryState = { error: null, copied: false };

  static getDerivedStateFromError(error: Error): Partial<SectionErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const detail = `${error.name}: ${error.message}`.slice(0, 140);
    const diagnostics = buildDiagnostics(
      `SectionError(${this.props.name})`,
      `${detail}\n${info.componentStack?.trim().slice(0, 140) ?? ''}`,
    );

    reportRuntimeError({
      signature: `section:${this.props.name}:${error.message.slice(0, 40)}`,
      message: `${this.props.name} ran into a problem.`,
      detail: 'Other parts of the page are still working. You can retry this section.',
      diagnostics,
      action: { label: 'Retry', onPick: () => this.setState({ error: null, copied: false }) },
    });
  }

  private handleCopy = () => {
    const err = this.state.error;
    if (!err) return;
    const text = buildDiagnostics(`SectionError(${this.props.name})`, `${err.name}: ${err.message}`);
    void navigator.clipboard?.writeText(text).then(() => {
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 2000);
    }).catch(() => undefined);
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <section
        role="alert"
        style={{
          margin: this.props.compact ? '8px' : '24px auto',
          maxWidth: '520px',
          padding: this.props.compact ? '12px 14px' : '20px',
          borderRadius: '14px',
          border: '1px solid var(--border, rgba(128,128,128,0.25))',
          background: 'var(--surface, rgba(128,128,128,0.08))',
          color: 'var(--text, inherit)',
          display: 'grid',
          gap: '8px',
        }}
      >
        <strong style={{ fontSize: '15px' }}>{this.props.name} couldn&apos;t load</strong>
        <p style={{ margin: 0, fontSize: '13px', opacity: 0.8 }}>
          Other parts of the page still work. Try reloading this section or copy details to report it.
        </p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
          <button
            type="button"
            onClick={() => this.setState({ error: null, copied: false })}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid currentColor',
              background: 'transparent',
              color: 'inherit',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={this.handleCopy}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: 0,
              background: 'transparent',
              color: 'inherit',
              opacity: 0.78,
              textDecoration: 'underline',
              cursor: 'pointer',
            }}
          >
            {this.state.copied ? 'Copied' : 'Copy details'}
          </button>
        </div>
      </section>
    );
  }
}
