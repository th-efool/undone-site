# Sources and Method

## Filter rule

Only count a source if it is one of:
1. **Primary**: the skill's own repo/README or its author speaking (verifiable, includes live star counts).
2. **Named practitioners on X** who build and ship with these tools, and whose lists agree with each other.
3. **Long-form interview/analysis** with a named author (Latent Space).

Dropped: anonymous comments, SEO aggregators (skillselion, agentpedia, mirrors on Gitee), and listicles that only repeat a README.

## What was actually read

| Source | Type | What it gave |
|---|---|---|
| [Leonxlnx/taste-skill README](https://github.com/Leonxlnx/taste-skill) | Primary | Install, v2.5.1 behavior, checker/gate design, moved skills |
| [pbakaus/impeccable README](https://github.com/pbakaus/impeccable) | Primary | 24 commands, detector (62 rules), live mode, install |
| [anthropics/skills frontend-design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) | Primary | The official baseline prompt and its anti-tell list |
| [Latent Space: Skill engineering and the case against one-shot AI design](https://www.latent.space/p/skill-engineering-design) | Interview | Impeccable author's philosophy: steer, don't one-shot |
| [emilkowalski/skills](https://github.com/emilkowalski/skills), [emilkowal.ski/skill](https://emilkowal.ski/skill) | Primary | Animation skills |
| [UI UX Pro Max repo](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | Primary | BM25 + rules database approach |
| `gh api` star counts | Live data | Popularity as of 2026-12-06 |

## X signal (names that appear, and what they converge on)

Independent X accounts posted near-identical "best design skills" lists. The overlap is the signal:

- [Noah](https://x.com/noahelhadedy/status/2125845290477306185): frontend-design, Impeccable, Taste Skill, UI/UX Pro Max, Emil Kowalski, Web Design Guidelines.
- [BenjaminUIX](https://x.com/BenjaminUIX/status/2122286309855338953): "10 skills that kill AI slop" led by Anti UI Slop, Impeccable, Taste Skill, Emil, Vercel Web Design Guidelines.
- [Dev Patel](https://x.com/DevDsgn/status/2103042548973687139): UI/UX Pro Max, Taste Skill, Impeccable, Designer Skills, Anthropic Frontend Design.
- [Nick Babich](https://x.com/101babich/status/2037561579714032116): 6 hand-picked skills including UI-UX-Pro-Max.
- [Meng To](https://x.com/MengTo/status/2074338011882623342): Taste skill + Claude Code/Codex to recreate a landing page from a screenshot or video.
- [Miles Deutscher](https://x.com/milesdeutscher/status/2074378380385067230): Taste Skill as the fix for samey AI frontends.
- [Vincent](https://x.com/Vincent_AINotes/status/2062513195466858861): three-pack of Taste + Impeccable + Emil Kowalski with a prompt template.
- [leolee](https://x.com/listudio/status/2097728192668991514): workflow framing: references, brand rules, implementation, review.

**Convergence:** every list contains **Impeccable + Taste Skill**, most add **Emil Kowalski**, **frontend-design** and **UI UX Pro Max**. That is why these five are the shortlist.

Caveat: some of these accounts promote tools for engagement. The lists matter only because they agree and because the repos' own numbers back them up.

## Reddit: not covered

Search tooling refused reddit.com. To check yourself, search these on Reddit (sort: Top, past year):

- `r/ClaudeAI` and `r/ClaudeCode`: "taste skill", "impeccable", "frontend-design skill"
- `r/webdev`, `r/vibecoding`: "AI slop website fix"

Weigh a Reddit comment only if the author shows a before/after or a repo.

## Confidence

- High: the five picks are real, maintained (pushed within ~2 weeks of research date) and widely recommended.
- Medium: the exact ranking between #1 and #2. Both are strong; the split by use case (existing vs new) comes from their own READMEs.
- Low: any quality claim from a single blog post.
