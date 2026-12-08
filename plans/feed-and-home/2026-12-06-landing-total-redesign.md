# Landing Page Total Redesign Plan: "A Day, Undone"

Status: implemented 2026-12-06 (see MEMORY/landing-page.md). Defaults taken: S5 in Act I, mood dial uses existing text, aggregateRating and duplicate layout JSON-LD removed, Bricolage added, ThemeToggle kept.
Scope: `src/app/(landing)/page.tsx` and everything it renders (`src/client/screens/landing/**`, hero `LearningSearchBox` styling).
Constraint: preserve all main content (copy, CTAs, prompt bar behavior, video policy, FAQ, SEO). Visual design, layout, order of presentation and motion are free to change.

---

## 1. Diagnosis of the current page

Seen in the running page at 1440x900, all sections measured.

| Problem | Evidence |
|---|---|
| **Two worlds that don't match** | Hero is a rich paper-collage scrapbook. From S2 on, the page becomes generic SaaS: grey cards on cream, Manrope, purple pills. |
| **Every section uses the same template** | 8 sections are each exactly 810px: centered H2, one grey subtitle, one card below. Nothing varies the rhythm. |
| **A known AI tell, repeated 7 times** | Each H2 accents one phrase with purple italic or brush underline ("your life.", "Skip strict order.", "makes it fit.", "It was the feed.", "heavy chapter", "go to waste.", "for months.", "chip away"). |
| **Diagrams that should move, don't** | "Stalled at 3%", "jump arc over Part 3", "fan-out to capsules", "progress fills to 100%" all describe motion but are static. The only motion is the video clip-path and the cohort strip. |
| **The mood wheel is a dead end** | Clicking a mood rotates an arc and nothing else changes. |
| **No reduced-motion handling** | Nothing on the landing page checks `prefers-reduced-motion`. |

What's strong and must survive: the story (rigid courses vs real life, routing chunks into moments), the crow mascot, the collage's tactile identity, the prompt bar, and the investor film.

---

## 2. The big idea

### Concept: "A Day, Undone"

The page scrolls through **one day**, from dawn to night. Your long course gets unbundled and its pieces slot into that day: the bus ride, the coffee break, the tired evening, the curious late hour. The four moments already in the copy (bus, 10 minutes, tired, curious) become the spine of the whole page, not one section.

### Signature device: the strike-through

The brand is called **Undone**. Its signature move is crossing out the old assumption. Every problem statement gets struck through by a hand-drawn ink line as you scroll, and the answer writes itself in. This replaces the one-accent-word headline tell with a device that belongs only to this brand.

Example on S2 (copy unchanged):
- "Courses expect two free hours." appears, then an ink stroke crosses it out.
- "Undone adapts to your life." types in beside it.

### Illusion: the sky changes with the time of day

The page background is a single fixed "sky" layer whose light shifts with scroll position: dawn (warm paper) → midday (bright) → dusk (amber) → night (deep ink navy, `#0E1738`, already the video placeholder color). It costs one fixed element and a few CSS custom properties updated by scroll. Readers feel time passing without being told.

### Guide: the crow

The existing crow mascot becomes a narrator. It peeks in at act transitions (perched on a card edge, riding the bus, asleep on the "tired" card, holding the finished badge), then appears in the existing peeking finale. Small SVG poses, no illustration overload.

---

## 3. Visual system

### Palette (one world, two functional accents)

| Token (new, under `--ud-landing-*`) | Value | Role |
|---|---|---|
| `paper` | `#F4EEE3` | Day ground (extends hero parchment) |
| `paper-deep` | `#E9E0CF` | Cards, trays |
| `ink` | `#0E1738` | Text, night ground |
| `ink-soft` | `#3A4262` | Secondary text (AA on paper) |
| `violet` | `#510BF6` (existing brand) | **Action only**: buttons, active states, the playhead |
| `marigold` | `#FFB000` (existing app-icon dot) | **Time and progress only**: durations, progress bars, the "now" marker |
| `strike` | `#D2452B` | The strike-through ink and the "stalled" state |

Rules: violet never decorates and marigold never means "click". There are no purple-blue gradients and no glow orbs; S8's amber/violet glow divs get removed. The dark sections are the "night" end of the sky, not random dark slabs.

