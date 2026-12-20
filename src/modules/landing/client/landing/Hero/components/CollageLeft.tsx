'use client';

import React from 'react';
import Image from 'next/image';
import styles from '../Hero.module.css';

export function CollageLeft() {
  return (
    <div className={styles.collageLeft} data-editable-id="collageLeft">
      {/* TORN PAPER BASE: Top-Left Torn Paper Continent */}
      <div className={styles.topLeftTornSheet} data-editable-id="topLeftTornSheet">
        <Image
          src="/images/hero-collage/torn-paper-top-left.svg"
          alt=""
          fill
          className={styles.tornPaperImage} data-editable-id="tornPaperImage"
          sizes="400px"
        />
      </div>

      {/* TORN PAPER WING (Red Circle 1): Upper-Left Curved Parchment Scrap */}
      <div className={styles.parchmentWingLeft} data-editable-id="parchmentWingLeft">
        <Image
          src="/images/hero-collage/parchment-wing-left.svg"
          alt=""
          fill
          className={styles.tornPaperImage} data-editable-id="tornPaperImage"
          sizes="280px"
        />
      </div>

      {/* TORN PAPER DIAGONAL (Red Circle 2): Lower-Left Diagonal Parchment Runner */}
      <div className={styles.parchmentDiagonalLeft} data-editable-id="parchmentDiagonalLeft">
        <Image
          src="/images/hero-collage/parchment-diagonal-left.svg"
          alt=""
          fill
          className={styles.tornPaperImage} data-editable-id="tornPaperImage"
          sizes="320px"
        />
      </div>

      {/* TORN PAPER BASE: Bottom-Left Corner Torn Paper Continent */}
      <div className={styles.bottomLeftTornSheet} data-editable-id="bottomLeftTornSheet">
        <Image
          src="/images/hero-collage/torn-paper-bottom-left.svg"
          alt=""
          fill
          className={styles.tornPaperImage} data-editable-id="tornPaperImage"
          sizes="400px"
        />
      </div>

      {/* One painted strip in the cohort-creation style; the paper pieces above keep the silhouette. */}
      <div className={styles.sideArtLeft} aria-hidden="true">
        <Image src="/images/home/side-l.webp" alt="" fill priority sizes="300px" className={styles.sideArtImage} />
      </div>
    </div>
  );
}
