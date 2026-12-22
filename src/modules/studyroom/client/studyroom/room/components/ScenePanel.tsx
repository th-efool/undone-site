'use client';

import React from 'react';
import Image from 'next/image';
import type { BackgroundId } from '../../types';
import { SCENE_BACKGROUNDS, SOLID_BACKGROUNDS, getBackground } from '../../data/backgroundCatalog';
import ui from '../../components/ui.module.css';
import styles from './ScenePanel.module.css';

export interface ScenePanelProps {
  backgroundId: BackgroundId;
  /** Present only for people who may change the shared scene. */
  onSelect?: (id: BackgroundId) => void;
}

export function ScenePanel({ backgroundId, onSelect }: ScenePanelProps) {
  if (!onSelect) {
    const current = getBackground(backgroundId);
    return (
      <>
        <figure className={styles.current}>
          <span className={styles.thumb} style={{ background: current.gradient }}>
            {current.image && <Image src={current.image} alt="" fill sizes="360px" />}
          </span>
          <figcaption>{current.label}</figcaption>
        </figure>
        <p className={ui.note}>Everyone sees the same scene. Only a host can change it.</p>
      </>
    );
  }

  return (
    <div role="radiogroup" aria-label="Scene" className={styles.picker}>
      <div className={styles.scenes}>
        {SCENE_BACKGROUNDS.map(({ id, label, image }) => (
          <button key={id} type="button" role="radio" aria-checked={id === backgroundId} onClick={() => onSelect(id)}>
            <span className={styles.thumb}>
              <Image src={image!} alt="" fill sizes="180px" />
            </span>
            {label}
          </button>
        ))}
      </div>
      <h3 className={ui.heading}>Plain</h3>
      <div className={styles.solids}>
        {SOLID_BACKGROUNDS.map(({ id, label, gradient }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={id === backgroundId}
            aria-label={label}
            title={label}
            style={{ background: gradient }}
            onClick={() => onSelect(id)}
          />
        ))}
      </div>
    </div>
  );
}

export default ScenePanel;
