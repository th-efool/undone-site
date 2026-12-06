# Top Picks in Depth

## 1. Impeccable (best for fixing an existing site)

- Repo: https://github.com/pbakaus/impeccable (Apache-2.0, ~122.6k stars, active 2026-12-06)
- Author: Paul Bakaus. Started from Anthropic's frontend-design skill.
- Idea: a **shared design vocabulary**. Instead of "make it pop", you run a named command against one target.
- **24 commands**, grouped:
  - Steer: `bolder`, `quieter`, `distill`, `colorize`, `typeset`, `layout`, `animate`, `delight`, `overdrive` (shaders, springs, scroll effects)
  - Review: `critique` (scored UX review), `audit` (a11y/perf/theming/responsive, P0-P3)
  - Finish: `polish`, `harden`, `clarify`, `adapt`, `optimize`, `onboard`
  - Live: `live` (pick an element in the browser, cycle variants, writes back to source), `generate`
  - Setup: `shape`, `init` (writes `PRODUCT.md`), `document` (writes `DESIGN.md`), `extract`
- **Slop detector**: 62 deterministic rules (no LLM, no API key). Flags Inter-everywhere, purple-blue gradients, nested cards, side-tab borders, bounce easing. Runs as an agent hook, in CI (`npx impeccable detect src/`), or as a Chrome extension.
- **Strength:** reviews and iterates on what exists; narrow targets work best ("a single section reviewed closely beats a whole page").
- **Weakness (author's own words):** "never going to be a tool for one-shot design." Building from zero is its harder mode.
- Warning: its Claude Code hook runs outside model approval. Read hooks before unattended runs.
- Telemetry on by default (anonymous direction picks). Turn off: `npx impeccable telemetry off`.

## 2. Taste Skill (best for building a new marketing page)

- Repo: https://github.com/Leonxlnx/taste-skill (MIT, ~126.1k stars, active 2026-12-04). Site: tasteskill.dev
- Current: `tasteskill 2.5.1`, one skill named `design-taste-frontend`.
- Targets company-site quality ("figma.com / x.ai level"): plain copy, one design system, one section per screen, real photographs, real brand icons, real product UI.
- Pipeline: classify the business (`software`, `gaming`, `tech`, `product`, `service`, `place`), deal a palette and font pair, deal one of 11 hero layouts, build from `assets/starter.html`, then **verify in headless Chrome** at 1440/1024/820/768/390 widths. A finish gate (`gate.mjs`) loops up to 3 rounds on failures.
- Shaders and scroll scenes are restricted to software/tech/gaming pages; calm pages stay calm.
- Needs: Node 22+, Chrome/Edge/Chromium. No API keys.
- **Weakness for this repo:** it builds from a static HTML kit; for a Next.js brief it produces "a static export". Expect to port the result into components.
- Older variants (minimalist, brutalist, high-end, gpt-taste, stitch) moved to [taste-skill-classics](https://github.com/Leonxlnx/taste-skill-classics). Image-gen comps live in [imagegen-skills](https://github.com/Leonxlnx/imagegen-skills).

## 3. Anthropic frontend-design (free official baseline)

- Repo: https://github.com/anthropics/skills (skills/frontend-design)
- Short prompt: act as a design lead for a client who rejected templated work; ground design in the subject matter; open the hero with the most characteristic thing; choose typefaces deliberately.
- Explicitly bans typographic tells: one accented word in a headline, all-caps labels, unnecessary labels above content.
- Use when you want zero setup. Weaker than #1/#2 on process and checking.

## 4. Emil Kowalski skills (motion polish)

- Repo: https://github.com/emilkowalski/skills (MIT, ~63.1k stars). Site: emilkowal.ski/skill
- `emil-design-eng` (animation + component craft, from Sonner), `review-animations` (strict review), `improve-animations` (prioritized plans), `animation-vocabulary` (words to prompt better).
- Use after layout and type are settled. Not a layout tool.

## 5. UI UX Pro Max (industry-aware design system picker)

- Repo: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill (MIT, ~159.6k stars)
- Local CSV knowledge base searched with BM25 plus reasoning rules: product types, styles, palettes, landing patterns, type pairings. Returns a full design system.
- Rule counts differ across sources (100, 161, 192): version drift, verify in the repo.
- Needs Python for its searches. Good for choosing direction; pair with #1 or #2 for execution. Judged less taste-driven by the lists above, since it recommends from tables.

## Honorable mention

Vercel Web Design Guidelines (in [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills), ~35.5k stars) appears in two X lists as a rules checker for UI quality.
