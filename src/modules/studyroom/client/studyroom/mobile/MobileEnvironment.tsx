'use client';

import React from 'react';
import Image from 'next/image';
import type { SharedEnvironmentActions, SharedRoomEnvironment } from '../types';
import type { AmbientPlaybackStatus } from '../hooks/useAmbientPlayback';
import { getBackground } from '../data/backgroundCatalog';
import AmbienceTab from '../room/components/AmbienceTab';
import BackgroundTab from '../room/components/BackgroundTab';
import MusicPlayerDock from '../room/components/MusicPlayerDock';
import MusicTab from '../room/components/MusicTab';
import RoomSoundChip from '../room/components/RoomSoundChip';
import styles from './MobileEnvironment.module.css';

interface EnvironmentProps {
  environment: SharedRoomEnvironment;
  /** Present only for people who may change the shared room. */
  actions?: SharedEnvironmentActions;
}

interface MusicContentProps extends EnvironmentProps {
  playerHidden: boolean;
  onTogglePlayer: () => void;
  ambienceStatus: AmbientPlaybackStatus;
  mutedForMe: boolean;
  onToggleMute: () => void;
  onUnlock: () => void;
  onOpenRoomInfo: () => void;
  onNotify: (text: string) => void;
}

export function MusicContent({
  environment,
  actions,
  playerHidden,
  onTogglePlayer,
  ambienceStatus,
  mutedForMe,
  onToggleMute,
  onUnlock,
  onOpenRoomInfo,
  onNotify,
}: MusicContentProps) {
  return (
    <>
      {environment.music && (
        <MusicPlayerDock music={environment.music} hidden={playerHidden} onToggleHidden={onTogglePlayer} />
      )}
      {actions ? (
        <MusicTab music={environment.music} onSet={actions.setMusic} onNotify={onNotify} />
      ) : (
        !environment.music && (
          <p className={styles.note}>No room music yet. A host can add a YouTube or Spotify link.</p>
        )
      )}
      <section className={styles.section} aria-label="Room sound">
        <h3 className={styles.heading}>Room sound</h3>
        <RoomSoundChip
          environment={environment}
          ambienceStatus={ambienceStatus}
          mutedForMe={mutedForMe}
          onToggleMute={onToggleMute}
          onUnlock={onUnlock}
          onOpenRoomPanel={onOpenRoomInfo}
        />
        {actions && <AmbienceTab ambience={environment.ambience} status={ambienceStatus} actions={actions} />}
      </section>
    </>
  );
}

export function SceneContent({ environment, actions }: EnvironmentProps) {
  if (actions) return <BackgroundTab selectedId={environment.backgroundId} onSelect={actions.setBackground} />;

  const current = getBackground(environment.backgroundId);
  return (
    <>
      <div className={styles.scene} style={{ background: current.gradient }}>
        {current.image && <Image src={current.image} alt="" fill sizes="100vw" style={{ objectFit: 'cover' }} />}
        <span>{current.label}</span>
      </div>
      <p className={styles.note}>Everyone sees the same scene. Only a host can change it.</p>
    </>
  );
}
