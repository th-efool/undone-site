# Prompts for the Skills You Already Have

Built from reading the installed `SKILL.md` files in `~/.claude/skills/` (not from the web). Installed versions: `impeccable` 4.0.4, `taste-skill` (dial-based, `design-taste-frontend`), `redesign-skill`, `soft-skill`, `minimalist-skill`, `brutalist-skill`, `gpt-tasteskill`, `stitch-skill`, `frontend-design`.

## What each installed skill actually wants from you

| Skill | What it does first | What you should put in the prompt |
|---|---|---|
| `impeccable` | Loads `PRODUCT.md`/`DESIGN.md`, picks a mode (Persuade / Operate / Read / Experience), then a command | A command + one target. State pinned aesthetics: "the brief wins". |
| `taste-skill` | Prints a one-line **Design Read** ("Reading this as: page kind for audience, vibe, leaning toward system"), then sets 3 dials | Page kind, audience, vibe words, references. Override dials in plain words. |
| `redesign-skill` | Scan, Diagnose, Fix. Works in your stack, does not rewrite from scratch | "Audit first, list problems, then fix." |
| `soft-skill` | Rolls one vibe + one layout archetype, bans Inter, harsh shadows, 3-col grids | Name the archetype you want or let it roll. |
| `minimalist-skill` / `brutalist-skill` | Single fixed aesthetic | Use only if you want exactly that look. |

taste-skill's own scope note: landing pages, portfolios, redesigns. **Not dashboards or data tables.** Use Impeccable `Operate` mode for app screens.

## Rule 1: one aesthetic skill, plus Impeccable as reviewer

`taste-skill`, `soft-skill`, `minimalist-skill`, `brutalist-skill` contradict each other (different fonts, borders, density). Pick one to set the look, then use `impeccable` to critique and refine. Do not name two aesthetic skills in one prompt.

## Prompts

### 1. Makeover in one prompt (landing page)
```
Use the taste-skill. Redesign the landing page in src/app (the S1-S8 sections).
Open with your one-line Design Read and wait only if the read genuinely diverges.
Audience: <who>. Page job: <single action>. Vibe: <e.g. calm, precise, Linear-like but warmer>.
Dials: DESIGN_VARIANCE 7, MOTION_INTENSITY 5, VISUAL_DENSITY 3.
Keep: all copy meaning, routes, data, and the existing component boundaries.
Do not: touch server code, add dependencies without telling me, or use purple gradients,
Inter-everywhere, three equal feature cards, or glass on everything.
Verify at 1440 and 390 widths, then run `npx tsc --noEmit --incremental false`.
```

### 2. Audit-first redesign (safest for a live codebase)
```
Use redesign-skill. Step 1 only: scan the codebase and list every generic AI pattern,
weak state and missing state you find, grouped by typography, color, layout, motion.
Do not edit anything. I will pick which items to fix.
```
Then: `Fix items 1, 3, 4, and 7 only.`

### 3. Impeccable setup (do once)
```
/impeccable init
```
```
/impeccable document
```
`init` writes `PRODUCT.md`, `document` writes `DESIGN.md` from your existing UI. Every later command reads them. Answer init's questions honestly, since it is the context behind every later command.

### 4. Impeccable critique, then steer
```
/impeccable critique the landing hero
```
```
/impeccable bolder the landing hero. Keep the existing headline copy and brand color.
```
```
/impeccable typeset the landing page. Pick faces for this product, not the usual defaults.
```
```
/impeccable layout the features section
```

### 5. Impeccable finish
```
/impeccable polish the landing page
```
```
/impeccable harden the landing page
```
```
/impeccable audit the landing page
```
`audit` ranks findings P0 to P3. Fix P0/P1, ignore P3 until last.

### 6. Make it feel alive (careful, motion is where sites go cheap)
```
/impeccable animate the hero and section reveals. Respect prefers-reduced-motion.
One easing family across the page. No looping decorative animation.
```
Go further only if you want it: `/impeccable overdrive the hero` (shaders, spring physics, scroll effects).

### 7. Three directions before committing
```
Using taste-skill, propose three genuinely different design directions for this page.
For each: Design Read, palette, type pairing, hero idea, and one risk.
Do not write code. I will choose one.
```

### 8. Live iteration in the browser
```
/impeccable live
```
Run with your dev server up. Pick an element, cycle variants, accept one and it writes back to source. Only use on a local checkout.

### 9. A specific look, using a fixed aesthetic skill
```
Use soft-skill with the Editorial Luxury archetype and the asymmetrical bento layout for the features section.
```
```
Use minimalist-skill for the pricing page.
```
```
Use brutalist-skill for the changelog page. Keep it readable.
```

### 10. Copy a structure from a screenshot
```
Here is a full-page screenshot: <attach>. Use image-to-code-skill to match its
structure, spacing and type hierarchy using my existing components and tokens.
Do not copy the brand, logo, copy or imagery.
```

## What makes these prompts work (from the skill texts)

- **Impeccable:** "The brief wins." If you pin a font, palette or era, it honors it. Say "refine" to keep identity, say "redesign" to replace the old look entirely. It will not split the difference.
- **Impeccable verification is bounded:** one batched inspection round, one fix batch, at most one confirm. Do not ask for endless polishing.
- **Taste-skill:** its Design Read is the cheapest control point. If the read is wrong, correct it in one line before it writes code.
- **Taste-skill dials:** 1 to 10 for variance, motion, density. Baseline 8/6/4. Calm and editorial: 5-6 / 3-4 / 2-3. Experimental: 9-10 / 8-10 / 3-4. Trust-first or regulated: 3-4 / 2-3 / 4-5.
- **Name what to preserve.** Impeccable asks before replacing factual copy. Say up front what is locked.

## Things to verify on your machine

- Impeccable's `SKILL.md` Setup text points to `node .gemini/skills/impeccable/scripts/context.mjs`, but your copy lives in `~/.claude/skills/impeccable/`. If `/impeccable` errors on that script, tell it to use the skill's base directory (the `scripts/context.mjs` next to its `SKILL.md`). I did not run it.
- Your `taste-skill` is the dial-based version (about 1,200 lines), not the newer v2.5.1 with the checker and finish-gate scripts from the repo README, so you won't get the headless-Chrome gate from this copy. Update with the install command in `04-install-and-workflow.md` if you want that.
- I have not run any of these prompts on your site.