These map into the existing `--ud-*` contract in `src/app/styles/tokens.css` as a landing scope. Dark theme is the sky's night palette, so ThemeToggle keeps working: dark mode simply pins the sky to dusk/night values.

### Typography

| Role | Face | Why |
|---|---|---|
| Display | **Bricolage Grotesque** (variable, `opsz` + `wdth` axes), via `next/font/google` | Quirky, editorial grotesk that suits a scrapbook. Its width axis lets headlines compress or expand on scroll (kinetic, no reflow if animated within `font-variation-settings`). It avoids the cream-plus-thin-serif look. |
| Body | Manrope (already loaded) | Keep: familiar, legible. |
| Annotation | Caveat (already loaded) | Handwritten margin notes and the strike-through labels; matches the collage notes. |
| Data | Geist Mono (already loaded) | Durations and timestamps: "8m", "00:00 – 06:40", "2:45:00", "+10m". Tabular figures. |

Drop Playfair, Lora and Dancing Script from the landing path. Check whether other routes use them before removing them from `src/app/layout.tsx`. Scale: display 72–120px fluid (`clamp`), H2 48–72px, body 18px, line length ≤ 70ch.

### Layout rhythm

Stop repeating "centered H2 + card". Each act gets its own composition: left-aligned editorial, full-bleed pinned stage, horizontal day strip, split lanes. Section heights vary by what the scene needs; pinned scenes may be 200–300vh of scroll.

### Texture

Reuse `/images/hero-collage/real-paper-texture.jpg` as a fixed, 3–4% opacity grain over the whole page, so the collage world continues past the hero. Torn-paper edges (existing SVGs) act as section seams in place of hard edges.

---

## 4. Motion system

### Stack (no new heavy dependencies)

- **framer-motion ^13 (already installed)**, through the existing `LazyMotion` provider in `src/client/providers/MotionProvider.tsx`: `useScroll` / `useTransform` for pinned scenes, `whileInView` for reveals, `layout` for the wheel and FAQ.
- **CSS scroll-driven animations** (`animation-timeline: view()`) for simple reveals, as progressive enhancement. Browsers without support show the final state.
- **CSS 3D transforms** (`perspective`, `preserve-3d`) for all 3D moments. **No three.js or R3F.** Every 3D idea below is a box, card stack or tilt, which CSS 3D handles at a fraction of the bundle size. Revisit only if a later brief needs real lighting or geometry.
- No scroll hijacking (no Lenis): native scroll stays native.

### Motion tokens (`--ud-landing-motion-*`)

| Token | Value |
|---|---|
| `ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` (expo-out, the house easing) |
| `ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` |
| `spring` | framer `{ type: 'spring', stiffness: 260, damping: 26 }` |
| `fast` / `base` / `slow` | 180ms / 320ms / 640ms |
| `stagger` | 60ms |

One easing family across the page. No bounce and no looping decoration. The only infinite motion is the existing cohort strip auto-scroll, which pauses on hover and stops under reduced motion.

### Shared primitives (new, `src/client/screens/landing/motion/`)

| Primitive | Job |
|---|---|
| `useReducedMotionPref()` | Single source for reduced motion. Every scene renders its final state when it's true. |
| `<Reveal>` | Fade + 16px rise on enter, staggered children. CSS-first. |
| `<StrikeHeadline problem answer>` | The signature device. An SVG ink path draws across `problem` (stroke-dashoffset scrubbed by scroll), then `answer` reveals with a clip wipe. Both strings stay in the DOM as real text for SEO, tests and screen readers. |
| `<PinnedScene height>` | A sticky stage plus a `progress` motion value (0→1) for scene choreography. Becomes a plain stacked sequence below 768px. |
| `<DaySky>` | A fixed background layer. It reads the page's scroll progress and sets `--sky-top`, `--sky-bottom`, `--sun-y`, `--grain-opacity`. Keyframes: dawn 0%, noon 35%, dusk 70%, night 90%+. |
| `<Crow pose>` | Lightweight SVG poses (peek, perch, sleep, ride, cheer) split from the existing inline crow. |

---

## 5. Section-by-section redesign

Order stays close to the current one, grouped into acts. All existing `section#id`s are kept (tests depend on them).

### Prologue: Hero (dawn)

**Content kept:** HeaderNav (logo, tagline, links, ThemeToggle, "Interested? / Contact us" or "Dashboard / My Quests"), eyebrow "A MORE CURIOUS YOU", H1 "What do you want to explore?", subtitle, LearningPromptBar (every control, label and flow), SuggestionPromptRow (4 prompts), category tabs, FeaturedCohortsStrip, and all collage text.

