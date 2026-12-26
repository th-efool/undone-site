'use client';

import React from 'react';
import { Sheet } from './Sheet';
import ui from './ui.module.css';

export interface ConfirmDialogProps {
  title: string;
  text: string;
  /** What the button does, in the same words as the control that asked. */
  action: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({ title, text, action, danger = false, onConfirm, onClose }: ConfirmDialogProps) {
  return (
    <Sheet
      title={title}
      variant="dialog"
      onClose={onClose}
      footer={
        <div className={ui.inline}>
          <button type="button" className={ui.secondary} onClick={onClose} autoFocus>Cancel</button>
          <button type="button" className={danger ? ui.danger : ui.primary} onClick={() => { onClose(); onConfirm(); }}>{action}</button>
        </div>
      }
    >
      <p className={ui.note}>{text}</p>
    </Sheet>
  );
}
