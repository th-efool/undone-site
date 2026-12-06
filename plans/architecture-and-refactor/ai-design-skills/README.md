# AI Design Skills: Make a Boring Site Modern (Guide Index)

Researched 2026-12-06. Goal: pick the few best AI "skills" that turn a plain site into a modern one in one or a few prompts.

## The verdict (read this if nothing else)

| Rank | Skill | Use it for | Stars* |
|---|---|---|---|
| 1 | **Impeccable** (`pbakaus/impeccable`) | Fixing an **existing** site (this repo's case). Critique, then steer with `bolder`, `typeset`, `polish`. | ~122.6k |
| 2 | **Taste Skill** (`Leonxlnx/taste-skill`) | Building or fully redesigning a **company/landing page** from a brief. | ~126.1k |
| 3 | **Anthropic `frontend-design`** (`anthropics/skills`) | Free, official baseline. Impeccable started from it. | ~204.9k (whole skills repo) |
| 4 | **Emil Kowalski skills** (`emilkowalski/skills`) | Animation and micro-interaction polish layer. | ~63.1k |
| 5 | **UI UX Pro Max** (`nextlevelbuilder/ui-ux-pro-max-skill`) | Picking a palette, type and style by industry. Weaker on taste, strong on data. | ~159.6k |

*GitHub stars read live on 2026-12-06 via `gh api`. Stars measure popularity, not quality.

**Recommended stack for `undone-site`:** Impeccable first, Taste Skill only for a brand-new hero or page, Emil Kowalski last for motion.

## Honest limits of this research

- **Reddit could not be read.** The search tool blocks reddit.com and direct fetches returned a bot-wall page. No Reddit opinion is included. See `01-sources-and-method.md` for how to check Reddit yourself.
- **X evidence is curated lists and posts**, found through search snippets. I could not open every thread.
- Rankings lean on three things I could verify directly: the repos' own READMEs, live star counts, and one primary interview (Latent Space with Impeccable's author).

## Files

1. [01-sources-and-method.md](01-sources-and-method.md) - who I trusted, who I ignored, and why.
2. [02-top-picks.md](02-top-picks.md) - each skill in depth: what it does, install, strengths, weaknesses.
3. [03-one-prompt-playbook.md](03-one-prompt-playbook.md) - copy-paste prompts for one-shot and few-shot makeovers.
4. [04-install-and-workflow.md](04-install-and-workflow.md) - install commands and the step-by-step workflow.
5. [05-pitfalls-and-this-repo.md](05-pitfalls-and-this-repo.md) - failure modes and notes specific to this Next.js 16 repo.
6. [06-prompts-for-your-installed-skills.md](06-prompts-for-your-installed-skills.md) - **start here if the skills are already installed**: prompts written against your local `SKILL.md` files.