**Redesign:**
- **2.5D depth parallax (illusion).** The collage pieces are already separate images. Give each a depth value (`z` of 0.2–1.0) and move it with the pointer (±12px) and scroll (slower layers drift less). The collage reads as a physical diorama around the prompt bar. Wrap the left and right collages in one `perspective` container; the prompt bar stays flat and stable.
- **Entrance (~1.1s total, once):** the paper layers settle in from slight scatter (rotation ±3°, y +24px) with a 60ms stagger. The H1 sets in with a `wdth` axis tween (condensed → normal). The flourish underline under "explore?" draws in. Then the prompt bar rises.
- **H1** switches to Bricolage Grotesque. The italic "explore?" keeps its flourish because that is the H1's established brand mark, not the repeated section pattern.
- **Prompt bar** gets a calm focus state: the paper around it dims 8% and a marigold caret glow appears. Functionality is untouched.
- **Cohort strip** gains depth: cards tilt 4° toward the cursor on hover. It pauses on hover and focus.
- **Sky** starts at dawn.

**Mobile:** collage collapses to two decorative strips (top and bottom), pointer parallax is off, and the prompt bar takes full width.

### Film: VideoExplainer

**Content and behavior kept exactly** (per `MEMORY/landing-investor-film.md`): user-initiated audible play, `preload="none"`, HLS `autoStartLoad: false`, keyboard controls, replay, exit, and the clip-path expand.

**Redesign:**
- Add a **poster** (`/images/hero-poster.webp` already exists and is referenced by the VideoObject JSON-LD). Today the frame is black until play.
- Frame it as a screening: as the clip-path expands, the sky dims toward dusk for the 300vh of the film section, then returns to day. This makes the film a "lights down" moment.
- The play button becomes a large marigold disc with "Tap for sound" in Caveat beneath it.
- No change to the scroll mechanics beyond styling and the poster.

### Act I: "The two-hour lie" (morning)

#### S2 CoreFlipSection `#core-flip`: the block that breaks (3D, pinned 250vh)

**Content kept:** H2 "Courses expect two free hours. Undone adapts to your life.", subtitle, "Pause Your Life" card (2-Hour Study Block, 3 pills, "Saved playlist · 3%"), "Adapted to Your Life" card (4 routing rows).

**Scene:**
1. `StrikeHeadline`: "Courses expect two free hours." is struck through, then "Undone adapts to your life." writes in.
2. **The 3D study block:** "2-Hour Study Block" becomes a CSS 3D cuboid (6 faces, slow idle rotation only while in view and only if motion is allowed).
3. The three life pills fly in like thrown notes ("Work ran late", "On a bus", "Too tired") and strike the block. Each hit adds a crack line and nudges the block.
4. A progress bar underneath crawls and **stalls at 3%**, turning `strike` red ("Saved playlist · 3%").
5. Then the block **slices into 4 slabs** (the cuboid splits along Y; each slab is a child with its own transform). The slabs glide right and dock into the 4 routing rows: Tired → Lighter part, On a bus → Audio-friendly part, 10 minutes → Piece that fits 10m, Curious → Exploratory part.

**Mobile/reduced motion:** a static before/after: the block with pills, then the 4 routing rows.

#### S5 WhyFeedMattersSection `#why-the-feed`: three doors (horizontal pinned scroll)

Moved up into Act I, because it completes the "why" argument. It can also stay in place if you want minimal order change; see open questions.

**Content kept:** H2 "The secret wasn’t shorter videos. It was the feed.", subtitle, and three cards with every pill and caption.

**Scene:** a horizontal track of three tall cards, scrubbed by vertical scroll.
- **"2-Hour Rigid Courses":** the 12 slide thumbnails play forward one by one, the player clock counts toward "2:45:00", then everything freezes. "Stalled at 3%" stamps on.
- **"2-Minute Summary Apps":** the scissors **cut** the three "Real Depth" bars; the scraps fall (gravity-ish ease, 5 pieces), then "Watered-down trivia ✕" stamps on.
- **"Undone Adaptive Feed":** "Your Real Playlists · 100% Depth" pulses once, then a marigold line routes to "Matched to right now" and splits into "7 min" | "9 min".
- `StrikeHeadline`: "The secret wasn’t shorter videos." is struck through, then "It was the feed." writes in.

