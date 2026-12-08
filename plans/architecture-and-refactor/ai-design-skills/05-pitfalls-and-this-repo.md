# Pitfalls and Notes for This Repo

## Common failure modes

1. **Swapping one default for another.** Anti-slop advice created a new default: cream background, thin serif, italic accent word, pill buttons. Impeccable's own README shows this as the "without" case. Ask for directions first and check the result against it.
2. **One-shotting a whole app.** The Impeccable author says it is not built for that. Use it per section.
3. **Lists of stars as proof.** Stars show reach. Test on one page before rolling out.
4. **Hooks and telemetry.** Impeccable's hook runs outside model approval and can fetch an engine binary on first edit. Taste Skill's gate is also a Stop hook. Read them.
5. **Cloning brands.** Reference screenshots are for structure. Do not copy another company's identity, copy, or images.
6. **Motion and accessibility.** Always respect `prefers-reduced-motion` and keep contrast. `audit` covers this.
7. **Stock photo credits.** Taste Skill uses licensed library photos and writes a credit line. Keep it, or replace with your own images.

## Fit with `undone-site`

- Stack: Next.js 16 App Router, React 19, TypeScript. Taste Skill builds static HTML first and "a Next.js brief is built as a static export", so plan to port output into components rather than ship it directly.
- Recent history shows landing work (`feat(landing): refine S1-S8 fidelity`). That is an existing, structured page, which favors **Impeccable** (`critique`, `typeset`, `bolder` per section S1-S8).
- Read `MEMORY/README.md` first per AGENTS.md before any broad UI change, and update the relevant `MEMORY/*.md` if the design system or entry points change.
- Keep design tokens in one place; ask the agent to extract them into the existing styling approach rather than adding a parallel one.
- Verify with `npx tsc --noEmit --incremental false` and focused Vitest suites after each section.

## Suggested first experiment

```
/impeccable critique the landing hero (S1)
/impeccable bolder the landing hero
/impeccable typeset the landing page
```
Compare before/after screenshots at 1440 and 390 widths. Keep what you like, discard the rest with git.
