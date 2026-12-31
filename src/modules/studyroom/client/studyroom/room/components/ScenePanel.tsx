'use client';

import React from 'react';
import Image from 'next/image';
import { carryFrom } from '@/src/client/feel/carry';
import type { BackgroundId } from '../../types';
import { SCENE_BACKGROUNDS, SOLID_BACKGROUNDS } from '../../data/backgroundCatalog';
import ui from '../../components/ui.module.css';
import styles from './ScenePanel.module.css';

export interface ScenePanelProps {
  backgroundId: BackgroundId;
  onSelect: (id: BackgroundId) => void;
}

export function ScenePanel({ backgroundId, onSelect }: ScenePanelProps) {
  /** Dropped anywhere on the wall, it opens from there. */
  const hang = (id: BackgroundId) => (event: React.PointerEvent<HTMLElement>) => {
    const el = event.currentTarget.querySelector<HTMLElement>('span') ?? event.currentTarget;
    carryFrom(event, () => ({ el, most: 200, goal: (under) => (under.matches('[data-wall]') ? { el: under as HTMLElement, says: 'Hang it here', here: true, run: () => onSelect(id) } : null) }));
  };
  const credit = SCENE_BACKGROUNDS.find(({ id }) => id === backgroundId)?.credit;
  const drawn = SCENE_BACKGROUNDS.filter(({ tone }) => tone);
  const groups = [
    { name: 'By day', scenes: drawn.filter(({ tone }) => tone === 'day') },
    { name: 'In the evening', scenes: drawn.filter(({ tone }) => tone === 'dusk') },
    { name: 'Paintings', scenes: SCENE_BACKGROUNDS.filter(({ tone }) => !tone) },
  ];
  return (
    <div role="radiogroup" aria-label="Scene" className={styles.picker}>
      {groups.map(({ name, scenes }) => (
        <React.Fragment key={name}>
      <h3 className={ui.heading}>{name}</h3>
      <div className={styles.scenes}>
        {scenes.map(({ id, label, image }) => (
          <button key={id} type="button" role="radio" aria-checked={id === backgroundId} onPointerDown={hang(id)} onDragStart={(event) => event.preventDefault()} onClick={() => onSelect(id)}>
            <span className={styles.thumb}>
              <Image src={image!} alt="" fill unoptimized sizes="180px" />
            </span>
            {label}
          </button>
        ))}
      </div>
        </React.Fragment>
      ))}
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
            onPointerDown={hang(id)}
            onClick={() => onSelect(id)}
          />
        ))}
      </div>
    </div>
  );
}

export default ScenePanel;