**Mobile:** a vertical stack; each card animates once on enter.

### Act II: "How it fits" (midday)

#### S4 SmartSegmentsSection `#how-it-works`: the unspooling course (3D, pinned 200vh)

**Content kept:** eyebrow "HOW IT WORKS", H2 both lines, subtitle, the course card (badge, YouTube, "Distributed Systems Full Course", "2h 14m • 18 Videos"), and the 4 situation capsules.

**Scene:**
- The course card is a **3D stack of 18 thin video cards** (one per video, offset in Z like a deck). On scroll the deck fans out, then compresses into a filmstrip.
- The existing SVG fan-out curves **draw in** (stroke-dashoffset), carrying a marigold dot along each path.
- Capsules arrive in sequence with their durations ticking up in Geist Mono (8m, 6m, 7m, 5m). "Have 10 minutes" stays highlighted, as today.
- H2 treatment: "Your material doesn't need to be short." stays as a plain line, and "Undone makes it fit." sets with a `wdth` squeeze-to-fit animation. The type literally fits its box, which carries the meaning without an accent color.

#### S3 PlayerShowcaseSection `#player-showcase`: the player you can steer (3D tilt + live dial)

**Content kept:** H2 "Match your moment. Skip strict order.", subtitle, callout "Spin for your mood or time", the 4 mood buttons (same labels and aria, default index 1), 6 progress pills, chunk title and meta, side peeks, the diagram slide, and the legend.

**Redesign:**
- The dark stage becomes a **device in 3D space**, tilted 8° and leveling to 0° as it centers in view (scroll-linked). Side peeks sit at `translateZ(-80px)` to give real parallax depth.
- The mood wheel becomes a **physical dial**: spring rotation to the selected mood, a detent "tick" (scale pulse), and keyboard arrows to rotate it (the 4 buttons stay real buttons with `aria-pressed`).
- **Make the dial do something** (the current dead end). On mood change, the slide does a 320ms card-flip transition, the active progress pill moves, and the meta row's mode label updates. Use only data already on the page: the four legend texts and the existing chunk. No new claims or fake chunks unless you supply content.
- The distributed-systems diagram draws itself on first view: nodes pop in, then the connection lines draw.
- `StrikeHeadline`: "strict order" is struck through.

### Act III: "Never stall" (afternoon → dusk)

#### S6 FlexibleOrderSection `#flexible-order`: the race of two playheads (scrubbed)

**Content kept:** H2 "Never stall out on a heavy chapter again.", subheading, both lanes with every part label, and the 3 takeaways.

**Scene (scroll-scrubbed, ~180vh pinned):**
- Each lane gets a **playhead** (violet dot plus a trailing line).
- **Top lane ("Normal Video Player · Strict Linear Order"):** the playhead runs Part 1 ✓ → Part 2 ✓ → hits "Part 3 · 45m Heavy Theory". It shakes twice, turns strike red, and "Brain too tired, stalled here" fades in. Parts 4–5 dim further.
- **Bottom lane ("Undone Feed"):** the playhead runs Part 1 → Part 2, then **arcs over** Part 3 along the existing jump arc ("Saved for fresh focus" gets a small bookmark ribbon). It lands on "Part 4 · Lighter Intuition · 6m — Playing now", with an equalizer shimmer for ~1s, then continues to "Part 6 · Audio · 8m".
- Takeaways check in one by one with a 60ms stagger.
- H2: "heavy chapter" gets a physical treatment: the words sit heavier (the `wdth` and `wght` axes swell) instead of an underline accent.

#### S7 EverydayMomentsSection `#everyday-moments`: one day, four moments (horizontal day strip + sky illusion)

**Content kept:** H2 "Four moments that used to go to waste.", subheading, and all 4 cards (pills, titles, bottom pills, illustrations).

