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

      {/* BLUE RIBBON LINE 3 (Red Circle 3): Right-Side Sweeping Blue Ribbon Line */}
      <div className={styles.blueRibbonLine3} data-editable-id="blueRibbonLine3">
        <Image
          src="/images/hero-collage/blue-ribbon-line-3.svg"
          alt=""
          fill
          className={styles.tornPaperImage} data-editable-id="tornPaperImage"
          sizes="320px"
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



      {/* R1: Cosmic Galaxy Photo Card (Real Space Imagery) */}
      <div className={styles.galaxyCard} data-editable-id="galaxyCard">
        <div className={styles.galaxyInner} data-editable-id="galaxyInner">
          <Image
            src="/images/home/galaxy.webp"
            alt=""
            fill
            className={styles.galaxyImage} data-editable-id="galaxyImage"
            sizes="360px"
            priority
            fetchPriority="high"
          />
        </div>
      </div>

      {/* R4: Folded Royal Blue Origami Crane (Vector Craft with Ambient Drop Shadow) */}
      <div className={styles.origamiCrane} data-editable-id="origamiCrane">
        <Image
          src="/images/hero-collage/real-origami-crane.svg"
          alt=""
          width={92}
          height={110}
          style={{ width: 'auto', height: 'auto' }}
        />
      </div>

      {/* R6: Ceramic Coffee Mug on Vintage Books with "Good Ideas Travel Far" */}
      <div className={styles.mugBooksCard} data-editable-id="mugBooksCard">
        <Image
          src="/images/home/mug.webp"
          alt=""
          fill
          className={styles.mugBooksImage} data-editable-id="mugBooksImage"
          sizes="280px"
        />
      </div>

      {/* R5: Antique Celestial Star Chart Map Photo */}
      <div className={styles.mapCard} data-editable-id="mapCard">
        <div className={styles.mapInner} data-editable-id="mapInner">
          <Image
            src="/images/home/map.webp"
            alt=""
            fill
            className={styles.mapImage} data-editable-id="mapImage"
            sizes="140px"
          />
        </div>
      </div>

      {/* R7: St. Peter's Basilica Dome Architectural Print with Crisp White Border */}
      <div className={styles.cathedralCard} data-editable-id="cathedralCard">
        <div className={styles.cathedralInner} data-editable-id="cathedralInner">
          <Image
            src="/images/home/cathedral.webp"
            alt=""
            fill
            className={styles.cathedralImage} data-editable-id="cathedralImage"
            sizes="220px"
          />
        </div>
      </div>

      {/* R9: Substantial "Different Paths Same Sky" Cobalt Paper Sheet (Live HTML) */}
      <div className={styles.blueBannerRibbon} data-editable-id="blueBannerRibbon">
        <div className={styles.blueBannerInner} data-editable-id="blueBannerInner">
          {/* Subtle star sparkle doodle on banner */}
        </div>
      </div>


      <div className={styles.lowerArtRight} aria-hidden="true">
        <Image src="/images/home/compass.webp" alt="" fill sizes="260px" className={styles.artCardImage} />
      </div>

      <div className={styles.tilesArtRight} aria-hidden="true">
        <Image src="/images/home/tiles-r.webp" alt="" fill sizes="260px" className={styles.artCardImage} />
      </div>
    </div>
  );
}
