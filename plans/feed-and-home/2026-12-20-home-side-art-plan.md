# Home page side art: design plan (2026-12-20)

## Problem

The home hero's side collages (`src/modules/landing/client/landing/Hero/components/CollageLeft.tsx`, `CollageRight.tsx`, with styles in `Hero.module.css` around lines 433–1085) are built from about 20 separate DOM pieces: torn-paper SVGs, ribbon lines, a photo of a person at a window, a kraft-paper list, a moon disc, tape strips and stars. Each piece has its own colour, lighting and paper. The result reads as clip-art layered on clip-art:
- muddy grey photos next to flat SVG beige
- tiny unreadable text scraps ("A more curious tomorrow", a kraft list)
- a pale wash that makes the edges look unfinished
- the right side cut off mid-object at 1052 px wide

The cohort-creation pages use **one pre-composed painted strip per side** (`public/images/creation/ref-art/*-l.webp` / `*-r.webp`): a single image with one paper texture, one ink palette (navy/royal blue on cream) and one accent colour (the red fan), drawn with a hand-made torn edge. That is why it looks curated.

## Goal

Keep the **exact silhouette** of today's home collage: the same footprint, the same torn top/bottom outline, the left band about 320 px wide and the right about 340 px, the same tall vertical reach down past the SideQuest cards, and the same scale-up at large widths. Replace the contents with art in the cohort-creation style.

## Design direction

- **Look:** one continuous painted collage per side, in the same visual language as `sources-l.webp`:
  - cream torn paper `#fbf7f0`
  - engraving/etching linework in navy `#08143d` and royal blue `#1f2a8f`
  - masking-tape corners
  - one warm accent per side, used sparingly
- **Theme, "a more curious you":** curiosity across fields rather than one city. These objects map to the four category chips under the search box (Technology, Science, Arts & Humanities, SideQuests).
  - **Left strip, "the study":**
    - top: a stacked pile of books with an open notebook and handwritten Caveat note *"a more curious tomorrow"*
    - middle: an engraved telescope or armillary sphere
    - accent: a red/terracotta ribbon bookmark trailing down
    - bottom: blue azulejo-style tile corner (shared motif with the cohort strips, so the two flows feel like one product)
  - **Right strip, "the world":**
    - top: night-sky star chart with a moon
    - middle: an etched classical building / library facade (keeps today's "Different paths, same sky" idea as a small taped label)
    - accent: a mustard brass compass
    - bottom: tile corner mirrored from the left
- **One readable handwritten line per side, at most:** left *"a more curious tomorrow"*, right *"different paths, same sky"*. Everything else is image, not text.
- **The middle stays calm:** each strip's inner edge fades to the page cream over about 24 px, the way the cohort strips do, so nothing competes with the search box or the cards.

## How it is built

1. **Art:** generate two images per side, in the same pipeline and prompt style as the cohort ref-art.
   - Size 640×1600 px (2× the band width; taller than the hero so the vertical reach is covered).
   - Output path: `public/images/home/side-l.webp` and `side-r.webp`, at most about 120 KB each.
   - Generate a dark-theme pair `side-l-dark.webp` / `side-r-dark.webp` with the same layout on navy paper with cream linework, since the home page has a theme toggle.
2. **Silhouette:**
   - Export today's outline once: merge the visible shapes of `torn-paper-top-left.svg`, `parchment-wing-left.svg` and `parchment-diagonal-left.svg` (the bottom cloud stays as its own piece) (and the right-side equivalents) into one path, saved as `public/images/home/side-l-mask.svg` / `side-r-mask.svg`.
   - Apply it with `mask-image` on a single `<img>` (or `<picture>` for the dark variants). Same outline, new contents.
3. **Components:** `CollageLeft` / `CollageRight` shrink to one `<div className={styles.collageLeft}>` holding one `next/image` (`priority`, `sizes="320px"`, `alt=""`, `aria-hidden`).
   - Delete the other piece classes from `Hero.module.css`, except `.bottomLeftTornSheet` and `.bottomRightTornSheet`, which stay.
   - Delete their now-unused assets under `public/images/hero-collage/` after a grep confirms nothing else uses them.
   - Keep `.collageLeft` / `.collageRight` position, width, `z-index` and the large-screen `scale(1.12)` rule exactly as they are.
4. **Motion:** the same `edgeL`/`edgeR` slide-in as the cohort pages (700 ms, `cubic-bezier(.22,1,.36,1)`), turned off under `prefers-reduced-motion`.
5. **Responsive:**
   - **Above 1100 px:** both strips in full.
   - **900–1100 px:** strips are cropped behind the content (`object-position` pinned to the outer edge) instead of being cut mid-object as today.
   - **Below 900 px (tablet and phone):** hide both strips. Show a single 64 px-tall torn-paper band across the top of the hero, cut from the same left image, so mobile keeps the paper feel.

## Acceptance checks

- At 1920, 1440, 1280, 1052, 768 and 375 px: an overlay screenshot against today's page shows the same outer outline (within about 4 px) on desktop widths.
- The search box, the four prompt cards and the category chips are never covered.
- One paper texture, one ink palette and at most one accent colour per strip.
- LCP image weight goes down: two webps (about 240 KB in total) replace the photo, the SVGs and the scraps.
- The dark theme shows the dark pair.
- The existing landing tests pass: `npx vitest run src/modules/landing`.

## Decisions (user, 2026-12-20)

- Theme: **"the study" (left) / "the world" (right)**, as described above.
- **Bottom clouds (decided by Claude, user left it open): keep their exact shape and position, restyle the fill.** Pieces: `.bottomLeftTornSheet` (`torn-paper-bottom-left.svg`) and `.bottomRightTornSheet` (`torn-paper-bottom-right.svg`), the big cream curves that sweep in over the bottom corners and the SideQuest cards. Keep the SVG outlines, CSS position and z-order unchanged so the silhouette stays exact. Swap only the flat beige fill for the same cream paper texture as the new strips, plus a 1px soft navy-tinted torn-edge shadow (`drop-shadow(0 -2px 6px rgba(8,20,61,.08))`), so the clouds look torn from the same sheet as the art instead of pasted on. Use a CSS `background-image` paper texture clipped by `mask-image: url(torn-paper-bottom-*.svg)` on the same box. Dark theme: navy paper fill. The new painted strip ends where these clouds begin: its mask leaves out their area, so the art tucks under the cloud edge and the bottom of the page looks unchanged.