**Scene (the heart of the concept):**
- A **horizontal day strip** pinned for ~300vh: morning bus → midday 10-minute break → evening tired → night curious. Vertical scroll drives the strip sideways.
- The `DaySky` behind it travels from day to dusk to night across this section. The sun sets and stars fade in. This is the main illusion moment.
- Use the existing `public/images/landing/` photos (metro-ride, coffee-break, before-sleep, waiting, cab-ride, phone, hand, screen) as **paper-print cutouts** behind each card. They are already on disk and currently unused by this section.
- Card micro-scenes go live:
  - **Bus:** the static 15-bar waveform animates (CSS, `scaleY` per bar, ~1.2s, plays only while centered).
  - **10 minutes:** the ring draws to 80%, then "10m break ✓" ticks.
  - **Tired:** the orbs breathe once, slowly.
  - **Curious:** the compass star rotates to point at the next card.
- **The crow rides along:** on the bus, asleep on the tired card, looking up at the stars on the curious card.
- `StrikeHeadline`: "go to waste" is struck through, and the strike line becomes the day strip's timeline.

**Mobile:** four stacked full-width cards; the sky still shifts per card (cheap: just CSS vars).

### Finale: "Finished" (night)

#### S8 CompoundingPayoffSection `#compounding-payoff`: the week that finished it (scrubbed)

**Content kept:** H2 "Finish courses you put off for months.", subheadline, the 4 session pills, the progress bar (`role="progressbar"`), the 100% badge, and the 3 bottom statements.

**Scene:**
- A night stage (the sky is at full night here, so the dark panel finally makes sense).
- Session pills drop in one per scroll step ("Tue Bus · +8m" … "Fri Walk · +9m"). Each pill **pours** a marigold segment into the bar (fill via scaleX, origin left), with a Geist Mono counter ticking the minutes.
- At 100%: the badge "100% — Procrastinated Course Finished ✓" stamps on (scale 1.15 → 1, 1 frame of rotation). **The signature payoff:** the course title from S4, "Distributed Systems Full Course", appears and gets **struck through, Undone-style**. The course is done.
- Remove the amber and violet glow divs.
- Update the progressbar's `aria-valuenow` as it fills. It ends at 100 and starts at 100 for reduced motion and no-JS.

#### S9 FaqClosingSection `#faq`: calm after the story

**Content kept:** H2 "FAQ", 5 Q&As (accordion behavior and aria unchanged), app icon mark, closing line "The smart way to chip away at your goals.", CTA "Start with one playlist →" (same scroll-and-focus behavior), footer links, and the crow finale.

**Redesign:**
- Two-column on desktop: a left sticky column with "FAQ" in big Bricolage plus the crow; the accordion on the right.
- Accordion: height animation via framer `layout` and `AnimatePresence`, with the plus rotating to minus (keep).
- **Closing:** the sky turns back toward dawn ("tomorrow"). "The smart way to chip away at your goals." is set huge; "chip away" gets chiseled letter-by-letter (letters lose a fragment as they reveal, a CSS `clip-path` polygon per letter). The CTA is a large violet button with a magnetic hover (±6px toward the cursor, spring).
- The crow peeks up from the footer (existing finale) and blinks once.

---

## 6. Content and correctness fixes to bundle

These are not style changes, but a redesign is the right time. Each needs your decision.

1. **FAQ mismatch.** The visible answers differ from the FAQPage JSON-LD answers. Google expects structured data to match visible content. **Recommendation:** keep the visible answers and generate JSON-LD from the same array.
2. **Duplicate JSON-LD.** `(landing)/layout.tsx` and `page.tsx` both emit WebSite, Organization and SoftwareApplication nodes with the same `@id`s. **Recommendation:** remove it from the layout.
3. **`aggregateRating` 4.9 from 1,280 reviews** in the SoftwareApplication schema. If these reviews don't exist and aren't shown on the page, that's a structured-data policy violation and a misleading claim. **Recommendation:** remove it unless real reviews back it.
4. **Dead nav links:** `#features`, `#community` and `#pricing` have no targets. **Recommendation:** Features → `#how-it-works`, Community → the cohort strip (give it `id="community"`), Pricing → `#faq` or remove.
5. **Featured cohort participant counts** (874, 1,243 …) are static mock data. Fine as illustration, but don't present them as live numbers.
6. **"12D pedagogical vector" claims** in the JSON-LD featureList and HowTo aren't on the visible page. Keep or remove; your call.

---

## 7. Accessibility and performance budget

