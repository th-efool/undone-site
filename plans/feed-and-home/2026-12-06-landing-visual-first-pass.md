# Landing pass 2: visual-first, intuitive, low text

Status: implemented 2026-12-06. Follows `2026-12-06-landing-total-redesign.md` (commit b1077dfc).

## Problem (user feedback)
- Too text dense. The animations only make sense after you read and think through the copy, so a skimmer sees motion that feels random.
- Hero side collages are too busy and full of text scraps.
- Some lines are cringe ("Your material doesn't need to be short. Undone makes it fit.").

## Principle: the picture tells the story, the words only name it
1. **One story, one cast.** Every scene uses the same props from `system/vocab.tsx` plus landing.css:
   - **Course bar** (`.lx-bar`): one long, dark navy saved video. Its width means its length.
   - **Slice** (`.lx-slice`, optional `data-moment`): a piece of that bar.
   - **Moments** (`MOMENTS`, `<MomentBadge>`): exactly 4, always with the same icon, colour and minutes:
     - Headphones: On the go, 8m.
     - Timer: 10-min break, 10m.
     - Moon: Tired, 6m.
     - Compass: Curious, 7m.

   Learning the cast once makes later scenes readable instantly.
2. **Cause, then effect, one thing at a time.** Each scene is a 2–3 beat sequence where only one element moves per beat. A viewer who reads nothing should still get it: something long doesn't fit → it gets cut → pieces land where they fit → done.
3. **Copy budget per section:**
   - Optional eyebrow of 1–3 words.
   - One H2 of 7 words or fewer.
   - Optionally one sub-line of 8 words or fewer.
   - No paragraphs, no sentences inside cards, no checklists.
   - In-visual labels: 3 words max. Prefer icon + number (`8m`, `3%`, `100%`).
4. **Show state with form, not words:**
   - Stalled: a red playhead, a stopped bar, a small `×`.
   - Done: fill plus `✓`.
   - Heavy: a taller, darker block with a weight icon.
   - Skipped: an arc hop plus a bookmark flag.
5. **Keep the existing contracts:**
   - section ids, the `data-sky` tone, and the pinned sticky stage;
   - function-form `useTransform` with `mapRange`;
   - every scene has a designed final static state for reduced motion and widths under 768px;
   - hooks are the useSyncExternalStore-based ones from `system/hooks.ts`;
   - the visible text inside visuals is `aria-hidden` when it is decorative, and each figure has one `role="img"` + `aria-label` sentence describing the story.

## Hero
- Remove the eyebrow "A more curious you" (it duplicates the logo tagline).
- Keep the H1, sub, prompt bar and cohort strip.
- Suggestion cards get short visible labels; the full prompt text is still what gets sent.
- Collage: per side, one soft torn-paper backdrop + one large photo print + one small accent. No text scraps.
  - Left: `landing/cab-ride.webp` print, moon sphere.
  - Right: `hero-collage/real-mug-books.jpg` print, origami crane.

## Sections (new headlines)
| id | tone | H2 | Visual story (no reading needed) |
|---|---|---|---|
| core-flip | dawn | Strike "Find two free hours." → "Use the ten you have." | A day strip (busy grey blocks with tiny icons and 4 small gaps). A "2h" course bar tries to drop in, doesn't fit, shakes red. It splits into 4 slices that fall into the 4 gaps, and each gap lights with its moment icon. |
| why-the-feed | day | Strike "Shorter videos." → "A smarter feed." | Three stacked lanes start with the same course bar. **Too long:** the playhead crawls, stalls at 3%, red ×. **Too thin:** scissors cut it to a stub and the rest greys out and falls away (−90%). **Undone:** it splits into slices that light up one after another, 100% ✓. Lane labels: "2-hour course", "Summary app", "Undone". |
| how-it-works | day | "Undone fits your learning for you." Sub: "Paste any video or playlist." | Beat 1: a link chip drops into a field and becomes the course bar "2h 14m". Beat 2: a scan line cuts it into slices at natural breaks. Beat 3: the slices route along curves to the 4 moment badges (icon + minutes). Step dots: Paste · Split · Fit. |
| player-showcase | day | "Turn the dial. Get the right part." | The device + dial stay, with exactly 4 dial buttons (icon-only, aria-label, aria-pressed). A mini course bar under the player shows which slice is playing; turning the dial jumps the highlight and swaps the slide. Remove the right-hand lede, the bottom chip row and the meta clutter. |
| flexible-order | day | Strike "Stuck on part 3?" → "Skip it. Come back fresh." | Two tracks of blocks (width = duration). Part 3 is heavy (taller, darker, weight icon, 45m). **Normal:** the playhead hits part 3, slows and stops (red, zzz). **Undone:** the playhead arcs over part 3, pins a bookmark, plays 4–6, then returns and finishes part 3 ✓. Track labels: "Normal player", "Undone". |
| everyday-moments | day→night | "Eight minutes here. Ten there." | Four photo prints in morning→night bands. Each card = photo + MomentBadge + its mini animation + one chip (`8m`). No sentence titles. |
| compounding-payoff | night | "Small pockets. Finished courses." | The pills pour into one bar → 100% → "Course finished ✓" badge, and the course title is struck. No lede, no bullets. |
| faq | night | unchanged | unchanged |
