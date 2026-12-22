import React from 'react';
import video from './VideoView.module.css';
import styles from './LoadingView.module.css';

/** Same boxes as the video layout, so nothing moves when the first moment arrives. */
export function LoadingView() {
  return (
    <div className={video.view} role="status" aria-label="Loading lessons">
      <div className={`${video.scene} ${styles.pulse}`} aria-hidden="true">
        <div className={video.stage} />
        <div className={`${video.info} ${styles.lines}`}><i /><i /><i /><i /></div>
      </div>
      <div className={`${video.dock} ${styles.pulse}`} aria-hidden="true">
        <div className={`${video.panel} ${styles.panel}`} />
        <div className={video.actions}><span className={video.more} /><span className={styles.primary} /></div>
        <p className={video.hint} />
      </div>
    </div>
  );
}