- **Reduced motion:** every scene has a designed final state, not just "animations off". Pinned scenes collapse to static stacks. The sky becomes per-section static colors.
- **Contrast:** text on the shifting sky must pass AA at every keyframe. The sky only shifts the background, and text color flips from ink to paper at the dusk threshold (`--sky-ink` var). Test at each keyframe.
- **Real text everywhere:** strike-through and kinetic type are overlays on real text nodes. No text in SVG for headlines.
- **Keyboard:** the dial supports arrows, the FAQ keeps the current aria, and focus rings are visible on paper and night grounds.
- **Performance:**
  - Animate only `transform`, `opacity`, `clip-path` and `stroke-dashoffset`.
  - At most one pinned scene active at a time; scenes mount their motion only when near the viewport (`useInView` with margin).
  - Keep S2, S4, S6 and S8 scene components as client islands; static parts stay server components.
  - The landing page adds no new JS dependency. The only new asset is the Bricolage Grotesque font.
  - Hero LCP: keep the collage `priority` images, and don't put the H1 behind JS animation (the CSS entrance starts from the visible state if JS is late).
  - Budgets: LCP < 2.5s on fast 4G mid-tier mobile, CLS < 0.05, landing JS growth < 25KB gzipped.

---

## 8. Test impact

The existing tests must keep passing. Constraints for implementation:

- **`LandingContinuation.test.tsx`:**
  - Keep all 8 `section#id`s.
  - The regex-matched phrases must each stay in a single text node: "Courses expect two free hours", "Match your moment.", "Your material doesn't need to be short.", "The secret wasn’t shorter videos." (curly apostrophe), "Never stall out on a", "Four moments that used to", "Finish courses you put off". `StrikeHeadline` must render `problem` as one text node.
  - Keep the "FAQ" heading, the 4 mood buttons with default `aria-pressed` on index 1, and the FAQ aria-controls/hidden pattern.
- **`HeaderNav.test.tsx`:** keep "Interested?" / "Contact us" and the exact mailto, plus the signed-in links.
- **CentralInterface and LearningPromptBar tests:** all labels and flows unchanged. Styling only.
- **`tab-titles.test.ts`:** title unchanged.
- **Add:**
  - Reduced-motion render tests: each scene renders its final state with `matchMedia` mocked.
  - `StrikeHeadline` a11y test: both strings readable, and the strike is `aria-hidden`.
  - A JSON-LD/visible-FAQ parity test.

---

## 9. Implementation phases

| Phase | Work | Output |
|---|---|---|
| **P0 Foundations** | Landing tokens, Bricolage font, `motion/` primitives (`useReducedMotionPref`, `Reveal`, `StrikeHeadline`, `PinnedScene`, `DaySky`, `Crow`), page grain | Primitives with tests; no visual change yet |
| **P1 Hero + Film** | Depth parallax, entrance, prompt-bar focus state, poster, film dusk | First impression shipped |
| **P2 Act I** | S2 3D block scene, S5 three doors | Problem story moving |
| **P3 Act II** | S4 unspooling deck, S3 3D device + live dial | How-it-works moving |
| **P4 Act III** | S6 playhead race, S7 day strip + sky illusion | Signature moment |
| **P5 Finale** | S8 pour + strike payoff, S9 FAQ layout + closing | Story closed |
| **P6 Fixes + QA** | Section 6 fixes; reduced motion, contrast at each sky keyframe, 390/768/1024/1440 widths, Lighthouse, `npx tsc --noEmit --incremental false`, focused Vitest | Ship-ready |

After each phase: `npx vitest run src/client/screens/landing/ src/client/components/global/LearningPromptBar/ src/app/__tests__/tab-titles.test.ts` and screenshot comparisons. Optionally run `/impeccable critique` per section and `/impeccable audit` in P6.

Update `MEMORY/` when done: a new `MEMORY/landing-page.md` covering scene architecture, motion primitives, reduced-motion contract and test constraints, plus `css-styling.md` for the landing token scope.

---

## 10. Open questions for you

1. **Order:** move S5 "why the feed" up into Act I (better story), or keep the current order (smaller diff)?
2. **Mood dial content:** ok to make the dial change only labels and transitions using existing text? Or will you supply four real chunk variants (title + diagram per mood)?
3. **Section 6 fixes:** approve removing `aggregateRating`, the duplicate layout JSON-LD and the dead nav links?
4. **Font:** OK to add Bricolage Grotesque as the display face (one new font file set)?
5. **Dark mode:** keep the ThemeToggle on the landing page (dark mode pins the sky to night), or drop it, since the sky now handles day/night by itself?
