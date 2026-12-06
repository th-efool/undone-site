# Install and Workflow

Install commands below come from each project's README (checked 2026-12-06). Review what an installer writes and any hooks it adds before running it. Run from the project root.

## Install

```bash
# 1. Impeccable (detects your tools, offers a design hook, writes skills)
npx impeccable install
# then, in the agent:  /impeccable init     (writes PRODUCT.md)
#                      /impeccable document (writes DESIGN.md from existing UI)

# 2. Taste Skill
npx skills add https://github.com/Leonxlnx/taste-skill --skill "design-taste-frontend"

# 3. Anthropic frontend-design
npx skills add https://github.com/anthropics/skills --skill frontend-design

# 4. Emil Kowalski
npx skills add emilkowalski/skills
```

Claude Code plugin routes:
```
/plugin marketplace add pbakaus/impeccable
/plugin marketplace add Leonxlnx/taste-skill
/plugin install taste-skill@taste-skill
```

Requirements: Node 22+ and Chrome/Edge/Chromium for Taste Skill's browser checks. Reload your agent after installing.

## Note on this machine

The current Claude session already lists `taste-skill`, `impeccable`, `soft-skill`, `minimalist-skill`, `brutalist-skill`, `redesign-skill`, and `frontend-design` as available skills, so you may only need to invoke them, not install them. Verify versions: the installed copies may be older than the repo versions above.

## Workflow (about 30-60 minutes)

1. **Baseline.** Screenshot the site at desktop and mobile. Run `npx impeccable detect http://localhost:3000` for a deterministic slop report.
2. **Context.** `/impeccable init` then `/impeccable document` so every later command knows the product and current system.
3. **Direction.** Ask for three directions (playbook C). Pick one.
4. **Build or steer.** New page: Taste Skill. Existing page: Impeccable `critique`, then `bolder` / `typeset` / `layout`.
5. **Motion.** Emil Kowalski pass last.
6. **Verify.** `/impeccable audit`, rerun `detect`, test 390px width, test reduced motion, run the project's own checks.
7. **Human pass.** You choose the final copy, imagery, and anything brand-specific.

## Project checks for this repo (from AGENTS.md)

```powershell
npx tsc --noEmit --incremental false
npx vitest run <paths>
```
