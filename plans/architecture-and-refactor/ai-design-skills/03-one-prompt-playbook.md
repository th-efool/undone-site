# One-Prompt and Few-Prompt Playbook

Rule from the research: a skill makes the model's output better, but **a specific brief beats a short one**. Name the audience, the feeling, and one thing to avoid.

## A. The single prompt (fastest path)

After installing Taste Skill or `frontend-design`:

```
Redesign the landing page at src/app/<route>. Use the design-taste-frontend skill.
Audience: <who>. Primary job of the page: <one action>.
Feeling: <3 adjectives, e.g. calm, precise, a little playful>.
Keep all existing copy meaning and routes. Do not change data or server code.
Avoid: purple gradients, Inter-for-everything, nested cards, icon tiles above headings.
Run the checker in a real browser at 1440 and 390 widths before you finish.
```

## B. The three-prompt flow (recommended, Impeccable)

1. Review first:
```
/impeccable critique the landing hero and pricing section
```
2. Steer with a named move:
```
/impeccable bolder the hero. Then /impeccable typeset the page.
```
3. Finish:
```
/impeccable polish the landing page, then /impeccable audit it
```

## C. Directions-first (avoids the "tasteful default")

```
Propose three genuinely different visual directions for this page, each with a palette,
type pairing, hero idea, and one risk. Wait for my pick. Then build only that one.
```
Why: both Impeccable's README and the frontend-design guides call out the cream-page, thin-serif, italic-accent default as the new cliché.

## D. From a reference screenshot (Meng To style)

```
Here is a full-page screenshot of a site I like. Recreate its structure, spacing, and
type hierarchy for my product using design-taste-frontend. Do not copy its brand,
logo, copy, or images.
```
Copy structure, not brand. Do not clone someone's identity.

## E. Motion pass (Emil Kowalski)

```
Use emil-design-eng. Add transitions and micro-interactions to buttons, menus and
section reveals. Respect prefers-reduced-motion. Then run review-animations.
```

## F. Command cheat-sheet (Impeccable vocabulary)

| You feel | Run |
|---|---|
| Too safe, forgettable | `bolder` |
| Too loud, busy | `quieter` or `distill` |
| Gray and lifeless | `colorize` |
| Fonts feel generic | `typeset` |
| Spacing off | `layout` |
| Stiff, no feedback | `animate` |
| Needs personality | `delight` |
| Want wow (shaders, scroll) | `overdrive` |
| Ready to ship | `polish`, `harden`, `audit` |

## Prompting tips that held up across sources

- One target per command. A section beats a whole page.
- Ask for critique before changes.
- Give the model a real subject; the frontend-design skill says distinctive choices come from the subject's own materials and vernacular.
- Say what you do not want. Bans work better than adjectives.
- Keep a human final pass: the Impeccable author argues you own the last 20%.
