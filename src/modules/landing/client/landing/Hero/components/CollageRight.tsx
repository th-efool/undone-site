'use client';

import React from 'react';
import Image from 'next/image';
import styles from '../Hero.module.css';

export function CollageRight() {
  return (
    <div className={styles.collageRight} data-editable-id="collageRight">
      {/* TORN PAPER BASE: Top-Right Torn Paper Frame */}
      <div className={styles.topRightTornSheet} data-editable-id="topRightTornSheet">
        <Image
          src="/images/hero-collage/torn-paper-top-right.svg"
          alt=""
          fill
          className={styles.tornPaperImage} data-editable-id="tornPaperImage"
          sizes="400px"
        />
      </div>

      {/* TORN PAPER WING (Red Circle 3): Mid-Right Curved Parchment Sheet */}
      <div className={styles.parchmentWingRight} data-editable-id="parchmentWingRight">
        <Image
          src="/images/hero-collage/parchment-wing-right.svg"
          alt=""
          fill
          className={styles.tornPaperImage} data-editable-id="tornPaperImage"
          sizes="280px"
        />
      </div>

      {/* TORN PAPER BASE: Bottom-Right Corner Torn Paper Continent */}
      <div className={styles.bottomRightTornSheet} data-editable-id="bottomRightTornSheet">
        <Image
          src="/images/hero-collage/torn-paper-bottom-right.svg"
          alt=""
          fill
          className={styles.tornPaperImage} data-editable-id="tornPaperImage"
          sizes="400px"
        />
      </div>

      {/* MID FILL PARCHMENT (Right): Bridges mid collage downward */}
      <div className={styles.midFillParchmentRight} data-editable-id="midFillParchmentRight">
        <Image
          src="/images/hero-collage/parchment-mid-fill-right.svg"
          alt=""
          fill
          className={styles.tornPaperImage} data-editable-id="tornPaperImage"
          sizes="300px"
        />
      </div>

      {/* One painted strip in the cohort-creation style; the paper pieces above keep the silhouette. */}
      <div className={styles.sideArtRight} aria-hidden="true">
        <Image src="/images/home/side-r.webp" alt="" fill priority sizes="300px" className={styles.sideArtImage} />
      </div>
    </div>
  );
}
