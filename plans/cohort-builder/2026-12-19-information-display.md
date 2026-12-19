# Cohort creation: show, don't narrate (2026-12-19)

Goal: cut text on every creation screen by encoding facts visually. No refactor: same components, same data, same tests' intent.

## Principles (from research: NN/g, Tufte, Refactoring UI, Material 3, Apple HIG, WCAG)
1. Quantities are icon + number chips, never inside a sentence ("6 · 18 min", not "Finish 6 short moments…").
2. One emphasised value per card; labels de-emphasised.
3. Small multiples: same-scale strips for sequences (moments in a season).
4. Time as length: a moment's 60–240 s is a proportional pill; a season is a summed strip.
5. Status = colour + icon + shape (+ ≤2 words). Never colour alone; icon-only things get aria-label / sr-only text; progress gets role="progressbar".
6. Word budgets: headings 2–6 words, captions one line ≤10 words, buttons 1–3 words. Delete "this will…" preambles.
7. Skeletons/ghost cards instead of explanatory loading copy.
8. Icons only where unambiguous, paired with a word on first exposure.
9. Decoration (tape, doodles, Caveat notes) stays at margins, never on data. Max one Caveat note per screen.

## Phases (disjoint files, so each runs as its own subagent)

### Phase A: Review + launch
Files: components/FeedShape.tsx(+css), components/SeasonShelves.tsx(+css), stages/CurriculumStageView.tsx header copy only.
- Season header: title + chip row [▶ N moments] [⏱ X min].
- Under each season's polaroids: a duration strip, one segment per moment, width ∝ its seconds.
- Launch card checks: icon + 2–4 words each; the reason expands only when blocked.
- Page subline → chips: [N seasons] [N moments] [~X min/day].

### Phase B: Searching + recommendations
Files: components/SearchingHero.tsx(+css), components/RecommendationResults.tsx(+css), components/RecommendationCover.tsx(+css).
- Searching: stepper with icons (check / spinner / dot) and one word per step; ghost polaroids that fill as results land.
- Recommendation cards: cover + title + chip row (seasons, moments, min/day, source icons); description behind "More".

### Phase C: Building + ready + live
Files: stages/BuildingStageView.tsx(+css), stages/ProcessingChecklist.tsx, stages/ReadyStageView.tsx(+css), stages/PublicationStageView.tsx(+css).
- Building: segmented pipeline bar (Read → Cut → Write → Check) with done/active/pending states and role="progressbar"; skeleton season grid.
- Ready: big-number stats grid (seasons / moments / minutes) with icons; one-line caption.
- Live: one ring or big number + "It's live" + one action.

## Rules for every phase
- Stay in the listed files; do not edit CohortBuilder.module.css or other phases' files.
- Keep accessible names and existing test hooks (roles, labels, ids); update tests only where visible copy changed on purpose.
- Verify: `npx vitest run src/modules/cohort-builder/client` and `npx tsc --noEmit --incremental false`.
- No commits by subagents; the lead commits per phase.
