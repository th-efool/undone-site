'use client';

import React from 'react';
import Image from 'next/image';
import type { BackgroundId } from '../../types';
import { SCENE_BACKGROUNDS, SOLID_BACKGROUNDS } from '../../data/backgroundCatalog';
import ui from '../../components/ui.module.css';
import styles from './ScenePanel.module.css';

export interface ScenePanelProps {
  backgroundId: BackgroundId;
  onSelect: (id: BackgroundId) => void;
}

export function ScenePanel({ backgroundId, onSelect }: ScenePanelProps) {
  const credit = SCENE_BACKGROUNDS.find(({ id }) => id === backgroundId)?.credit;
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
      {credit && (
        <p className={styles.credit}>
          Art by <a href={credit.source} target="_blank" rel="noreferrer">{credit.by}</a>, <a href={credit.href} target="_blank" rel="noreferrer">{credit.licence}</a>{credit.cropped && ', cropped'}
        </p>
      )}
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
